import type { NetworkEvents, NetworkJoinPayload, NetworkPort } from '../../../kernel/ports/NetworkPort';
import type { DeskLayout } from '../../../kernel/types/customization';
import type { ChatChannel, ChatMessage, EmoteType } from '../../../kernel/types/social';
import type { HeldItemType, NetworkPlayerSnapshot } from '../../../kernel/types/world';
import { sanitizeChatMessage } from '../../../modules/social';
import { PRIMARY_OFFICE_ROOM_ID, roomWebSocketPath, type SupportedRoomId } from '../../persistence/CloudflareAdapterContract';
import {
  DEFAULT_MOVEMENT_HZ, MAX_MOVEMENT_HZ, ROOM_HEARTBEAT_MS, ROOM_PROTOCOL_VERSION, serverMessage,
  type RoomClientMessage, type RoomProfile, type RoomServerMessage, type RoomTransform,
} from './roomProtocol';

interface NetworkOptions {
  roomId?: SupportedRoomId;
  movementHz?: number;
  origin?: () => string;
  openSocket?: (url: string) => WebSocket;
}

type Outgoing = RoomClientMessage extends infer T ? T extends RoomClientMessage ? Omit<T, 'v'> : never : never;
type Timer = ReturnType<typeof setTimeout>;
type Remote = { player: NetworkPlayerSnapshot; target?: RoomTransform; remaining: number; emoteUntil?: number };

const WS_OPEN = 1;
const HANDSHAKE_TIMEOUT_MS = 8_000;
const MAX_RECONNECT_ATTEMPTS = 8;
const sameTransform = (a: RoomTransform | undefined, b: RoomTransform) =>
  a && a.x === b.x && a.y === b.y && a.z === b.z && a.rotationY === b.rotationY;

export class CloudflareNetworkAdapter implements NetworkPort {
  readonly mode = 'multiplayer';
  readonly supportsDemoNPCs = false;
  readonly roomId: SupportedRoomId;
  localPlayerId = '';
  private readonly movementInterval: number;
  private readonly remotes = new Map<string, Remote>();
  private readonly deskRevisions = new Map<string, number>();
  private communityRevision = -1;
  private socket?: WebSocket;
  private events: NetworkEvents = {};
  private avatar: RoomProfile = {};
  private join?: NetworkJoinPayload;
  private ready = false;
  private onlineCount = 0;
  private occupiedChairs: Record<string, string> = {};
  private channel: ChatChannel = 'proximity';
  private pendingChair?: string;
  private seated = false;
  private latestTransform?: RoomTransform;
  private lastTransform?: RoomTransform;
  private lastSentAt = 0;
  private lastPong = 0;
  private reconnectAttempts = 0;
  private movementTimer?: Timer;
  private reconnectTimer?: Timer;
  private handshakeTimer?: Timer;
  private heartbeatTimer?: ReturnType<typeof setInterval>;
  private initialConnection?: { resolve: () => void; reject: (error: Error) => void };

  constructor(private readonly options: NetworkOptions = {}) {
    this.roomId = options.roomId ?? PRIMARY_OFFICE_ROOM_ID;
    const hz = options.movementHz ?? DEFAULT_MOVEMENT_HZ;
    this.movementInterval = 1000 / (Number.isFinite(hz) ? Math.max(0.25, Math.min(MAX_MOVEMENT_HZ, hz)) : DEFAULT_MOVEMENT_HZ);
  }

