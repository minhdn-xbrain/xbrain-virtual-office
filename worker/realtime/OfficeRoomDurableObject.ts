import { DurableObject } from 'cloudflare:workers';
import {
  PRIMARY_OFFICE_ROOM_ID, ROOM_PROTOCOL_VERSION, type RoomClientMessage, type RoomProfile, type RoomServerMessage, type RoomTransform,
} from '../../src/infrastructure/cloudflare/network/roomProtocol';
import { canAccessChatChannel } from '../../src/modules/identity';
import { getChannelForZone, sanitizeChatMessage, shouldDeliverChatMessage } from '../../src/modules/social';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import type { ChatChannel, EmoteType } from '../../src/kernel/types/social';
import type { PlayerProfileState } from '../../src/kernel/ports/officeSave';
import type { Env } from '../env';
import { loadProfile, loadWorld } from '../database/officeRepository';
import { ApiError, errorResponse } from '../middleware/http';
import { hashPassword, verifyPassword } from '../services/password';
import {
  CHAT_INTERVAL_MS, DEFAULT_VISIBILITY_RADIUS, JOIN_TIMEOUT_MS, MAX_CONNECTIONS, MAX_ROOM_MESSAGE_RATE,
  MESSAGE_RATE_WINDOW_MS, MIN_TRANSFORM_INTERVAL_MS, ROOM_IDLE_MS, ROOM_SWEEP_MS,
} from './roomConstants';
import { isVisible, joinedSockets, occupiedChairs, restoreConnections } from './roomState';
import type { RoomConnection } from './roomTypes';
import { isValidTransform, parseClientMessage, readRoomIdentity, zoneAt } from './roomValidation';

type Event = RoomServerMessage extends infer T ? T extends RoomServerMessage ? Omit<T, 'v'> : never : never;
export type PersistenceEvent = Extract<Event, { type: 'DESK_LAYOUT_UPDATED' | 'GIFT_RECEIVED' | 'COMMUNITY_GOAL_UPDATED' }>;
type OfficeMetadata = Pick<PlayerProfileState, 'claimedDeskId' | 'activeBadgeId' | 'equippedPet'>;

const chairs = new Map(OFFICE_MAP_DATA.chairs.map((chair) => [chair.id, chair]));

export class OfficeRoomDurableObject extends DurableObject<Env> {
  private readonly connections = restoreConnections(this.ctx.getWebSockets());
  private readonly radius = Number(this.env.ROOM_VISIBILITY_RADIUS) > 0
    ? Number(this.env.ROOM_VISIBILITY_RADIUS) : DEFAULT_VISIBILITY_RADIUS;

