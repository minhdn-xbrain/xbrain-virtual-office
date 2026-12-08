import {
  serverMessage,
  type RoomCommand,
  type RoomServerMessage,
  type RoomProfile,
  type SfuOperation,
  type SfuResult,
} from '../../shared/multiplayer/protocol/messages';
import {
  DEFAULT_VISIBILITY_RADIUS,
  PET_STATE_INTERVAL_MS,
  ROOM_HEARTBEAT_MS,
  ROOM_TRAVEL_COOLDOWN_MS,
} from '../../shared/multiplayer/protocol/version';
import type {
  OfficePropAction,
  RoomTransform,
  VisualPacket,
  WorldAction,
  WorldActionResult,
} from '../../shared/multiplayer/types/world';
import { DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../shared/world/zone';
import type { NetworkEvents, NetworkJoinPayload, NetworkPort, RoomOfficePort } from '../kernel/ports/NetworkPort';
import type { ReliableRoomTransport } from '../kernel/ports/MultiplayerTransportPort';
import type { ZoneId } from '../kernel/types/zone';
import type { DeskLayout } from '../kernel/types/customization';
import type { CommunityGoalState } from '../kernel/types/activity';
import {
  replaceChatControlCharacters,
  type ChatChannel,
  type ChatMessage,
  type EmoteType,
  type GiftEventPayload,
} from '../kernel/types/social';
import type { HeldItemType, NetworkPlayerSnapshot } from '../kernel/types/world';
import { ClientPrediction } from './prediction/ClientPrediction';
import { EntityReplicationAdapter } from './replication/EntityReplicationAdapter';
import { browserHybridPilot, type HybridPilotDiagnostics } from './diagnostics/HybridPilotDiagnostics';
import { NetworkDiagnostics } from './diagnostics/NetworkDiagnostics';
import { OfficeProfile, type NetworkProfile } from './profiles/NetworkProfile';
import { HybridTransport } from './transport/HybridTransport';
import { readSfuAdmission, sfuPilotRemaining, type SfuAdmission } from './transport/SfuPilotLease';
import { CloudflareSfuTransport } from './transport/CloudflareSfuTransport';

interface LocalOfficeHooks {
  tick(dt: number): void;
  sanitize(text: string): string;
  setChannel(channel: ChatChannel): void;
  channel(): ChatChannel;
  metadata(meta: Parameters<NonNullable<RoomOfficePort['updateLocalOfficeMetadata']>>[0]): void;
  gift(gift: GiftEventPayload): void;
}

type TravelTarget = Extract<RoomCommand, { type: 'TRAVEL' }>['target'];

interface Pending<T> {
  resolve(result: T): void;
  reject(error: Error): void;
}

const quantize = (value: number) => Math.round(value * 1000) / 1000;
const yaw = (value: number) => quantize(Math.atan2(Math.sin(value), Math.cos(value)));

export class MultiplayerEngine implements NetworkPort {
  readonly mode: NetworkPort['mode'];
  readonly supportsDemoNPCs: boolean;
  localPlayerId = '';
  private events: NetworkEvents = {};
  private join?: NetworkJoinPayload;
  private avatar: RoomProfile = {};
  private phase: 'disconnected' | 'reconnecting' | 'resyncing' | 'connected' = 'disconnected';
  private movementReadyReported = false;
  private get ready(): boolean {
    return this.phase === 'connected';
  }

  isMovementReady(): boolean {
    return this.mode === 'local-mock' || (this.ready && this.reliable.isOpen?.() !== false);
  }

  private setPhase(phase: MultiplayerEngine['phase']): void {
    this.phase = phase;
    this.reportMovementReadiness(this.isMovementReady());
  }

  private reportMovementReadiness(ready: boolean): void {
    if (this.local || ready === this.movementReadyReported) return;
    this.movementReadyReported = ready;
    this.events.onMovementReadyChange?.(ready);
  }
  private epoch = '';
  private radius = DEFAULT_VISIBILITY_RADIUS;
  private sfuHz = 0;
  private sfuAdmission?: SfuAdmission;
  private channel: ChatChannel = 'proximity';
  private pendingChat?: {
    text: string;
    channel: ChatChannel;
    epoch: string;
    finish(message: ChatMessage | null): void;
  };
  private expiredChatEpoch?: string;
  private officeMetadata?: Parameters<NonNullable<RoomOfficePort['updateLocalOfficeMetadata']>>[0];
  private latest?: RoomTransform;
  private lastPet = '';
  private lastPetAt = -Infinity;
  private connectionGeneration = 0;
  private profileRevision = -1;
  private announcementRevision = -1;
  private heldItem: HeldItemType = null;
  private pendingChair?: string;
  private readonly chairRequests = new Map<string, Pending<{ accepted: boolean }>>();
  private travelDeadline = 0;
  private nextTravelAt = 0;
  private queuedZoneTravel: ZoneId | null = null;
  private inFlightZoneTravel: ZoneId | null = null;
  private reportedZoneTravel: ZoneId | null = null;
  private chairs: Record<string, string> = {};
  private chairFingerprint = '';
  private remoteFingerprint = '';
  private count = 0;
  private npcEnabled: boolean | null = null;
  private localChair: string | null = null;
  private lastPong = 0;
  private initial?: Pending<void>;
  private handshake?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private readonly deskRevisions = new Map<string, number>();
  private communityRevision = -1;
  private readonly signals = new Map<string, Pending<SfuResult>>();
  private readonly worldActions = new Map<string, Pending<WorldActionResult>>();
  private diagnostics = new NetworkDiagnostics();
  private readonly replication: EntityReplicationAdapter;
  private readonly pilot?: HybridPilotDiagnostics;
  private readonly prediction: ClientPrediction;
  private readonly sfu?: CloudflareSfuTransport;
  private readonly hybrid: HybridTransport;
  private readonly npcSettings = new Map<string, Pending<{ ok: boolean; error?: string }>>();

  constructor(
    private readonly reliable: ReliableRoomTransport,
    private readonly local?: LocalOfficeHooks,
    supportsDemoNPCs = false,
    profile: NetworkProfile = OfficeProfile,
    private readonly sanitize: (text: string) => string = (text) => text.trim(),
  ) {
    this.mode = local ? 'local-mock' : 'multiplayer';
    this.supportsDemoNPCs = supportsDemoNPCs;
    if (local) this.localPlayerId = 'unbound-local-player';
    this.pilot = local ? undefined : browserHybridPilot();
    this.replication = new EntityReplicationAdapter(
      profile.interpolationMs,
      () => this.diagnostics.missed(),
      this.pilot,
    );
    this.prediction = new ClientPrediction(profile.correctionThreshold);
    if (!local && this.pilot?.config.mode !== 'ws-only')
      this.sfu = new CloudflareSfuTransport(
        (operation) => this.signal(operation),
        (id, packet) => this.receiveVisual(id, packet),
        () => this.hybrid.refreshVisual(),
        this.pilot ? (kind) => this.pilot?.transport(kind) : undefined,
      );
    this.hybrid = new HybridTransport(
      {
        checkpoint: (sequence, transform) => {
          const sent = this.send({ type: 'MOVEMENT', sequence, transform });
          if (sent) this.prediction.record(sequence, transform);
          return sent;
        },
      },
      this.sfu,
      profile,
    );
  }

  connect(payload: NetworkJoinPayload, events: NetworkEvents = {}): Promise<void> {
    this.disconnect();
    const generation = this.connectionGeneration;
    this.join = payload;
    this.setPhase('reconnecting');
    this.events = events;
    this.avatar = {
      avatarPresetId: payload.avatarPresetId,
      clothingColorId: payload.clothingColorId,
      hasGlasses: payload.hasGlasses,
      hasHeadphones: payload.hasHeadphones,
      workingStatus: payload.workingStatus,
    };
    return new Promise((resolve, reject) => {
      this.initial = { resolve, reject };
      this.handshake = setTimeout(() => this.initial?.reject(new Error('Office room handshake timed out')), 10_000);
      try {
        this.reliable.open(
          {
            open: () => {
              if (generation !== this.connectionGeneration) return;
              this.setPhase('resyncing');
              this.send({ type: 'JOIN_ROOM', profile: this.avatar }, true);
              if (!this.local) {
                this.beginHeartbeat();
                if (!this.initial)
                  this.handshake = setTimeout(() => {
                    if (!this.ready) this.reliable.reconnect?.();
                  }, 10_000);
              }
            },
            close: (code) => {
              if (generation === this.connectionGeneration) this.handleClose(code);
            },
            receive: (data) => {
              if (generation === this.connectionGeneration) this.receive(data);
            },
          },
          payload,
        );
      } catch (error) {
        this.disconnect();
        reject(error);
      }
    });
  }

  disconnect(): void {
    this.connectionGeneration++;
    this.profileRevision = -1;
    this.announcementRevision = -1;
    this.reliable.close();
    this.join = undefined;
    this.handleClose(1000);
    this.initial?.reject(new Error('Office room connection closed'));
    this.initial = undefined;
    clearTimeout(this.handshake);
    this.replication.clear();
    this.events.onWorldChange?.({
      zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
      revision: -1,
      chunks: {},
      entities: [],
      objects: [],
      slots: {},
    });
    this.events = {};
    this.chairs = {};
    this.count = 0;
    this.localPlayerId = this.local ? 'unbound-local-player' : '';
    this.latest = undefined;
    this.heldItem = null;
    this.channel = 'proximity';
    this.officeMetadata = undefined;
    this.deskRevisions.clear();
    this.communityRevision = -1;
    this.diagnostics = new NetworkDiagnostics();
    this.pilot?.reset();
  }

  updateLocalTransform(x: number, y: number, z: number, rotationY: number): void {
    this.updateMotion({ x, y, z, rotationY });
  }

  updateMotion(transform: RoomTransform): void {
    if (!this.join || ![transform.x, transform.y, transform.z, transform.rotationY].every(Number.isFinite)) return;
    const {
      x,
      y,
      z,
      rotationY,
      vx = 0,
      vy = 0,
      vz = 0,
      headYaw = 0,
      headPitch = 0,
      lookYaw = rotationY,
      lookPitch = 0,
    } = transform;
    this.latest = {
      x: quantize(x),
      y: quantize(y),
      z: quantize(z),
      rotationY: yaw(rotationY),
      vx: quantize(vx),
      vy: quantize(vy),
      vz: quantize(vz),
      headYaw: yaw(headYaw),
      headPitch: yaw(headPitch),
      lookYaw: yaw(lookYaw),
      lookPitch: yaw(lookPitch),
      animation: transform.animation ?? 'idle',
    };
    if (this.local && this.ready) this.send({ type: 'MOVEMENT', sequence: 1, transform: this.latest });
  }

  tickSimulation(dt: number): void {
    this.local?.tick(dt);
    this.tickPresentation(dt);
  }

  tickPresentation(dt: number): void {
    // Native WebSocket can be CLOSING for several frames before PartySocket emits close.
    const movementReady = this.isMovementReady();
    this.reportMovementReadiness(movementReady);
    if (!this.ready || !movementReady) return;
    const now = Date.now();
    this.tickTravel(now);
    if (!this.ready) return;
    const correction = this.prediction.consume(dt);
    if (correction) {
      if (this.latest)
        this.latest = {
          ...this.latest,
          x: quantize(this.latest.x + correction.x),
          z: quantize(this.latest.z + correction.z),
        };
      this.events.onPositionCorrection?.(correction);
    }
    if (this.latest && !this.local && now >= this.travelDeadline)
      this.hybrid.tick(this.latest, this.epoch, this.sfuHz, now);
    if (!this.local) this.publishPet(now);
    this.sfu?.tick(now);
  }

  getLocalPose(): NetworkPlayerSnapshot | undefined {
    return this.replication.player(this.localPlayerId);
  }

  getRemotePose(id: string): NetworkPlayerSnapshot | undefined {
    return id === this.localPlayerId ? undefined : this.replication.player(id, Date.now());
  }

  getRemoteAvatarPose(id: string): NetworkPlayerSnapshot | undefined {
    if (id === this.localPlayerId || !this.replication.hasAvatarHandoffs()) return;
    const lease = this.sfuAdmission;
    const now = Date.now();
    return this.replication.avatarPose(id, now, Boolean(lease && lease !== 'legacy' && sfuPilotRemaining(lease, now)));
  }

  confirmRemoteAvatarDraw(pose: NetworkPlayerSnapshot): void {
    this.replication.confirmAvatarDraw(pose);
  }

  getRemotePlayers(): NetworkPlayerSnapshot[] {
    return this.replication
      .players()
      .filter((player) => this.visible(player))
      .map((player) => this.getRemotePose(player.id) ?? player);
  }

  getWorldEntities() {
    return this.replication.worldEntities();
  }
  getOnlineCount(): number {
    return this.count;
  }
  getOccupiedChairs(): Record<string, string> {
    return { ...this.chairs };
  }

  getDiagnostics() {
    return this.diagnostics.inspect(
      this.ready ? (this.local ? 'in-process' : this.sfu?.ready ? 'sfu' : 'websocket') : 'offline',
      this.sfu?.connectionState ?? 'disabled',
    );
  }

  requestTravel(target: TravelTarget): boolean {
    if (this.local) return this.send({ type: 'TRAVEL', target });
    if (!this.isMovementReady()) {
      if ('zoneId' in target)
        this.events.onNetworkError?.('TRAVEL_OFFLINE', 'Đang kết nối lại. Chưa thể chuyển khu vực.');
      return false;
    }
    const now = Date.now();
    if (this.travelDeadline || now < this.nextTravelAt || this.queuedZoneTravel) {
      // Quick zone changes are replaceable intentions; don't queue other actions such as go to desk.
      if (!('zoneId' in target)) return false;
      this.queuedZoneTravel = target.zoneId === this.inFlightZoneTravel ? null : target.zoneId;
      this.reportZoneTravel();
      return true;
    }
    return this.sendTravel(target, now);
  }

  private sendTravel(target: TravelTarget, now: number): boolean {
    const accepted = this.send({ type: 'TRAVEL', target });
    if (accepted && !this.local) {
      this.travelDeadline = now + 10_000;
      this.inFlightZoneTravel = 'zoneId' in target ? target.zoneId : null;
      this.reportZoneTravel();
      this.prediction.reset();
      this.hybrid.invalidateCheckpoint();
    }
    return accepted;
  }

  private tickTravel(now: number): void {
    if (this.travelDeadline) {
      if (now < this.travelDeadline) return;
      this.clearTravel();
      this.events.onNetworkError?.('TRAVEL_TIMEOUT', 'Chưa xác nhận được khu vực. Vui lòng thử lại.');
      // A delayed result has no request ID. Rebase on a fresh room connection before starting another trip.
      if (this.reliable.reconnect) {
        this.setPhase('reconnecting');
        this.reliable.reconnect();
      }
      return;
    }
    if (this.queuedZoneTravel && now >= this.nextTravelAt) {
      const zoneId = this.queuedZoneTravel;
      this.queuedZoneTravel = null;
      if (!this.sendTravel({ zoneId }, now)) {
        this.reportZoneTravel();
        this.events.onNetworkError?.('TRAVEL_OFFLINE', 'Đang kết nối lại. Chưa thể chuyển khu vực.');
      }
    }
  }

  private clearTravel(): void {
    this.travelDeadline = 0;
    this.queuedZoneTravel = null;
    this.inFlightZoneTravel = null;
    this.reportZoneTravel();
  }

  private reportZoneTravel(): void {
    const zone = this.queuedZoneTravel ?? this.inFlightZoneTravel;
    if (this.reportedZoneTravel === zone) return;
    this.reportedZoneTravel = zone;
    this.events.onZoneTravelChange?.(zone);
  }

  requestSitChair(chairId: string): boolean {
    if (this.pendingChair || (Object.hasOwn(this.chairs, chairId) && this.chairs[chairId] !== this.localPlayerId))
      return false;
    const requestId = crypto.randomUUID();
    this.pendingChair = requestId;
    if (this.send({ type: 'REQUEST_SIT', chairId, requestId })) return true;
    this.pendingChair = undefined;
    return false;
  }

  async confirmSitChair(chairId: string, requestId: string): Promise<boolean> {
    if (this.pendingChair || (Object.hasOwn(this.chairs, chairId) && this.chairs[chairId] !== this.localPlayerId))
      return false;
    this.pendingChair = requestId;
    try {
      const result = await this.request(this.chairRequests, requestId, { type: 'REQUEST_SIT', chairId, requestId });
      return result.accepted;
    } catch {
      return false;
    } finally {
      if (this.pendingChair === requestId) this.pendingChair = undefined;
    }
  }

  releaseChair(chairId: string): void {
    this.send({ type: 'RELEASE_CHAIR', chairId });
    this.hybrid.invalidateCheckpoint();
  }

  sendChatMessage(text: string, channel = this.getActiveChannel()): ChatMessage | null {
    const clean = this.local?.sanitize(text) ?? this.canonicalChatText(text);
    if (!clean) return null;
    const sent = this.local
      ? this.send({ type: 'CHAT_MESSAGE', text: clean, channel })
      : this.queueChatConfirmation(clean, channel) !== null;
    if (!sent) return null;
    return {
      id: crypto.randomUUID(),
      senderId: this.localPlayerId,
      senderName: this.join?.nickname ?? '',
      text: clean,
      timestamp: Date.now(),
      channel,
    };
  }

  sendChatMessageConfirmed(text: string, channel = this.getActiveChannel()): Promise<ChatMessage | null> {
    if (this.local) return Promise.resolve(this.sendChatMessage(text, channel));
    return this.queueChatConfirmation(this.canonicalChatText(text), channel) ?? Promise.resolve(null);
  }

  private canonicalChatText(text: string): string {
    return this.sanitize(replaceChatControlCharacters(text)).trim();
  }

  private queueChatConfirmation(text: string, channel: ChatChannel): Promise<ChatMessage | null> | null {
    if (!text || this.pendingChat || this.expiredChatEpoch !== undefined) return null;

    const epoch = this.epoch;
    let resolveConfirmation!: (message: ChatMessage | null) => void;
    const confirmation = new Promise<ChatMessage | null>((resolve) => {
      resolveConfirmation = resolve;
    });
    const finish = (message: ChatMessage | null) => {
      clearTimeout(timeout);
      if (this.pendingChat?.finish === finish) this.pendingChat = undefined;
      resolveConfirmation(message);
    };
    const timeout = setTimeout(() => {
      // A late echo has no request ID; use a fresh connection before another send can match it.
      this.expiredChatEpoch = epoch;
      finish(null);
      this.events.onNetworkError?.('CHAT_UNCONFIRMED', 'Chưa xác nhận được tin nhắn. Kiểm tra trước khi gửi lại.');
      this.reliable.reconnect?.();
    }, 10_000);
    this.pendingChat = { text, channel, epoch, finish };
    if (this.send({ type: 'CHAT_MESSAGE', text, channel })) return confirmation;
    finish(null);
    return null;
  }

  triggerEmote(emote: EmoteType): void {
    this.send({ type: 'TRIGGER_EMOTE', emote });
  }
  setHeldItem(heldItem: HeldItemType): void {
    this.updateLocalProfile({ heldItem });
  }
  setChatChannel(channel: ChatChannel): void {
    this.channel = channel;
    this.local?.setChannel(channel);
  }
  getActiveChannel(): ChatChannel {
    return this.local?.channel() ?? this.channel;
  }

  updateLocalProfile(profile: RoomProfile): void {
    this.avatar = { ...this.avatar, ...profile };
    this.send({ type: 'UPDATE_PROFILE', profile });
  }

  updateLocalOfficeMetadata(meta: Parameters<NonNullable<RoomOfficePort['updateLocalOfficeMetadata']>>[0]): void {
    this.officeMetadata = { ...this.officeMetadata, ...meta };
    if (this.local) this.local.metadata(meta);
    else this.publishPet(Date.now());
  }

  private publishPet(now: number): void {
    const pet = this.officeMetadata?.equippedPet;
    if (!pet?.position || now - this.lastPetAt < PET_STATE_INTERVAL_MS) return;
    const [x, , z] = pet.position;
    const transform = { x: quantize(x), y: 0, z: quantize(z), rotationY: yaw(pet.yaw ?? 0) };
    const packet = { type: 'PET_STATE' as const, transform, behavior: pet.behavior };
    const fingerprint = JSON.stringify(packet);
    if (fingerprint !== this.lastPet && this.send(packet)) {
      this.lastPet = fingerprint;
      this.lastPetAt = now;
    }
  }

  broadcastDeskLayout(layout: DeskLayout | null, deskId: string): void {
    if (this.local) this.events.onDeskLayoutUpdated?.(layout, deskId);
    else this.send({ type: 'DESK_LAYOUT_UPDATE', deskId });
  }
  sendGiftEvent(gift: GiftEventPayload): void {
    this.local?.gift(gift);
  }
  broadcastCommunityGoal(goal: CommunityGoalState): void {
    if (this.local) this.events.onCommunityGoalUpdated?.(goal);
  }

  async submitWorldAction(action: WorldAction, key = crypto.randomUUID()): Promise<WorldActionResult> {
    if (this.worldActions.has(key)) return { ok: false, error: 'WORLD_PENDING' };
    try {
      return await this.request(this.worldActions, key, { type: 'WORLD_ACTION', key, action });
    } catch {
      return { ok: false, error: 'WORLD_RETRY' };
    }
  }

  async setNpcEnabled(enabled: boolean): Promise<{ ok: boolean; error?: string }> {
    if (this.local) return { ok: false, error: 'NPC_SETTING_UNAVAILABLE' };
    const requestId = crypto.randomUUID();
    try {
      return await this.request(this.npcSettings, requestId, { type: 'SET_NPC_ENABLED', requestId, enabled });
    } catch {
      return { ok: false, error: 'ROOM_RETRY' };
    }
  }

  async interactWithProp(
    action: OfficePropAction,
    key = crypto.randomUUID(),
  ): Promise<{ ok: boolean; error?: string }> {
    if (this.worldActions.has(key)) return { ok: false, error: 'WORLD_PENDING' };
    try {
      return await this.request(this.worldActions, key, { type: 'OFFICE_PROP', key, action });
    } catch {
      return { ok: false, error: 'WORLD_RETRY' };
    }
  }

  private signal(operation: SfuOperation): Promise<SfuResult> {
    const id = crypto.randomUUID();
    return this.request(this.signals, id, { type: 'SFU_REQUEST', requestId: id, operation });
  }

  private request<T>(pending: Map<string, Pending<T>>, key: string, command: RoomCommand): Promise<T> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => pending.get(key)?.reject(new Error('Room request timed out')), 15_000);
      const done = () => {
        clearTimeout(timeout);
        pending.delete(key);
      };
      pending.set(key, {
        resolve: (result) => {
          done();
          resolve(result);
        },
        reject: (error) => {
          done();
          reject(error);
        },
      });
      if (!this.send(command)) pending.get(key)?.reject(new Error('Room disconnected'));
    });
  }

  private handleClose(code: number): void {
    this.setPhase(this.join && code !== 4001 && code !== 4401 ? 'reconnecting' : 'disconnected');
    this.pendingChat?.finish(null);
    this.expiredChatEpoch = undefined;
    this.epoch = '';
    this.sfuHz = 0;
    this.sfuAdmission = undefined;
    this.pendingChair = undefined;
    this.clearTravel();
    this.nextTravelAt = 0;
    this.lastPet = '';
    this.sfu?.close();
    this.hybrid.reset();
    this.prediction.reset();
    clearInterval(this.heartbeat);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.resumeHeartbeat);
    if (!this.initial) clearTimeout(this.handshake);
    for (const pending of this.signals.values()) pending.reject(new Error('SFU disconnected'));
    for (const pending of this.chairRequests.values()) pending.reject(new Error('Room disconnected'));
    for (const pending of this.worldActions.values()) pending.reject(new Error('Room disconnected'));
    for (const pending of this.npcSettings.values()) pending.reject(new Error('Room disconnected'));
    this.replication.clear();
    if (this.localChair !== null) this.events.onLocalChairChange?.(null);
    if (this.heldItem !== null) this.events.onLocalHeldItemChange?.(null);
    this.localChair = null;
    this.heldItem = null;
    this.lastPetAt = -Infinity;
    this.chairs = {};
    this.chairFingerprint = this.remoteFingerprint = '';
    if (this.count) this.events.onOnlineCountChange?.(0);
    if (this.count) this.events.onChairOccupancyChange?.({});
    if (this.count) this.events.onRemotePlayersChange?.([]);
    this.count = 0;
    if (this.npcEnabled !== null) this.events.onNpcEnabledChange?.(null);
    this.npcEnabled = null;
    if (code === 4001 || code === 4401) {
      this.initial?.reject(new Error('Room session ended'));
      this.events.onNetworkError?.('ROOM_SESSION_ENDED', 'Phiên kết nối văn phòng đã kết thúc.');
    }
  }

  private beginHeartbeat(): void {
    clearInterval(this.heartbeat);
    this.lastPong = Date.now();
    this.heartbeat = setInterval(() => this.ping(), ROOM_HEARTBEAT_MS);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.resumeHeartbeat);
  }

  private readonly resumeHeartbeat = () => {
    if (!document.hidden) this.ping();
  };

  private ping(): void {
    if (!this.ready) return;
    const now = Date.now();
    if (now - this.lastPong > ROOM_HEARTBEAT_MS * 3) this.reliable.reconnect?.();
    else this.send({ type: 'PING', at: now });
  }

  private receive(data: string | Uint8Array): void {
    if (!this.join) return;
    this.diagnostics.message(typeof data === 'string' ? new TextEncoder().encode(data).byteLength : data.byteLength);
    if (typeof data === 'string') {
      try {
        const parsed = serverMessage.safeParse(JSON.parse(data));
        if (!parsed.success) throw new Error('Unknown room event');
        this.handle(parsed.data);
      } catch {
        this.events.onNetworkError?.('INVALID_MESSAGE', 'The room sent an invalid message.');
      }
      return;
    }
    if (!this.epoch) return;
    try {
      const { full, world, npcEnabled } = this.replication.apply(
        data,
        Date.now(),
        this.pilot ? this.localPlayerId : undefined,
      );
      if (npcEnabled === undefined) return;
      if (full && !this.replication.player(this.localPlayerId)) throw new Error('Room identity missing from snapshot');
      if (npcEnabled !== this.npcEnabled) {
        this.npcEnabled = npcEnabled;
        this.events.onNpcEnabledChange?.(npcEnabled);
      }
      this.diagnostics.snapshot();
      if (world) this.events.onWorldChange?.(world);
      this.projectPlayers(full);
      if (full && !this.ready) this.finishJoin();
    } catch (error) {
      console.error('Unable to apply authoritative room state', error);
      if (this.reliable.reconnect) this.reliable.reconnect();
      else this.initial?.reject(error instanceof Error ? error : new Error('Invalid room state'));
    }
  }

  private receiveVisual(id: string, packet: VisualPacket): void {
    const gaps = this.ready ? this.replication.acceptVisual(id, packet, Date.now()) : undefined;
    if (gaps !== undefined) {
      this.diagnostics.visual(gaps);
      this.diagnostics.message(JSON.stringify(packet).length);
    }
  }

  private handle(event: RoomServerMessage): void {
    switch (event.type) {
      case 'ROOM_SNAPSHOT':
        this.clearTravel();
        this.lastPet = '';
        this.lastPetAt = -Infinity;
        this.localPlayerId = event.playerId;
        this.epoch = event.epoch;
        this.radius = event.visibilityRadius;
        this.sfuAdmission = event.sfuHz ? readSfuAdmission(event) : undefined;
        this.sfuHz = this.sfuAdmission ? event.sfuHz : 0;
        this.replication.clear();
        if (this.sfu && this.sfuAdmission && this.sfuAdmission !== 'legacy') this.replication.enableAvatarHandoffs();
        this.hybrid.reset();
        this.prediction.reset();
        this.setPhase('resyncing');
        break;
      case 'TRAVEL_RESULT':
        if (!this.local && !this.travelDeadline) break;
        if (event.accepted) {
          this.nextTravelAt = Date.now() + ROOM_TRAVEL_COOLDOWN_MS;
          this.lastPet = '';
          this.lastPetAt = -Infinity;
        }
        this.travelDeadline = 0;
        this.inFlightZoneTravel = null;
        this.reportZoneTravel();
        this.latest = undefined;
        this.prediction.reset();
        this.hybrid.invalidateCheckpoint();
        this.events.onPositionReset?.(event.transform);
        break;
      case 'MOVEMENT_ACK': {
        const error = this.prediction.acknowledge(event.sequence, event.transform, event.corrected, event.retry);
        if (error === undefined) break;
        if (event.retry) this.hybrid.retryCheckpoint(Date.now());
        else {
          this.diagnostics.positionError = error;
          if (event.corrected) this.hybrid.invalidateCheckpoint();
        }
        break;
      }
      case 'CHAIR_RESULT':
        if (this.pendingChair !== event.requestId) break;
        this.pendingChair = undefined;
        if (event.accepted && this.local) this.events.onLocalChairChange?.(event.chairId);
        const chairRequest = this.chairRequests.get(event.requestId);
        if (chairRequest) chairRequest.resolve(event);
        else if (!event.accepted) this.events.onNetworkError?.('CHAIR_UNAVAILABLE', 'Không thể ngồi vào ghế này.');
        break;
      case 'CHAT_MESSAGE': {
        const pending = this.pendingChat;
        if (
          pending &&
          pending.epoch === this.epoch &&
          event.message.senderId === this.localPlayerId &&
          event.message.channel === pending.channel &&
          event.message.text === pending.text
        ) {
          pending.finish(event.message);
        }
        this.events.onChatMessage?.(event.message);
        break;
      }
      case 'OFFICE_MOMENTS_UPDATED':
        this.events.onOfficeMomentsUpdated?.(event.moments, event.revision);
        break;
      case 'DESK_LAYOUT_UPDATED':
        if (event.revision >= (this.deskRevisions.get(event.deskId) ?? -1)) {
          this.deskRevisions.set(event.deskId, event.revision);
          this.events.onDeskLayoutUpdated?.(event.layout, event.deskId, event.revision);
        }
        break;
      case 'GIFT_RECEIVED':
        this.events.onGiftReceived?.(event.gift);
        break;
      case 'COMMUNITY_GOAL_UPDATED':
        if (event.revision > this.communityRevision) {
          this.communityRevision = event.revision;
          this.events.onCommunityGoalUpdated?.(event.goal, event.revision);
        }
        break;
      case 'NPC_SETTING_RESULT':
        this.npcSettings.get(event.requestId)?.resolve(event);
        break;
      case 'OFFICE_PROP_RESULT':
        this.worldActions.get(event.key)?.resolve(event);
        break;
      case 'WORLD_RESULT':
        if (event.ok && event.inventoryChanged) this.events.onInventoryChange?.();
        this.worldActions.get(event.key)?.resolve(event);
        break;
      case 'SFU_PEERS':
        this.sfuAdmission = event.hz ? readSfuAdmission(event) : undefined;
        this.sfuHz = this.sfuAdmission ? event.hz : 0;
        if (this.sfu && this.sfuAdmission && this.sfuAdmission !== 'legacy') this.replication.enableAvatarHandoffs();
        this.sfu?.update(event, this.localPlayerId, this.sfuAdmission);
        break;
      case 'SFU_RESULT': {
        const pending = this.signals.get(event.requestId);
        if (event.ok) pending?.resolve(event);
        else pending?.reject(new Error('SFU unavailable'));
        break;
      }
      case 'OFFICE_ANNOUNCEMENT_UPDATED':
        if (event.revision <= this.announcementRevision) break;
        this.announcementRevision = event.revision;
        this.events.onOfficeAnnouncementUpdated?.();
        break;
      case 'OFFICE_PROFILE_UPDATED':
        if (event.revision <= this.profileRevision) break;
        this.profileRevision = event.revision;
        this.events.onInventoryChange?.();
        break;
      case 'PONG':
        this.lastPong = Date.now();
        this.diagnostics.ping(event.at);
        break;
      case 'ERROR':
        if (event.code === 'INVALID_CHAT' || event.code === 'CHAT_FORBIDDEN' || event.code === 'CHAT_RATE_LIMIT') {
          this.pendingChat?.finish(null);
        }
        this.events.onNetworkError?.(event.code, event.message);
        break;
    }
  }

  private finishJoin(): void {
    const player = this.replication.player(this.localPlayerId);
    if (!player) throw new Error('Room identity missing from snapshot');
    if (this.pendingChat && this.pendingChat.epoch !== this.epoch) this.pendingChat.finish(null);
    if (this.expiredChatEpoch !== this.epoch) this.expiredChatEpoch = undefined;
    clearTimeout(this.handshake);
    const initial = this.initial;
    this.initial = undefined;
    this.latest = undefined;
    if (!initial) this.events.onPositionReset?.(player);
    this.setPhase('connected');
    if (!initial) {
      this.events.onLocalChairChange?.(player.sittingChairId, player);
      this.events.onRoomReconnected?.();
    }
    this.sfu?.start(this.sfuHz, this.sfuAdmission);
    if (!this.local) this.send({ type: 'PING', at: Date.now() });
    if (this.officeMetadata) this.updateLocalOfficeMetadata(this.officeMetadata);
    initial?.resolve();
  }

  private projectPlayers(force: boolean): void {
    const players = this.replication.players();
    const self = players.find((player) => player.id === this.localPlayerId);
    if (self && !this.local && self.sittingChairId !== this.localChair) {
      this.localChair = self.sittingChairId;
      this.latest = undefined;
      this.prediction.reset();
      this.hybrid.invalidateCheckpoint();
      if (this.ready) this.events.onLocalChairChange?.(self.sittingChairId, self);
    }
    const held = self?.heldItem ?? null;
    if (held !== this.heldItem) {
      this.heldItem = held;
      this.events.onLocalHeldItemChange?.(held);
    }
    const count = players.filter((player) => !player.isNpc).length;
    if (count !== this.count) {
      this.count = count;
      this.events.onOnlineCountChange?.(count);
    }
    const chairs = Object.fromEntries(
      players.flatMap(({ id, sittingChairId }) => (sittingChairId ? [[sittingChairId, id]] : [])),
    );
    const chairFingerprint = JSON.stringify(chairs);
    if (force || chairFingerprint !== this.chairFingerprint) {
      this.chairFingerprint = chairFingerprint;
      this.chairs = chairs;
      this.events.onChairOccupancyChange?.(this.getOccupiedChairs());
    }
    const remotes = players.filter((player) => this.visible(player));
    const fingerprint = JSON.stringify(
      remotes.map((player) => [
        player.id,
        player.nickname,
        player.avatarPresetId,
        player.clothingColorId,
        player.sittingChairId,
        player.heldItem,
        player.workingStatus,
        player.hasGlasses,
        player.hasHeadphones,
        player.zoneId,
        player.claimedDeskId,
        player.equippedPet?.petId,
        player.equippedPet?.accessoryId,
        player.equippedPet?.nickname,
        player.activeBadgeId,
        player.actionLabelVi,
        player.speechBubble,
        player.emote,
        player.emoteUntil,
      ]),
    );
    if (force || fingerprint !== this.remoteFingerprint) {
      this.remoteFingerprint = fingerprint;
      this.events.onRemotePlayersChange?.(remotes);
    }
  }

  private visible(player: NetworkPlayerSnapshot): boolean {
    if (player.id === this.localPlayerId) return false;
    const self = this.replication.player(this.localPlayerId);
    return Boolean(this.local || !self || Math.hypot(player.x - self.x, player.z - self.z) <= this.radius);
  }

  private send(command: RoomCommand, beforeSnapshot = false): boolean {
    if (!this.ready && !beforeSnapshot) return false;
    const sent = this.reliable.send(command);
    if (sent) this.diagnostics.message(JSON.stringify(command).length);
    return sent;
  }
}