  get websocketUrl(): string {
    const url = new URL(roomWebSocketPath(this.roomId), this.options.origin?.() ?? window.location.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return url.href;
  }

  connect(payload: NetworkJoinPayload, events: NetworkEvents = {}): Promise<void> {
    this.disconnect();
    this.join = payload;
    this.localPlayerId = payload.playerId;
    this.events = events;
    this.avatar = {
      avatarPresetId: payload.avatarPresetId, clothingColorId: payload.clothingColorId,
      workingStatus: payload.workingStatus, hasGlasses: payload.hasGlasses, hasHeadphones: payload.hasHeadphones,
    };
    return new Promise((resolve, reject) => {
      this.initialConnection = { resolve, reject };
      this.open();
    });
  }

  disconnect(): void {
    this.join = undefined;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.reconnectAttempts = 0;
    this.initialConnection?.reject(new Error('Office room connection closed'));
    this.initialConnection = undefined;
    const socket = this.socket;
    this.socket = undefined;
    socket?.close(1000, 'Leaving office');
    this.resetSocketState();
    this.events = {};
    this.localPlayerId = '';
    this.latestTransform = undefined;
    this.deskRevisions.clear();
    this.communityRevision = -1;
    this.channel = 'proximity';
  }

  private open(): void {
    if (!this.join) return;
    let socket: WebSocket;
    try {
      socket = this.options.openSocket?.(this.websocketUrl) ?? new WebSocket(this.websocketUrl);
    } catch {
      this.connectionLost(1006);
      return;
    }
    this.socket = socket;
    this.handshakeTimer = setTimeout(() => {
      if (this.socket === socket && !this.ready) socket.close(4000, 'Join timed out');
    }, HANDSHAKE_TIMEOUT_MS);
    socket.addEventListener('open', () => {
      if (this.socket === socket) this.send({ type: 'JOIN_ROOM', profile: this.avatar }, true);
    });
    socket.addEventListener('message', (event) => {
      if (this.socket !== socket || typeof event.data !== 'string') return;
      try {
        const parsed = serverMessage.safeParse(JSON.parse(event.data));
        if (parsed.success) this.handle(parsed.data);
        else this.events.onNetworkError?.('INVALID_RESPONSE', 'Phản hồi phòng không hợp lệ.');
      } catch {
        this.events.onNetworkError?.('INVALID_RESPONSE', 'Phản hồi phòng không hợp lệ.');
      }
    });
    socket.addEventListener('close', (event) => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.connectionLost(event.code);
    });
  }

  private connectionLost(code: number): void {
    this.resetSocketState();
    if (this.initialConnection) {
      this.initialConnection.reject(new Error('Could not connect to the office room'));
      this.initialConnection = undefined;
      return;
    }
    if (!this.join) return;
    const terminal = code === 4401 || code === 4001 || this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS;
    if (terminal) {
      this.events.onNetworkError?.('CONNECTION_CLOSED', 'Kết nối văn phòng đã đóng. Vui lòng đăng nhập lại.');
      return;
    }
    const delay = Math.min(30_000, 500 * 2 ** this.reconnectAttempts++) + Math.random() * 250;
    this.reconnectTimer = setTimeout(() => this.open(), delay);
  }

  private resetSocketState(): void {
    if (this.seated) this.events.onLocalChairChange?.(null);
    this.seated = false;
    this.pendingChair = undefined;
    this.ready = false;
    this.lastTransform = undefined;
    this.lastSentAt = 0;
    clearTimeout(this.handshakeTimer);
    clearTimeout(this.movementTimer);
    clearInterval(this.heartbeatTimer);
    this.movementTimer = undefined;
    this.remotes.clear();
    this.occupiedChairs = {};
    this.onlineCount = 0;
    this.events.onRemotePlayersChange?.([]);
    this.events.onChairOccupancyChange?.({});
    this.events.onOnlineCountChange?.(0);
  }

  private send(data: Outgoing, beforeSnapshot = false): boolean {
    if (this.socket?.readyState !== WS_OPEN || (!beforeSnapshot && !this.ready)) return false;
    this.socket.send(JSON.stringify({ ...data, v: ROOM_PROTOCOL_VERSION }));
    return true;
  }

  updateLocalTransform(x: number, y: number, z: number, rotationY: number): void {
    if (!this.join || ![x, y, z, rotationY].every(Number.isFinite)) return;
    const quantize = (value: number) => Math.round(value * 1000) / 1000;
    this.latestTransform = {
      x: quantize(x), y: quantize(y), z: quantize(z),
      rotationY: quantize(Math.atan2(Math.sin(rotationY), Math.cos(rotationY))),
    };
    this.scheduleMovement();
  }