  async fetch(request: Request): Promise<Response> {
    const identity = readRoomIdentity(request);
    if (!identity || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return errorResponse(new ApiError(401, 'ROOM_SESSION_REQUIRED', 'A room session is required.'));
    }
    if (this.isRecentlyRevoked(identity.tokenHash)) {
      return errorResponse(new ApiError(401, 'ROOM_SESSION_REQUIRED', 'A room session is required.'));
    }
    for (const [socket, connection] of this.connections) {
      if (connection.identity.user.id === identity.user.id) this.disconnect(socket, 4001, 'Session replaced');
    }
    if (this.connections.size >= MAX_CONNECTIONS) {
      return errorResponse(new ApiError(503, 'ROOM_FULL', 'The office room is at capacity.'));
    }
    const [client, server] = Object.values(new WebSocketPair());
    const now = Date.now();
    this.ctx.acceptWebSocket(server);
    const connection: RoomConnection = {
      identity, player: null, openedAt: now, lastSeenAt: now,
      lastMoveAt: 0, lastChatAt: 0, messagesInWindow: 0, windowStartedAt: now,
    };
    this.connections.set(server, connection);
    server.serializeAttachment(connection);
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || alarm > now + JOIN_TIMEOUT_MS) {
      await this.ctx.storage.setAlarm(now + JOIN_TIMEOUT_MS);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // Internal RPC keeps deliberately expensive KDF work within the Durable Object CPU budget.
  hashEmployeePassword(password: string): Promise<string> {
    return hashPassword(password);
  }

  verifyEmployeePassword(password: string, hash: string | null): Promise<boolean> {
    return verifyPassword(password, hash);
  }

  revokeRoomSession(tokenHash: string): void {
    const sql = this.ctx.storage.sql;
    const now = Date.now();
    sql.exec('CREATE TABLE IF NOT EXISTS recent_revocations (token_hash TEXT PRIMARY KEY, until_ms INTEGER NOT NULL)');
    sql.exec('DELETE FROM recent_revocations WHERE until_ms <= ?', now);
    // Covers a Worker upgrade authenticated immediately before the database revocation.
    sql.exec('INSERT OR REPLACE INTO recent_revocations VALUES (?, ?)', tokenHash, now + ROOM_IDLE_MS);
    for (const [socket, connection] of this.connections) {
      if (connection.identity.tokenHash === tokenHash) this.disconnect(socket, 4401, 'Session revoked');
    }
  }

  private isRecentlyRevoked(tokenHash: string): boolean {
    const sql = this.ctx.storage.sql;
    if (!sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'recent_revocations'").toArray().length) return false;
    return sql.exec('SELECT 1 FROM recent_revocations WHERE token_hash = ? AND until_ms > ?', tokenHash, Date.now())
      .toArray().length > 0;
  }

  publishOfficeChanges(events: PersistenceEvent[], playerId: string, metadata: OfficeMetadata, revision: number): void {
    const latest = this.ctx.storage.sql;
    latest.exec('CREATE TABLE IF NOT EXISTS office_event_revision (event_key TEXT PRIMARY KEY, revision INTEGER NOT NULL)');
    for (const event of events) {
      if (event.type === 'GIFT_RECEIVED') {
        for (const { socket, player } of joinedSockets(this.connections)) {
          if (player.id === event.gift.toPlayerId) this.send(socket, event);
        }
        continue;
      }
      const key = event.type === 'DESK_LAYOUT_UPDATED' ? `desk:${event.deskId}` : 'community';
      if (this.recordRevision(key, event.revision)) this.broadcast(event);
    }
    const entry = joinedSockets(this.connections).find(({ player }) => player.id === playerId);
    if (entry && this.recordRevision(`profile:${playerId}`, revision)) this.setMetadata(entry.socket, entry.connection, metadata);
  }

  private recordRevision(key: string, revision: number): boolean {
    const results = this.ctx.storage.sql.exec(`
      INSERT INTO office_event_revision VALUES (?, ?) ON CONFLICT(event_key) DO UPDATE SET revision = excluded.revision
      WHERE excluded.revision > office_event_revision.revision RETURNING revision
    `, key, revision).toArray();
    return results.length > 0;
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const connection = this.connections.get(socket);
    if (!connection) return;
    const now = Date.now();
    if (connection.identity.expiresAt <= now) {
      this.disconnect(socket, 4401, 'Session expired');
      return;
    }
    if (now - connection.windowStartedAt >= MESSAGE_RATE_WINDOW_MS) {
      connection.windowStartedAt = now;
      connection.messagesInWindow = 0;
    }
    connection.messagesInWindow++;
    if (connection.messagesInWindow > MAX_ROOM_MESSAGE_RATE) {
      this.disconnect(socket, 4408, 'Message rate exceeded');
      return;
    }
    connection.lastSeenAt = now;
    socket.serializeAttachment(connection);
    const message = parseClientMessage(raw);
    if (!message) return this.fail(socket, 'INVALID_MESSAGE', 'The room message is invalid.');
    if (message.type === 'JOIN_ROOM') {
      if (!connection.player) this.join(socket, connection, message.profile);
      return;
    }
    const player = connection.player;
    if (!player) return this.fail(socket, 'JOIN_REQUIRED', 'Join the room first.');
    try {
      await this.handleMessage(socket, connection, player, message, now);
    } catch {
      this.fail(socket, 'ROOM_UNAVAILABLE', 'The room could not process the request.');
    }
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    this.disconnect(socket);
    this.closeSocket(socket, 1000, 'Closed');
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    this.disconnect(socket, 1011, 'Connection failed');
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    for (const [socket, connection] of this.connections) {
      if (connection.identity.expiresAt <= now) this.disconnect(socket, 4401, 'Session expired');
      else if (!connection.player && now - connection.openedAt >= JOIN_TIMEOUT_MS) this.disconnect(socket, 4408, 'Join timed out');
      else if (now - connection.lastSeenAt >= ROOM_IDLE_MS) this.disconnect(socket, 4408, 'Connection stale');
    }
    if (this.connections.size) {
      const next = Math.min(now + ROOM_SWEEP_MS, ...[...this.connections.values()].map((connection) => (
        Math.min(connection.identity.expiresAt, connection.lastSeenAt + ROOM_IDLE_MS,
          connection.player ? Infinity : connection.openedAt + JOIN_TIMEOUT_MS)
      )));
      await this.ctx.storage.setAlarm(Math.max(now + 1, next));
    }
  }

  private join(socket: WebSocket, connection: RoomConnection, cosmetics: RoomProfile): void {
    const { user } = connection.identity;
    const { x, z, rotationY } = OFFICE_MAP_DATA.spawnPoint;
    const player: NetworkPlayerSnapshot = {
      ...cosmetics, id: user.id, nickname: user.displayName,
      avatarPresetId: cosmetics.avatarPresetId ?? user.avatarPresetId,
      clothingColorId: cosmetics.clothingColorId ?? user.clothingColorId,
      x, y: 0, z, rotationY, sittingChairId: null, emote: null, zoneId: zoneAt(x, z),
    };
    connection.player = player;
    socket.serializeAttachment(connection);
    const occupants = joinedSockets(this.connections, socket);
    this.send(socket, {
      type: 'ROOM_SNAPSHOT', roomId: PRIMARY_OFFICE_ROOM_ID, playerId: user.id, onlineCount: occupants.length + 1,
      players: occupants.filter((other) => isVisible(player, other.player, this.radius)).map((other) => other.player),
      occupiedChairs: occupiedChairs(occupants.map((entry) => entry.player)),
    });
    for (const other of occupants) {
      if (isVisible(player, other.player, this.radius)) this.send(other.socket, { type: 'PLAYER_JOINED', player });
      this.send(other.socket, { type: 'ONLINE_COUNT', count: occupants.length + 1 });
    }
  }

  private async handleMessage(socket: WebSocket, connection: RoomConnection, player: NetworkPlayerSnapshot,
    message: Exclude<RoomClientMessage, { type: 'JOIN_ROOM' }>, now: number): Promise<void> {
    switch (message.type) {
      case 'PLAYER_TRANSFORM':
        this.move(socket, connection, player, message.transform, now);
        return;
      case 'REQUEST_SIT':
        this.sit(socket, connection, player, message.chairId, message.requestId);
        return;
      case 'RELEASE_CHAIR':
        if (player.sittingChairId === message.chairId) {
          this.updatePlayer(socket, connection, { ...player, sittingChairId: null });
          this.broadcastChairs();
        }
        return;
      case 'CHAT_MESSAGE':
        this.chat(socket, connection, player, message.channel, message.text, now);
        return;
      case 'TRIGGER_EMOTE':
        this.emote(socket, player, message.emote);
        return;
      case 'UPDATE_PROFILE':
        this.updatePlayer(socket, connection, { ...player, ...message.profile });
        return;
      case 'UPDATE_OFFICE_METADATA':
        if (connection.identity.user.accountType === 'employee') {
          const profile = await loadProfile(this.env.DB, player.id);
          if (this.connections.get(socket) === connection) this.setMetadata(socket, connection, profile);
        }
        return;
      case 'DESK_LAYOUT_UPDATE': {
        if (!OFFICE_MAP_DATA.desks.some((desk) => desk.id === message.deskId)) {
          return this.fail(socket, 'UNKNOWN_DESK', 'This desk does not exist.');
        }
        const { world, revision } = await loadWorld(this.env.DB);
        this.send(socket, { type: 'DESK_LAYOUT_UPDATED', deskId: message.deskId, layout: world.deskLayouts[message.deskId] ?? null, revision });
        return;
      }
      case 'PING':
        this.send(socket, { type: 'PONG' });
    }
  }

  private move(socket: WebSocket, connection: RoomConnection, player: NetworkPlayerSnapshot, transform: RoomTransform, now: number): void {
    if (!isValidTransform(transform)) return this.fail(socket, 'INVALID_TRANSFORM', 'The position is outside the office bounds.');
    if (now - connection.lastMoveAt < MIN_TRANSFORM_INTERVAL_MS || player.sittingChairId) return;
    connection.lastMoveAt = now;
    const isMoving = Math.hypot(player.x - transform.x, player.z - transform.z) > 0.01;
    const next = { ...player, ...transform, isMoving, zoneId: zoneAt(transform.x, transform.z) };
    if (!isMoving && player.y === next.y && player.rotationY === next.rotationY && player.isMoving === isMoving) return;
    this.updatePlayer(socket, connection, next, { type: 'PLAYER_TRANSFORM', playerId: player.id, transform, isMoving, zoneId: next.zoneId });
  }

  private sit(socket: WebSocket, connection: RoomConnection, player: NetworkPlayerSnapshot, chairId: string, requestId: string): void {
    const chair = chairs.get(chairId);
    const busy = joinedSockets(this.connections, socket).some((entry) => entry.player.sittingChairId === chairId);
    if (!chair || busy) {
      this.send(socket, { type: 'CHAIR_RESULT', chairId, requestId, accepted: false });
      return;
    }
    const next = {
      ...player, sittingChairId: chairId, x: chair.x, z: chair.z, y: chair.seatY,
      rotationY: chair.facingYaw, zoneId: chair.zoneId, isMoving: false,
    };
    this.updatePlayer(socket, connection, next);
    this.send(socket, { type: 'CHAIR_RESULT', chairId, requestId, accepted: true });
    this.broadcastChairs();
  }

  private chat(socket: WebSocket, connection: RoomConnection, player: NetworkPlayerSnapshot, channel: ChatChannel, raw: string, now: number): void {
    const text = sanitizeChatMessage(raw.replace(/[\p{Cc}\p{Cf}]/gu, ' '));
    if (!text) return this.fail(socket, 'INVALID_CHAT', 'Enter a chat message.');
    if (!canAccessChatChannel(connection.identity.user, channel) ||
      (channel === 'meeting:A03' && player.zoneId !== 'A03')) {
      return this.fail(socket, 'CHAT_FORBIDDEN', 'This chat channel is unavailable here.');
    }
    if (now - connection.lastChatAt < CHAT_INTERVAL_MS) return this.fail(socket, 'CHAT_RATE_LIMIT', 'Please wait before sending another message.');
    connection.lastChatAt = now;
    socket.serializeAttachment(connection);
    const message = {
      text, id: crypto.randomUUID(), senderId: player.id, senderName: player.nickname, timestamp: now,
      channel, senderX: player.x, senderZ: player.z,
    };
    this.send(socket, { type: 'CHAT_MESSAGE', message });
    for (const other of joinedSockets(this.connections, socket)) {
      if (canAccessChatChannel(other.connection.identity.user, channel) && shouldDeliverChatMessage(message, {
        playerId: other.player.id, x: other.player.x, z: other.player.z, zoneId: other.player.zoneId ?? null,
        activeChannel: getChannelForZone(other.player.zoneId),
      })) this.send(other.socket, { type: 'CHAT_MESSAGE', message });
    }
  }

  private emote(socket: WebSocket, player: NetworkPlayerSnapshot, emote: EmoteType): void {
    for (const other of joinedSockets(this.connections, socket)) {
      if (isVisible(player, other.player, this.radius)) this.send(other.socket, { type: 'EMOTE', playerId: player.id, emote });
    }
  }

  private setMetadata(socket: WebSocket, connection: RoomConnection, metadata: OfficeMetadata): void {
    if (!connection.player) return;
    const { claimedDeskId, activeBadgeId, equippedPet } = metadata;
    this.updatePlayer(socket, connection, {
      ...connection.player, claimedDeskId, activeBadgeId,
      equippedPet: equippedPet ? { ...equippedPet, behavior: 'follow' } : null,
    });
  }

  private updatePlayer(socket: WebSocket, connection: RoomConnection, player: NetworkPlayerSnapshot, event?: Event): void {
    const before = connection.player;
    connection.player = player;
    socket.serializeAttachment(connection);
    for (const other of joinedSockets(this.connections, socket)) {
      const seen = before && isVisible(before, other.player, this.radius);
      const visible = isVisible(player, other.player, this.radius);
      if (!seen && visible) {
        this.send(other.socket, { type: 'PLAYER_JOINED', player });
        this.send(socket, { type: 'PLAYER_JOINED', player: other.player });
      } else if (seen && !visible) {
        this.send(other.socket, { type: 'PLAYER_LEFT', playerId: player.id });
        this.send(socket, { type: 'PLAYER_LEFT', playerId: other.player.id });
      } else if (visible) {
        this.send(other.socket, event ?? { type: 'PLAYER_UPDATED', player });
      }
    }
  }

  private broadcastChairs(): void {
    this.broadcast({
      type: 'CHAIR_OCCUPANCY_UPDATED', occupiedChairs: occupiedChairs(joinedSockets(this.connections).map(({ player }) => player)),
    });
  }

  private disconnect(socket: WebSocket, closeCode?: number, reason?: string): void {
    const player = this.connections.get(socket)?.player;
    this.connections.delete(socket);
    socket.serializeAttachment(null);
    if (closeCode) this.closeSocket(socket, closeCode, reason);
    if (!player) return;
    const remaining = joinedSockets(this.connections);
    for (const other of remaining) {
      if (isVisible(player, other.player, this.radius)) this.send(other.socket, { type: 'PLAYER_LEFT', playerId: player.id });
      this.send(other.socket, { type: 'ONLINE_COUNT', count: remaining.length });
    }
    if (player.sittingChairId) this.broadcastChairs();
  }

  private closeSocket(socket: WebSocket, code: number, reason?: string): void {
    if (socket.readyState < WebSocket.CLOSED) socket.close(code, reason);
  }

  private broadcast(event: Event): void {
    const serialized = JSON.stringify({ v: ROOM_PROTOCOL_VERSION, ...event });
    for (const { socket } of joinedSockets(this.connections)) this.write(socket, serialized);
  }

  private send(socket: WebSocket, event: Event): void {
    this.write(socket, JSON.stringify({ v: ROOM_PROTOCOL_VERSION, ...event }));
  }

  private write(socket: WebSocket, text: string): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(text);
    } catch {
      this.closeSocket(socket, 1011, 'Connection failed');
    }
  }

  private fail(socket: WebSocket, code: string, message: string): void {
    this.send(socket, { type: 'ERROR', code, message });
  }
}