  private scheduleMovement(): void {
    if (!this.ready || this.movementTimer || !this.latestTransform || sameTransform(this.lastTransform, this.latestTransform)) return;
    this.movementTimer = setTimeout(() => {
      this.movementTimer = undefined;
      const transform = this.latestTransform;
      if (transform && !sameTransform(this.lastTransform, transform) && this.send({ type: 'PLAYER_TRANSFORM', transform })) {
        this.lastTransform = transform;
        this.lastSentAt = Date.now();
      }
    }, Math.max(0, this.movementInterval - (Date.now() - this.lastSentAt)));
  }

  requestSitChair(chairId: string): boolean {
    if (this.pendingChair || Object.hasOwn(this.occupiedChairs, chairId) && this.occupiedChairs[chairId] !== this.localPlayerId) return false;
    const requestId = crypto.randomUUID();
    if (!this.send({ type: 'REQUEST_SIT', chairId, requestId })) return false;
    this.pendingChair = requestId;
    return true;
  }

  releaseChair(chairId: string): void {
    this.seated = false;
    this.send({ type: 'RELEASE_CHAIR', chairId });
  }

  sendChatMessage(text: string, channel: ChatChannel = this.channel): ChatMessage | null {
    const clean = sanitizeChatMessage(text);
    if (!clean || !this.send({ type: 'CHAT_MESSAGE', channel, text: clean })) return null;
    return { id: crypto.randomUUID(), text: clean, senderId: this.localPlayerId,
      senderName: this.join?.nickname ?? '', timestamp: Date.now(), channel };
  }

  triggerEmote(emote: EmoteType): void { this.send({ type: 'TRIGGER_EMOTE', emote }); }
  setHeldItem(heldItem: HeldItemType): void { this.updateLocalProfile({ heldItem }); }
  setChatChannel(channel: ChatChannel): void { this.channel = channel; }
  getActiveChannel(): ChatChannel { return this.channel; }
  getOccupiedChairs(): Record<string, string> { return { ...this.occupiedChairs }; }
  getOnlineCount(): number { return this.onlineCount; }
  getRemotePlayers(): NetworkPlayerSnapshot[] { return [...this.remotes.values()].map(({ player }) => player); }

  updateLocalProfile(profile: RoomProfile): void {
    this.avatar = { ...this.avatar, ...profile };
    this.send({ type: 'UPDATE_PROFILE', profile });
  }

  updateLocalOfficeMetadata(): void {
    this.send({ type: 'UPDATE_OFFICE_METADATA' });
  }

  broadcastDeskLayout(_layout: DeskLayout | null, deskId: string): void {
    this.send({ type: 'DESK_LAYOUT_UPDATE', deskId });
  }

  private handle(event: RoomServerMessage): void {
    switch (event.type) {
      case 'ROOM_SNAPSHOT':
        clearTimeout(this.handshakeTimer);
        this.ready = true;
        this.reconnectAttempts = 0;
        this.localPlayerId = event.playerId;
        this.remotes.clear();
        for (const player of event.players) this.remotes.set(player.id, { player, remaining: 0 });
        this.events.onRemotePlayersChange?.(this.getRemotePlayers());
        this.setCount(event.onlineCount);
        this.setChairs(event.occupiedChairs);
        this.lastPong = Date.now();
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          if (Date.now() - this.lastPong > ROOM_HEARTBEAT_MS * 3) this.socket?.close(4000, 'Heartbeat timed out');
          else this.send({ type: 'PING' });
        }, ROOM_HEARTBEAT_MS);
        this.scheduleMovement();
        this.updateLocalOfficeMetadata();
        if (this.initialConnection) {
          this.initialConnection.resolve();
          this.initialConnection = undefined;
        } else {
          this.events.onRoomReconnected?.();
        }
        break;
      case 'PLAYER_JOINED':
      case 'PLAYER_UPDATED':
        if (event.player.id === this.localPlayerId) break;
        this.remotes.set(event.player.id, { player: event.player, remaining: 0 });
        this.events.onRemotePlayersChange?.(this.getRemotePlayers());
        break;
      case 'PLAYER_LEFT':
        if (this.remotes.delete(event.playerId)) this.events.onRemotePlayersChange?.(this.getRemotePlayers());
        break;
      case 'PLAYER_TRANSFORM': {
        const remote = this.remotes.get(event.playerId);
        if (!remote) break;
        remote.target = event.transform;
        remote.remaining = this.movementInterval / 1000;
        remote.player = { ...remote.player, isMoving: event.isMoving, zoneId: event.zoneId };
        break;
      }
      case 'CHAT_MESSAGE': this.events.onChatMessage?.(event.message); break;
      case 'ONLINE_COUNT': this.setCount(event.count); break;
      case 'CHAIR_OCCUPANCY_UPDATED': this.setChairs(event.occupiedChairs); break;
      case 'CHAIR_RESULT':
        if (this.pendingChair === event.requestId) {
          this.pendingChair = undefined;
          if (event.accepted) {
            this.seated = true;
            this.events.onLocalChairChange?.(event.chairId);
          } else {
            this.events.onNetworkError?.('CHAIR_UNAVAILABLE', 'Ghế này đang có người ngồi.');
          }
        }
        break;
      case 'EMOTE': {
        const remote = this.remotes.get(event.playerId);
        if (remote) {
          remote.player = { ...remote.player, emote: event.emote };
          remote.emoteUntil = Date.now() + 2_600;
          this.events.onRemotePlayersChange?.(this.getRemotePlayers());
        }
        break;
      }
      case 'DESK_LAYOUT_UPDATED':
        if (event.revision >= (this.deskRevisions.get(event.deskId) ?? -1)) {
          this.deskRevisions.set(event.deskId, event.revision);
          this.events.onDeskLayoutUpdated?.(event.layout, event.deskId);
        }
        break;
      case 'GIFT_RECEIVED': this.events.onGiftReceived?.(event.gift); break;
      case 'COMMUNITY_GOAL_UPDATED':
        if (event.revision > this.communityRevision) {
          this.communityRevision = event.revision;
          this.events.onCommunityGoalUpdated?.(event.goal);
        }
        break;
      case 'PONG': this.lastPong = Date.now(); break;
      case 'ERROR': this.events.onNetworkError?.(event.code, event.message); break;
    }
  }

  tickSimulation(dt: number): void {
    let changed = false;
    for (const remote of this.remotes.values()) {
      const { player, target } = remote;
      if (target && remote.remaining > 0) {
        const progress = Math.min(1, Math.max(0, dt) / remote.remaining);
        const yaw = target.rotationY - player.rotationY;
        remote.remaining = Math.max(0, remote.remaining - dt);
        remote.player = {
          ...player,
          x: player.x + (target.x - player.x) * progress, y: player.y + (target.y - player.y) * progress,
          z: player.z + (target.z - player.z) * progress,
          rotationY: player.rotationY + Math.atan2(Math.sin(yaw), Math.cos(yaw)) * progress,
          isMoving: progress < 1 && player.isMoving,
        };
        changed = true;
      }
      if (remote.emoteUntil && remote.emoteUntil <= Date.now()) {
        remote.emoteUntil = undefined;
        remote.player = { ...remote.player, emote: null };
        changed = true;
      }
    }
    if (changed) this.events.onRemotePlayersChange?.(this.getRemotePlayers());
  }

  private setCount(count: number): void {
    this.onlineCount = count;
    this.events.onOnlineCountChange?.(count);
  }

  private setChairs(chairs: Record<string, string>): void {
    this.occupiedChairs = chairs;
    this.events.onChairOccupancyChange?.(this.getOccupiedChairs());
  }
}
