import { Server, type Connection, type ConnectionContext } from 'partyserver';
import {
  messageText,
  type RoomClientMessage,
  type RoomEvent,
  type RoomProfile,
  type SfuOperation,
} from '../../shared/multiplayer/protocol/messages';
import {
  DEFAULT_VISIBILITY_RADIUS,
  PET_STATE_INTERVAL_MS,
  PRIMARY_OFFICE_ROOM_ID,
  ROOM_PROTOCOL_VERSION,
  ROOM_TRAVEL_COOLDOWN_MS,
} from '../../shared/multiplayer/protocol/version';
import { createWorldWriter, writeEntity, writePlayer } from '../../shared/multiplayer/schema/WorldState';
import { canAccessChatChannel, hasPermission } from '../../src/modules/identity';
import { getChannelForZone, sanitizeChatMessage, shouldDeliverChatMessage } from '../../src/modules/social';
import { findSafePetSpot, PET_FOLLOW_TARGET_DIST } from '../../src/world/engine/petBehavior';
import { PET_RADIUS } from '../../src/world/engine/petNavigation';
import { isPointBlocked } from '../../src/world/engine/navigation';
import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR } from '../../src/world/map/officeMapData';
import { computeSafeStandPosition } from '../../src/world/engine/interaction';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import { EMOTE_COOLDOWN_MS, EMOTE_DURATIONS, type ChatChannel } from '../../src/kernel/types/social';
import type { PlayerProfileState } from '../../src/kernel/ports/officeSave';
import type { Env } from '../env';
import { getLocalDateKey, getOfficeHour } from '../../src/kernel/types/dateKeys';
import type { ActivityKind } from '../../src/kernel/types/activity';
import { recordVerifiedActivity } from '../services/officeCommands';
import { loadCommandSnapshot, loadWorld } from '../database/officeRepository';
import { equippedAvatarAppearance } from '../../src/modules/customization';
import { getItemDefinition } from '../../src/modules/inventory';
import { CLOTHING_COLORS, getAvatarPresetById } from '../../src/world/config/avatars';
import { ApiError, errorResponse } from '../middleware/http';
import { hashPassword, verifyPassword } from '../services/password';
import { readSessionByHash, requireAdmin } from '../services/auth';
import { officeMapWithDoor, petMapWithDoor } from '../../src/world/engine/officeDoors';
import { acceptMovement, movementAck, zoneAt } from './MovementAuthority';
import { RoomNpcs } from './RoomNpcs';
import { RoomVisibility, roomVisibilityFrame } from './RoomVisibility';
import { OfficeProps } from './OfficeProps';
import { WorldAuthority } from './WorldAuthority';
import { QuotaController } from './QuotaController';
import { PilotQuotaController } from './PilotQuotaController';
import {
  CHAT_INTERVAL_MS,
  JOIN_TIMEOUT_MS,
  MAX_CONNECTIONS,
  MAX_ROOM_MESSAGE_RATE,
  MAX_ROOM_MOVEMENTS_PER_WINDOW,
  MESSAGE_RATE_WINDOW_MS,
  MIN_TRANSFORM_INTERVAL_MS,
  MOVEMENT_IDLE_MS,
  NPC_TICK_INTERVAL_MS,
  ROOM_IDLE_MS,
  ROOM_RESUME_MS,
  SESSION_RECHECK_MS,
  WORLD_PATCH_INTERVAL_MS,
} from './roomConstants';
import type { RoomConnection } from './roomTypes';
import { parseClientMessage, readRoomIdentity } from './roomValidation';
import { SfuSessionAdapter, type SfuSession } from './sfu/SfuSessionAdapter';
import {
  hasSfuPilotConfig,
  sfuPilotCohort,
  sfuPilotDelivery,
  sfuPilotLeaseFields,
  sfuPilotPolicy,
} from './sfu/PilotPolicy';

export type PersistenceEvent = Extract<
  RoomEvent,
  { type: 'DESK_LAYOUT_UPDATED' | 'GIFT_RECEIVED' | 'COMMUNITY_GOAL_UPDATED' | 'OFFICE_MOMENTS_UPDATED' }
>;
type OfficeMetadata = Pick<PlayerProfileState, 'claimedDeskId' | 'activeBadgeId' | 'equippedPet'> & {
  equippedAppearance: NonNullable<RoomConnection['equippedAppearance']>;
};
const freeShirt = (clothingColorId: string | undefined, avatarPresetId: string) =>
  CLOTHING_COLORS.some((entry) => entry.id === clothingColorId) && clothingColorId
    ? clothingColorId
    : getAvatarPresetById(avatarPresetId).defaultShirtId;
// Read connection attachments as domain records. All changes use setState with a new record.
type Socket = Omit<Connection<RoomConnection>, 'state'> & { readonly state: Readonly<RoomConnection> | null };
const chairs = new Map(OFFICE_MAP_DATA.chairs.map((chair) => [chair.id, chair]));

export class OfficeRoomDurableObject extends Server<Env> {
  static options = { hibernate: true };

  private readonly writer = createWorldWriter();
  private readonly npcs = new RoomNpcs(this.ctx.storage, this.writer.state);
  private readonly props = new OfficeProps(this.ctx.storage.sql, this.writer.state);
  private readonly authority = new WorldAuthority(this.env.DB, this.writer.state, this.env.OFFICE_BUSINESS_TIME_ZONE);
  private readonly sfu = new SfuSessionAdapter(this.env);
  private readonly quota = new QuotaController(this.ctx.storage.sql, this.env.REALTIME_SFU_DAILY_BYTES);
  private readonly pilotQuota = new PilotQuotaController(this.ctx.storage.sql, this.env.REALTIME_SFU_DAILY_BYTES);
  private readonly radius =
    Number(this.env.ROOM_VISIBILITY_RADIUS) > 0
      ? Math.min(
          2 * Math.hypot(OFFICE_MAP_DATA.halfWidth, OFFICE_MAP_DATA.halfDepth),
          Number(this.env.ROOM_VISIBILITY_RADIUS),
        )
      : DEFAULT_VISIBILITY_RADIUS;
  private readonly visibility = new Map<string, RoomVisibility>();
  private readonly sfuBusy = new WeakSet<Socket>();
  private readonly sfuFingerprints = new WeakMap<Socket, string>();
  private sfuSweepUnavailable = false;
  private worldQueue: Promise<unknown> = Promise.resolve();
  private npcTimer?: ReturnType<typeof setTimeout>;
  private patchTimer?: ReturnType<typeof setTimeout>;
  private lastPatchAt = -Infinity;
  private movementIdleTimer?: ReturnType<typeof setTimeout>;
  private nextSessionCheckAt = 0;

  async readInteractionPose(playerId: string, tokenHash: string) {
    await this.setName(PRIMARY_OFFICE_ROOM_ID);
    const now = Date.now();
    const socket = this.members().find(
      ({ state }) =>
        state?.identity.user.id === playerId &&
        state.identity.tokenHash === tokenHash &&
        state.identity.user.accountType === 'employee' &&
        now - state.lastSeenAt < ROOM_IDLE_MS,
    );
    const member = socket?.state;
    const player = member?.player;
    if (
      !member ||
      !player ||
      this.writer.state.players.get(playerId)?.epoch !== member.epoch ||
      this.isRecentlyRevoked(tokenHash)
    )
      return null;
    const settleInMs = Math.max(0, (member.lastDisplacementAt ?? -Infinity) + MOVEMENT_IDLE_MS - now);
    return {
      x: player.x,
      y: player.y,
      z: player.z,
      sittingChairId: player.sittingChairId,
      isMoving: settleInMs > 0,
      settleInMs,
    };
  }

  private async recordActivity(socket: Socket, kind: ActivityKind, eventId: string): Promise<void> {
    const member = socket.state;
    if (!member || member.identity.user.accountType !== 'employee') return;
    const auth = await readSessionByHash(member.identity.tokenHash, this.env.DB);
    if (!auth || socket.state?.epoch !== member.epoch || socket.readyState !== WebSocket.OPEN) return;
    const outcome = await recordVerifiedActivity(
      this.env.DB,
      {
        user: auth.user,
        authorityId: member.epoch,
        timeZone: this.env.OFFICE_BUSINESS_TIME_ZONE,
        log: (event, fields) =>
          console.log(
            JSON.stringify({
              event,
              runtime: 'cloudflare',
              commandType: 'RECORD_ACTIVITY_EVENT',
              commandId: `${kind}:${eventId}`,
              version: this.env.CF_VERSION_METADATA?.id,
              gitCommit: this.env.CF_VERSION_METADATA?.tag,
              ...fields,
            }),
          ),
      },
      kind,
      eventId,
    );
    if (!outcome.result.deduplicated && outcome.result.revision !== undefined) {
      const revision = outcome.result.revision;
      this.send(socket, { type: 'OFFICE_PROFILE_UPDATED', revision });
      if (JSON.stringify(outcome.before?.officeMoments) !== JSON.stringify(outcome.result.world.officeMoments)) {
        this.publishWorldEvent({
          type: 'OFFICE_MOMENTS_UPDATED',
          moments: outcome.result.world.officeMoments ?? [],
          revision,
        });
      }
    }
  }

  private morningActivity(socket: Socket, now: number): Promise<void> {
    return this.recordActivity(socket, 'morning_start', getLocalDateKey(now, this.env.OFFICE_BUSINESS_TIME_ZONE));
  }

  private async overtimeActivity(socket: Socket, now: number): Promise<void> {
    const member = socket.state;
    const minute = Math.floor(now / 60_000) - 1;
    if (!member?.joinedAt || member.joinedAt > minute * 60_000 || member.lastOvertimeMinute === minute) return;
    const timeZone = this.env.OFFICE_BUSINESS_TIME_ZONE;
    const hour = getOfficeHour(minute * 60_000, timeZone);
    if (hour >= 8 && hour < 18) return;
    await this.recordActivity(socket, 'overtime', String(minute));
    if (socket.state?.epoch === member.epoch) socket.setState({ ...socket.state, lastOvertimeMinute: minute });
  }

  async onStart(): Promise<void> {
    await this.authority.load();
    this.props.load();
    const now = Date.now();
    for (const socket of this.connections()) {
      const state = socket.state;
      if (!state) continue;
      if (state.protocolVersion !== ROOM_PROTOCOL_VERSION) {
        this.disconnect(socket, 4401, 'Refresh to update the office client', true, false);
      } else if (
        socket.readyState === WebSocket.OPEN &&
        state.identity.expiresAt > now &&
        now - state.lastSeenAt < ROOM_IDLE_MS
      ) {
        if (!state.player) continue;
        if (state.player.isMoving && now - state.lastMoveAt >= MOVEMENT_IDLE_MS) {
          const resting = { ...state, player: this.stoppedPlayer(state.player) };
          socket.setState(resting);
          this.writeMember(resting);
        } else {
          this.writeMember(state);
          if (state.player.isMoving) this.scheduleMovementIdle(now, state.lastMoveAt);
        }
      } else {
        const expired = state.identity.expiresAt <= now;
        this.disconnect(
          socket,
          expired ? 4401 : 4408,
          expired ? 'Session expired' : 'Connection stale',
          !expired,
          false,
        );
      }
    }
    const attached = [...this.connections()].filter((socket) => socket.state && socket.readyState === WebSocket.OPEN);
    if (attached.length) await this.checkSessions(attached, now, false);
    this.npcs.load();
    this.writer.state.time = Date.now();
    // Encoder references are process-local. Rebase clients when PartyServer wakes the room.
    const frame = roomVisibilityFrame(this.writer.state);
    for (const socket of this.members()) this.write(socket, this.projectVisibility(socket, frame).full());
    this.writer.discard();
    this.startNpcClock();
    if ([...this.connections()].some((socket) => socket.state))
      await this.scheduleSfuSweep(Math.min(now + SESSION_RECHECK_MS, this.refreshSfu()));
  }

  async fetch(request: Request): Promise<Response> {
    const identity = readRoomIdentity(request);
    if (
      !identity ||
      request.headers.get('Upgrade')?.toLowerCase() !== 'websocket' ||
      this.isRecentlyRevoked(identity.tokenHash)
    ) {
      return errorResponse(new ApiError(401, 'ROOM_SESSION_REQUIRED', 'A room session is required.'));
    }
    const others = [...this.connections()].filter((socket) => socket.state && socket.readyState === WebSocket.OPEN);
    if (
      others.length >= MAX_CONNECTIONS &&
      !others.some((socket) => socket.state?.identity.user.id === identity.user.id)
    ) {
      return errorResponse(new ApiError(503, 'ROOM_FULL', 'The office room is at capacity.'));
    }
    return super.fetch(request);
  }

  async onConnect(connection: Connection, { request }: ConnectionContext): Promise<void> {
    const socket = connection as unknown as Socket;
    const identity = readRoomIdentity(request);
    if (!identity || this.isRecentlyRevoked(identity.tokenHash)) return socket.close(4401, 'Room session required');
    const others = [...this.connections()].filter(
      (other) => other !== socket && other.state && other.readyState === WebSocket.OPEN,
    );
    for (const other of others) {
      if (other.state?.identity.user.id === identity.user.id && !other.state.player) {
        this.disconnect(other, 4001, 'Session replaced');
      }
    }
    const remaining = others.filter((other) => other.state);
    if (
      remaining.length >= MAX_CONNECTIONS &&
      !remaining.some((other) => other.state?.identity.user.id === identity.user.id)
    ) {
      return socket.close(4408, 'Room full');
    }
    const now = Date.now();
    const pilot = this.sfu.enabled ? sfuPilotPolicy(this.env, now) : null;
    socket.setState({
      identity,
      sfuOrigin: pilot && pilot.origin === new URL(request.url).origin ? pilot.origin : undefined,
      protocolVersion: ROOM_PROTOCOL_VERSION,
      player: null,
      epoch: crypto.randomUUID(),
      sequence: 0,
      openedAt: now,
      lastSeenAt: now,
      lastMoveAt: now,
      lastChatAt: 0,
      lastTravelAt: 0,
      lastSfuAt: 0,
      lastWorldActionAt: 0,
      lastPetAt: 0,
      messagesInWindow: 0,
      windowStartedAt: now,
    });
    await this.scheduleSweep(now + JOIN_TIMEOUT_MS);
  }

  // These RPCs preserve the existing D1 authentication and office command entry points.
  hashEmployeePassword(password: string): Promise<string> {
    return hashPassword(password);
  }
  verifyEmployeePassword(password: string, hash: string | null): Promise<boolean> {
    return verifyPassword(password, hash);
  }

  async revokeRoomGuestsIfDisabled(): Promise<void> {
    await this.setName(PRIMARY_OFFICE_ROOM_ID);
    const { world } = await loadWorld(this.env.DB, this.env.OFFICE_BUSINESS_TIME_ZONE);
    if (world.guestAccessEnabled) return;
    for (const socket of this.connections()) {
      if (socket.state?.identity.user.accountType === 'guest')
        this.disconnect(socket, 4401, 'Guest access disabled', false);
    }
  }

  revokeRoomSession(tokenHash: string): void {
    this.revokeRoomSessions([tokenHash]);
  }

  revokeRoomSessions(tokenHashes: string[]): void {
    if (!tokenHashes.length) return;
    const hashes = new Set(tokenHashes);
    const sql = this.ctx.storage.sql;
    const now = Date.now();
    sql.exec('CREATE TABLE IF NOT EXISTS recent_revocations (token_hash TEXT PRIMARY KEY, until_ms INTEGER NOT NULL)');
    sql.exec('DELETE FROM recent_revocations WHERE until_ms <= ?', now);
    for (const hash of hashes)
      sql.exec('INSERT OR REPLACE INTO recent_revocations VALUES (?, ?)', hash, now + ROOM_IDLE_MS);
    for (const socket of this.connections()) {
      const hash = socket.state?.identity.tokenHash;
      if (hash && hashes.has(hash)) this.disconnect(socket, 4401, 'Session revoked', false);
    }
  }

  private isRecentlyRevoked(tokenHash: string): boolean {
    const sql = this.ctx.storage.sql;
    if (!sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'recent_revocations'").toArray().length) return false;
    return (
      sql
        .exec('SELECT 1 FROM recent_revocations WHERE token_hash = ? AND until_ms > ?', tokenHash, Date.now())
        .toArray().length > 0
    );
  }

  async publishOfficeChanges(
    events: PersistenceEvent[],
    playerId: string,
    metadata: OfficeMetadata,
    revision: number,
  ): Promise<void> {
    await this.setName(PRIMARY_OFFICE_ROOM_ID);
    this.ensureOfficeEventTable();
    for (const event of events) {
      if (event.type === 'GIFT_RECEIVED') {
        for (const socket of this.members()) {
          if (socket.state!.player!.id === event.gift.toPlayerId) this.send(socket, event);
        }
        continue;
      }
      this.publishWorldEvent(event);
    }
    const socket = this.members().find((member) => member.state!.player!.id === playerId);
    if (socket) this.setMetadata(socket, metadata, revision);
  }

  async publishAnnouncementUpdate(revision: number): Promise<void> {
    await this.setName(PRIMARY_OFFICE_ROOM_ID);
    this.ensureOfficeEventTable();
    if (this.recordRevision('announcement', revision)) this.emit({ type: 'OFFICE_ANNOUNCEMENT_UPDATED', revision });
  }

  private ensureOfficeEventTable(): void {
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS office_event_revision (event_key TEXT PRIMARY KEY, revision INTEGER NOT NULL)',
    );
  }

  private publishWorldEvent(event: Exclude<PersistenceEvent, { type: 'GIFT_RECEIVED' }>): void {
    this.ensureOfficeEventTable();
    const key =
      event.type === 'DESK_LAYOUT_UPDATED'
        ? `desk:${event.deskId}`
        : event.type === 'OFFICE_MOMENTS_UPDATED'
          ? 'moments'
          : 'community';
    if (this.recordRevision(key, event.revision)) this.emit(event);
  }

  async invalidatePrivateProfile(playerId: string, revision: number): Promise<void> {
    await this.setName(PRIMARY_OFFICE_ROOM_ID);
    const matching = () =>
      [...this.connections()].filter(
        (socket) => socket.readyState === WebSocket.OPEN && socket.state?.identity.user.id === playerId,
      );
    if (!matching().length) return; // Offline clients load the current snapshot on reconnect.
    if (!matching().some((socket) => socket.state?.player)) throw new Error('Profile recipient is still joining');
    const snapshot = await loadCommandSnapshot(
      this.env.DB,
      playerId,
      '@snapshot',
      Date.now(),
      this.env.OFFICE_BUSINESS_TIME_ZONE,
    );
    if (snapshot.revision < revision) throw new Error('Private profile snapshot is behind its committed notice');
    const equippedAppearance = equippedAvatarAppearance(snapshot.profile, (id) =>
      getItemDefinition(id, snapshot.world.catalogRevisions),
    );
    const targets = matching();
    if (targets.some((socket) => !socket.state?.player)) throw new Error('Profile recipient is still joining');
    for (const target of targets) {
      this.setMetadata(target, { ...snapshot.profile, equippedAppearance }, snapshot.revision);
      this.send(target, { type: 'OFFICE_PROFILE_UPDATED', revision: snapshot.revision });
    }
  }

  private recordRevision(key: string, revision: number): boolean {
    return (
      this.ctx.storage.sql
        .exec(
          `
      INSERT INTO office_event_revision VALUES (?, ?) ON CONFLICT(event_key) DO UPDATE SET revision = excluded.revision
      WHERE excluded.revision > office_event_revision.revision RETURNING revision
    `,
          key,
          revision,
        )
        .toArray().length > 0
    );
  }

  async onMessage(connection: Connection, raw: string | ArrayBuffer): Promise<void> {
    const socket = connection as unknown as Socket;
    const state = socket.state;
    if (!state) return;
    const now = Date.now();
    if (state.identity.expiresAt <= now) return this.disconnect(socket, 4401, 'Session expired', false);
    const message = parseClientMessage(raw);
    const isMovement = message?.type === 'MOVEMENT';
    const reset = now - state.windowStartedAt >= MESSAGE_RATE_WINDOW_MS;
    const messagesInWindow = (reset ? 0 : state.messagesInWindow) + Number(!isMovement);
    const movementMessagesInWindow = (reset ? 0 : (state.movementMessagesInWindow ?? 0)) + Number(isMovement);
    if (messagesInWindow > MAX_ROOM_MESSAGE_RATE || movementMessagesInWindow > MAX_ROOM_MOVEMENTS_PER_WINDOW) {
      return this.disconnect(socket, 4408, 'Message rate exceeded');
    }
    socket.setState({
      ...state,
      lastSeenAt: now,
      messagesInWindow,
      movementMessagesInWindow,
      windowStartedAt: reset ? now : state.windowStartedAt,
    });
    if (!message) return this.fail(socket, 'INVALID_MESSAGE', 'The room message or protocol version is invalid.');
    try {
      if (message.type === 'JOIN_ROOM') return await this.join(socket, message.profile);
      const player = socket.state?.player;
      if (!player) return this.fail(socket, 'JOIN_REQUIRED', 'Join the room first.');
      await this.handleMessage(socket, player, message, now);
    } catch (error) {
      console.error('Room command failed', message.type, error);
      this.fail(socket, 'ROOM_UNAVAILABLE', 'The room could not process the request.');
    }
  }

  onClose(connection: Connection): void {
    this.disconnect(connection as unknown as Socket);
  }
  onError(connection: Connection): void {
    this.disconnect(connection as unknown as Socket, 1011, 'Connection failed');
  }

  async onAlarm(): Promise<void> {
    const now = Date.now();
    for (const socket of this.connections()) {
      const state = socket.state;
      if (!state) continue;
      if (state.identity.expiresAt <= now) this.disconnect(socket, 4401, 'Session expired', false);
      else if (!state.player && now - state.openedAt >= JOIN_TIMEOUT_MS)
        this.disconnect(socket, 4408, 'Join timed out');
      else if (now - state.lastSeenAt >= ROOM_IDLE_MS) this.disconnect(socket, 4408, 'Connection stale');
    }
    const candidates = [...this.connections()].filter((socket) => socket.state && socket.readyState === WebSocket.OPEN);
    if (candidates.length && now >= this.nextSessionCheckAt) await this.checkSessions(candidates, now);
    this.expireMovement(now);
    const open = [...this.connections()].flatMap((socket) => (socket.state ? [socket.state] : []));
    if (open.length) {
      const nextSfuRefresh = this.refreshSfu();
      const next = Math.min(
        nextSfuRefresh,
        this.nextSessionCheckAt || now + SESSION_RECHECK_MS,
        ...open.map((state) =>
          Math.min(
            state.identity.expiresAt,
            state.lastSeenAt + ROOM_IDLE_MS,
            state.player ? Infinity : state.openedAt + JOIN_TIMEOUT_MS,
            state.player?.isMoving ? state.lastMoveAt + MOVEMENT_IDLE_MS : Infinity,
          ),
        ),
      );
      await this.scheduleSfuSweep(Math.max(now + 1, next));
    }
  }

  private async checkSessions(sockets: Socket[], now: number, publish = true): Promise<void> {
    this.nextSessionCheckAt = now + SESSION_RECHECK_MS;
    try {
      await this.revalidateSessions(sockets, now, publish);
    } catch (error) {
      console.error('Unable to revalidate room sessions', error);
    }
  }

  private async revalidateSessions(sockets: Socket[], now: number, publish: boolean): Promise<void> {
    const hashes = sockets.flatMap((socket) => (socket.state ? [socket.state.identity.tokenHash] : []));
    if (!hashes.length) return;
    const [sessions, guestAccess] = await Promise.all([
      this.env.DB.prepare(
        `SELECT s.token_hash FROM auth_sessions s LEFT JOIN employee_accounts e ON e.id = s.employee_id
        WHERE s.token_hash IN (${hashes.map(() => '?').join(',')}) AND s.expires_at > ?
        AND (s.employee_id IS NULL OR e.status = 'active')`,
      )
        .bind(...hashes, now)
        .all<{ token_hash: string }>(),
      sockets.some((socket) => socket.state?.identity.user.accountType === 'guest')
        ? loadWorld(this.env.DB, this.env.OFFICE_BUSINESS_TIME_ZONE, now).then(({ world }) => world.guestAccessEnabled)
        : true,
    ]);
    const valid = new Set(sessions.results.map(({ token_hash }) => token_hash));
    for (const socket of sockets) {
      const identity = socket.state?.identity;
      if (identity && (!valid.has(identity.tokenHash) || (!guestAccess && identity.user.accountType === 'guest'))) {
        this.disconnect(socket, 4401, 'Session revoked', false, publish);
      }
    }
  }

  private async scheduleSweep(at: number): Promise<void> {
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || alarm > at) await this.ctx.storage.setAlarm(at);
  }

  private async scheduleSfuSweep(at: number): Promise<void> {
    try {
      await this.scheduleSweep(at);
    } catch (error) {
      // Without dependable expiry, revoke the pilot and keep WS on its normal path.
      this.sfuSweepUnavailable = true;
      this.refreshSfu();
      throw error;
    }
  }

  private async join(socket: Socket, cosmetics: RoomProfile): Promise<void> {
    const current = socket.state!;
    if (!current.player) {
      const { user, tokenHash } = current.identity;
      const snapshot =
        user.accountType === 'employee'
          ? await loadCommandSnapshot(this.env.DB, user.id, '@snapshot', Date.now(), this.env.OFFICE_BUSINESS_TIME_ZONE)
          : undefined;
      const profile = snapshot?.profile;
      const state = socket.state;
      if (!state || state.player || socket.readyState !== WebSocket.OPEN) return;
      for (const other of this.members(socket)) {
        if (other.state?.player?.id === user.id) this.disconnect(other, 4001, 'Session replaced', true, false);
      }
      const { x, z, rotationY } = OFFICE_MAP_DATA.spawnPoint;
      const previous = this.resume(tokenHash);
      const avatarPresetId = user.avatarPresetId;
      const freeAppearance = {
        clothingColorId: freeShirt(user.clothingColorId, avatarPresetId),
        hasGlasses: user.hasGlasses ?? getAvatarPresetById(avatarPresetId).hasGlasses,
        hasHeadphones: user.hasHeadphones ?? false,
      };
      const equippedAppearance = snapshot
        ? equippedAvatarAppearance(snapshot.profile, (id) => getItemDefinition(id, snapshot.world.catalogRevisions))
        : {};
      const player: NetworkPlayerSnapshot = {
        x,
        y: 0,
        z,
        rotationY,
        ...previous,
        id: user.id,
        nickname: user.displayName,
        workingStatus: cosmetics.workingStatus ?? previous?.workingStatus ?? 'available',
        avatarPresetId,
        ...freeAppearance,
        ...equippedAppearance,
        sittingChairId: null,
        emote: null,
        emoteUntil: 0,
        isMoving: false,
        animation: 'idle',
        heldItem: null,
        zoneId: zoneAt(previous?.x ?? x, previous?.z ?? z),
        claimedDeskId: profile?.claimedDeskId,
        activeBadgeId: profile?.activeBadgeId,
        equippedPet: profile?.equippedPet
          ? { ...profile.equippedPet, behavior: previous?.equippedPet?.behavior ?? 'follow' }
          : null,
      };
      const now = Date.now();
      const next = {
        ...state,
        player,
        freeAppearance,
        equippedAppearance,
        profileRevision: snapshot?.revision,
        joinedAt: now,
        lastMoveAt: now - MIN_TRANSFORM_INTERVAL_MS,
        lastDisplacementAt: previous ? now : undefined,
      };
      socket.setState(next);
      this.writeMember(next);
      this.flush(socket);
      this.startNpcClock();
    }
    const sfu = this.sfuStatus();
    const offer = sfu.cohort.includes(socket) ? this.sfuWireOffer(sfu) : { hz: 0 };
    this.send(socket, {
      type: 'ROOM_SNAPSHOT',
      roomId: PRIMARY_OFFICE_ROOM_ID,
      playerId: socket.state!.identity.user.id,
      epoch: socket.state!.epoch,
      visibilityRadius: this.radius,
      sfuHz: offer.hz,
      sfuMode: offer.sfuMode,
      sfuExpiresAt: offer.sfuExpiresAt,
      sfuLeaseMs: offer.sfuLeaseMs,
    });
    this.write(socket, this.projectVisibility(socket).full());
    if (this.sfu.enabled) {
      const refreshAt = this.refreshSfu(socket, sfu);
      if (Number.isFinite(refreshAt)) this.ctx.waitUntil(this.scheduleSfuSweep(refreshAt).catch(() => {}));
    }
  }

  private async handleMessage(
    socket: Socket,
    player: NetworkPlayerSnapshot,
    message: Exclude<RoomClientMessage, { type: 'JOIN_ROOM' }>,
    now: number,
  ): Promise<void> {
    const state = socket.state!;
    const user = state.identity.user;
    switch (message.type) {
      case 'SET_NPC_ENABLED': {
        const change = this.worldQueue.then(async () => {
          const auth = await readSessionByHash(state.identity.tokenHash, this.env.DB);
          if (!auth || !socket.state?.player) return { ok: false, error: 'FORBIDDEN' };
          try {
            requireAdmin(auth.user);
          } catch (error) {
            if (error instanceof ApiError) return { ok: false, error: error.code };
            throw error;
          }
          this.npcs.setEnabled(message.enabled);
          if (message.enabled) this.startNpcClock();
          else this.stopNpcClock();
          this.flush();
          return { ok: true };
        });
        this.worldQueue = change.catch(() => {});
        const result = await change.catch((error) => {
          console.error('Unable to change the NPC setting', error);
          return { ok: false, error: 'ROOM_UNAVAILABLE' };
        });
        this.send(socket, { type: 'NPC_SETTING_RESULT', requestId: message.requestId, ...result });
        break;
      }
      case 'MOVEMENT': {
        if (message.sequence <= state.sequence) return;
        if (now - state.lastMoveAt < MIN_TRANSFORM_INTERVAL_MS) {
          this.send(socket, {
            type: 'MOVEMENT_ACK',
            sequence: message.sequence,
            transform: movementAck(player),
            corrected: false,
            retry: true,
          });
          return;
        }
        const door = this.writer.state.entities.get(OFFICE_MEETING_DOOR.id);
        const movement = acceptMovement(
          player,
          message.transform,
          now - state.lastMoveAt,
          door?.active === false,
          this.authority.getDynamicColliders(),
        );
        if (movement.invalid) this.fail(socket, 'INVALID_TRANSFORM', 'The position is outside the office bounds.');
        this.setPlayer(
          socket,
          movement.player,
          {
            lastMoveAt: now,
            sequence: message.sequence,
            lastDisplacementAt: movement.moved ? now : state.lastDisplacementAt,
          },
          true,
        );
        if (movement.player.isMoving) this.scheduleMovementIdle(now, now);
        this.send(socket, {
          type: 'MOVEMENT_ACK',
          sequence: message.sequence,
          transform: movementAck(movement.player),
          corrected: movement.corrected,
        });
        break;
      }
      case 'TRAVEL': {
        const target = message.target;
        const zone =
          'zoneId' in target ? OFFICE_MAP_DATA.zoneAnchors.find((entry) => entry.zoneId === target.zoneId) : undefined;
        const desk =
          'deskId' in target && player.claimedDeskId === target.deskId
            ? OFFICE_MAP_DATA.desks.find((entry) => entry.id === target.deskId)
            : undefined;
        const anchor =
          zone ??
          (desk && {
            x: desk.x + 1.15 * Math.sin(desk.rotationY),
            z: desk.z + 1.15 * Math.cos(desk.rotationY),
            rotationY: desk.rotationY + Math.PI,
            zoneId: desk.zoneId,
          });
        if (!anchor || !hasPermission(user, 'world.move') || now - state.lastTravelAt < ROOM_TRAVEL_COOLDOWN_MS) {
          this.send(socket, { type: 'TRAVEL_RESULT', accepted: false, transform: movementAck(player) });
          return this.fail(socket, 'TRAVEL_UNAVAILABLE', 'This destination is unavailable.');
        }
        const next: NetworkPlayerSnapshot = {
          ...player,
          x: anchor.x,
          y: 0,
          z: anchor.z,
          rotationY: anchor.rotationY,
          vx: 0,
          vy: 0,
          vz: 0,
          animation: 'idle',
          isMoving: false,
          sittingChairId: null,
          zoneId: anchor.zoneId,
          equippedPet: player.equippedPet ? { ...player.equippedPet, position: undefined, yaw: undefined } : null,
        };
        this.setPlayer(socket, next, {
          lastTravelAt: now,
          lastMoveAt: now,
          lastDisplacementAt: undefined,
          lastPetAt: 0,
        });
        this.send(socket, { type: 'TRAVEL_RESULT', accepted: true, transform: movementAck(next) });
        break;
      }
      case 'REQUEST_SIT': {
        const chair = chairs.get(message.chairId);
        const accepted = Boolean(
          chair &&
          hasPermission(user, 'world.sit') &&
          Math.hypot(chair.x - player.x, chair.z - player.z) <= 2.4 &&
          !this.npcs.hasChair(chair.id) &&
          !this.members().some((other) => other !== socket && other.state!.player!.sittingChairId === message.chairId),
        );
        if (accepted && chair)
          this.setPlayer(socket, {
            ...player,
            sittingChairId: chair.id,
            x: chair.x,
            y: 0,
            z: chair.z,
            rotationY: chair.facingYaw,
            zoneId: chair.zoneId,
            isMoving: false,
            vx: 0,
            vy: 0,
            vz: 0,
            animation: 'sit',
          });
        this.send(socket, { type: 'CHAIR_RESULT', chairId: message.chairId, requestId: message.requestId, accepted });
        if (accepted && chair?.workstationDeskId) await this.morningActivity(socket, now);
        break;
      }
      case 'RELEASE_CHAIR': {
        const chair = chairs.get(message.chairId);
        if (chair && player.sittingChairId === chair.id) {
          const doorClosed = this.writer.state.entities.get(OFFICE_MEETING_DOOR.id)?.active === false;
          const stand = computeSafeStandPosition(
            chair,
            officeMapWithDoor(doorClosed, this.authority.getDynamicColliders()),
          );
          this.setPlayer(socket, {
            ...player,
            ...stand,
            y: 0,
            sittingChairId: null,
            animation: 'idle',
            zoneId: zoneAt(stand.x, stand.z),
            vx: 0,
            vy: 0,
            vz: 0,
            isMoving: false,
          });
        }
        break;
      }
      case 'CHAT_MESSAGE':
        await this.chat(socket, player, message.channel, message.text, now);
        break;
      case 'TRIGGER_EMOTE': {
        const priorStartedAt = player.emote ? (player.emoteUntil ?? 0) - EMOTE_DURATIONS[player.emote] : 0;
        if (!hasPermission(user, 'emote.use') || now < priorStartedAt + EMOTE_COOLDOWN_MS) return;
        const until = now + EMOTE_DURATIONS[message.emote];
        this.setPlayer(socket, { ...player, emote: message.emote, emoteUntil: until });
        if (message.emote === 'wave') await this.recordActivity(socket, 'friendly', `wave:${state.epoch}:${now}`);
        break;
      }
      case 'UPDATE_PROFILE': {
        const avatarPresetId = message.profile.avatarPresetId ?? player.avatarPresetId;
        const freeAppearance = {
          clothingColorId: freeShirt(
            message.profile.clothingColorId ?? state.freeAppearance?.clothingColorId ?? player.clothingColorId,
            avatarPresetId,
          ),
          hasGlasses: message.profile.hasGlasses ?? state.freeAppearance?.hasGlasses ?? player.hasGlasses,
          hasHeadphones: message.profile.hasHeadphones ?? state.freeAppearance?.hasHeadphones ?? player.hasHeadphones,
        };
        this.setPlayer(
          socket,
          {
            ...player,
            avatarPresetId,
            workingStatus: message.profile.workingStatus ?? player.workingStatus,
            ...freeAppearance,
            ...state.equippedAppearance,
          },
          { freeAppearance },
        );
        break;
      }
      case 'PET_STATE': {
        const current = player.equippedPet;
        if (!current || !hasPermission(user, 'pet.manage') || now - state.lastPetAt < PET_STATE_INTERVAL_MS) break;
        const { x, z, rotationY } = message.transform;
        if (
          Math.abs(x) > OFFICE_MAP_DATA.halfWidth ||
          Math.abs(z) > OFFICE_MAP_DATA.halfDepth ||
          Math.hypot(player.x - x, player.z - z) > 3.5
        )
          break;
        const map = petMapWithDoor(
          this.writer.state.entities.get(OFFICE_MEETING_DOOR.id)?.active === false,
          this.authority.getDynamicColliders(),
        );
        // Allow for checkpoint coordinate quantization at a collider edge.
        if (isPointBlocked(x, z, PET_RADIUS - 0.015, map)) break;
        const prior = current.position;
        const elapsed = Math.max(0.2, Math.min(0.7, (now - state.lastPetAt) / 1000));
        if (
          prior &&
          Math.hypot(x - prior[0], z - prior[2]) > 4.6 * elapsed + 0.25 &&
          Math.hypot(player.x - prior[0], player.z - prior[2]) < 7
        )
          break;
        this.setPlayer(
          socket,
          {
            ...player,
            equippedPet: { ...current, position: [x, 0, z], yaw: rotationY, behavior: message.behavior },
          },
          { lastPetAt: now },
          true,
        );
        break;
      }
      case 'DESK_LAYOUT_UPDATE': {
        if (!OFFICE_MAP_DATA.desks.some((desk) => desk.id === message.deskId)) {
          return this.fail(socket, 'UNKNOWN_DESK', 'This desk does not exist.');
        }
        const { world, revision } = await loadWorld(this.env.DB, this.env.OFFICE_BUSINESS_TIME_ZONE);
        this.send(socket, {
          type: 'DESK_LAYOUT_UPDATED',
          deskId: message.deskId,
          layout: world.deskLayouts[message.deskId] ?? null,
          revision,
        });
        break;
      }
      case 'OFFICE_PROP': {
        if (state.lastPropAction?.key === message.key) {
          this.send(socket, { type: 'OFFICE_PROP_RESULT', ...state.lastPropAction });
          break;
        }
        const updated = hasPermission(user, 'world.interact.basic') && this.props.apply(player, message.action);
        const result = { key: message.key, ok: Boolean(updated), error: updated ? undefined : 'PROP_UNAVAILABLE' };
        if (updated)
          this.setPlayer(socket, updated, {
            heldSlotOrigin: message.action.type === 'take' ? message.action.slotId : undefined,
            lastPropAction: result,
          });
        else socket.setState({ ...state, lastPropAction: result });
        this.send(socket, { type: 'OFFICE_PROP_RESULT', ...result });
        if (updated && message.action.type === 'coffee') await this.morningActivity(socket, now);
        break;
      }
      case 'WORLD_ACTION': {
        if (now - state.lastWorldActionAt < 100)
          return this.send(socket, {
            type: 'WORLD_RESULT',
            key: message.key,
            ok: false,
            error: 'WORLD_RATE_LIMIT',
          });
        socket.setState({ ...state, lastWorldActionAt: now });
        const task = this.worldQueue.then(async () => {
          const member = socket.state;
          if (!member?.player || member.identity.expiresAt <= Date.now()) return { ok: false, error: 'JOIN_REQUIRED' };
          const result = await this.authority.apply(user, member.player, message.key, message.action);
          if (result.ok) this.flush();
          if (result.deskLayout && result.revision !== undefined) {
            this.publishWorldEvent({
              type: 'DESK_LAYOUT_UPDATED',
              deskId: result.deskLayout.deskId,
              layout: result.deskLayout,
              revision: result.revision,
            });
          }
          if (result.committed && result.fixtureChanged) await this.overtimeActivity(socket, now);
          if (result.ownerIdChanged && result.revision !== undefined) {
            for (const other of this.members()) {
              if (other.state?.player?.id === result.ownerIdChanged) {
                this.send(other, { type: 'OFFICE_PROFILE_UPDATED', revision: result.revision });
              }
            }
          }
          return result;
        });
        this.worldQueue = task.catch(() => {});
        const result = await task.catch(() => ({ ok: false, error: 'WORLD_RETRY' }));
        this.send(socket, {
          type: 'WORLD_RESULT',
          key: message.key,
          ok: result.ok,
          error: result.error,
          inventoryChanged: 'inventoryChanged' in result ? result.inventoryChanged : undefined,
          objectId: 'objectId' in result ? result.objectId : undefined,
          objectRevision: 'objectRevision' in result ? result.objectRevision : undefined,
        });
        break;
      }
      case 'SFU_REQUEST': {
        if (!this.canUseSfu(socket) && !(message.operation.type === 'stop' && state.sfu))
          return this.send(socket, { type: 'SFU_RESULT', requestId: message.requestId, ok: false });
        const window =
          state.sfuWindow && now - state.sfuWindow.startedAt < 30_000
            ? state.sfuWindow
            : { startedAt: now, requests: 0 };
        if (this.sfuBusy.has(socket) || window.requests >= 48)
          return this.send(socket, { type: 'SFU_RESULT', requestId: message.requestId, ok: false });
        socket.setState({ ...state, sfuWindow: { ...window, requests: window.requests + 1 } });
        this.sfuBusy.add(socket);
        try {
          const result = await this.handleSfu(socket, message.operation, now);
          this.send(socket, { type: 'SFU_RESULT', requestId: message.requestId, ok: true, ...result });
        } catch {
          this.send(socket, { type: 'SFU_RESULT', requestId: message.requestId, ok: false });
        } finally {
          this.sfuBusy.delete(socket);
        }
        break;
      }
      case 'PING':
        if (user.accountType === 'employee') {
          const active = await readSessionByHash(state.identity.tokenHash, this.env.DB);
          if (!socket.state) break;
          if (!active) return this.disconnect(socket, 4401, 'Session revoked', false);
        }
        this.send(socket, { type: 'PONG', at: message.at });
        await this.overtimeActivity(socket, now);
        if (this.sfu.enabled) this.refreshSfu();
    }
  }

  private async chat(
    socket: Socket,
    player: NetworkPlayerSnapshot,
    channel: ChatChannel,
    raw: string,
    now: number,
  ): Promise<void> {
    const state = socket.state!;
    const text = sanitizeChatMessage(raw.replace(/[\p{Cc}\p{Cf}]/gu, ' '));
    if (!text) return this.fail(socket, 'INVALID_CHAT', 'Enter a chat message.');
    if (!canAccessChatChannel(state.identity.user, channel) || (channel === 'meeting:A03' && player.zoneId !== 'A03')) {
      return this.fail(socket, 'CHAT_FORBIDDEN', 'This chat channel is unavailable here.');
    }
    if (now - state.lastChatAt < CHAT_INTERVAL_MS)
      return this.fail(socket, 'CHAT_RATE_LIMIT', 'Please wait before sending another message.');
    socket.setState({ ...state, lastChatAt: now });
    const message = {
      text,
      id: crypto.randomUUID(),
      senderId: player.id,
      senderName: player.nickname,
      timestamp: now,
      channel,
      senderX: player.x,
      senderZ: player.z,
      senderZoneId: player.zoneId ?? undefined,
    };
    this.send(socket, { type: 'CHAT_MESSAGE', message });
    for (const other of this.members(socket)) {
      const peer = other.state!.player!;
      if (
        canAccessChatChannel(other.state!.identity.user, channel) &&
        shouldDeliverChatMessage(message, {
          playerId: peer.id,
          x: peer.x,
          z: peer.z,
          zoneId: peer.zoneId ?? null,
          activeChannel: getChannelForZone(peer.zoneId),
        })
      )
        this.send(other, { type: 'CHAT_MESSAGE', message });
    }
    await this.recordActivity(socket, 'friendly', `chat:${message.id}`);
  }

  private setMetadata(socket: Socket, metadata: OfficeMetadata, revision: number): void {
    const state = socket.state;
    const player = state?.player;
    if (!player || revision <= (state.profileRevision ?? -1)) return;
    this.setPlayer(
      socket,
      {
        ...player,
        ...state.freeAppearance,
        ...metadata.equippedAppearance,
        claimedDeskId: metadata.claimedDeskId,
        activeBadgeId: metadata.activeBadgeId,
        equippedPet: metadata.equippedPet
          ? {
              ...(player.equippedPet?.petId === metadata.equippedPet.petId ? player.equippedPet : undefined),
              ...metadata.equippedPet,
              behavior: player.equippedPet?.behavior ?? 'follow',
            }
          : null,
      },
      { equippedAppearance: metadata.equippedAppearance, profileRevision: revision },
    );
  }

  private setPlayer(
    socket: Socket,
    player: NetworkPlayerSnapshot,
    fields: Partial<RoomConnection> = {},
    batch = false,
  ): void {
    if (!socket.state?.player) return;
    const state = { ...socket.state, ...fields, player };
    socket.setState(state);
    this.writeMember(state);
    if (batch) this.schedulePatch();
    else this.flush();
  }

  private writeMember(state: Pick<RoomConnection, 'player' | 'epoch' | 'sequence'>): void {
    const player = state.player!;
    writePlayer(
      this.writer.state,
      player.sittingChairId && player.y !== 0 ? { ...player, y: 0 } : player,
      state.epoch,
      state.sequence,
    );
    const pet = player.equippedPet;
    const id = `pet:${player.id}`;
    if (pet) {
      const map = petMapWithDoor(this.writer.state.entities.get(OFFICE_MEETING_DOOR.id)?.active === false);
      const position =
        pet.position ??
        (() => {
          const initial = findSafePetSpot(player.x, player.z, player.rotationY, PET_FOLLOW_TARGET_DIST, map);
          return initial && [initial.x, 0, initial.z];
        })();
      if (!position) {
        this.writer.state.entities.delete(id);
        return;
      }
      const [x, , z] = position;
      const previous = this.writer.state.entities.get(id)?.transform;
      const distance = previous ? Math.hypot(x - previous.x, z - previous.z) : 0;
      writeEntity(this.writer.state, {
        id,
        kind: 'pet',
        ownerId: player.id,
        itemId: pet.petId,
        behavior: pet.behavior,
        x,
        y: 0,
        z,
        rotationY: pet.yaw ?? player.rotationY,
        vx: previous && distance > 0.01 ? (x - previous.x) * 4 : 0,
        vz: previous && distance > 0.01 ? (z - previous.z) * 4 : 0,
        animation: distance > 0.01 ? 'walk' : 'idle',
      });
    } else this.writer.state.entities.delete(id);
  }

  private connections(): Iterable<Socket> {
    return this.getConnections<RoomConnection>() as unknown as Iterable<Socket>;
  }

  private members(except?: Socket): Socket[] {
    const now = Date.now();
    return [...this.connections()].filter(
      (socket) =>
        socket !== except &&
        socket.readyState === WebSocket.OPEN &&
        socket.state?.player &&
        socket.state.identity.expiresAt > now,
    );
  }

  private resume(tokenHash: string): NetworkPlayerSnapshot | undefined {
    this.createResumeTable();
    this.ctx.storage.sql.exec('DELETE FROM interrupted_players WHERE expires_at <= ?', Date.now());
    const row = this.ctx.storage.sql
      .exec<{ payload: string }>('DELETE FROM interrupted_players WHERE token_hash = ? RETURNING payload', tokenHash)
      .toArray()[0];
    return row ? JSON.parse(row.payload) : undefined;
  }

  private createResumeTable(): void {
    this.ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS interrupted_players (
      token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, payload TEXT NOT NULL
    )`);
  }

  private disconnect(socket: Socket, code?: number, reason?: string, resume = true, publish = true): void {
    const state = socket.state;
    socket.setState(null);
    if (code && socket.readyState < WebSocket.CLOSING) socket.close(code, reason);
    if (!state?.player) return;
    this.visibility.delete(state.epoch);
    this.props.release(state.player, state.heldSlotOrigin);
    if (this.writer.state.players.get(state.player.id)?.epoch === state.epoch) {
      this.writer.state.players.delete(state.player.id);
      this.writer.state.entities.delete(`pet:${state.player.id}`);
    }
    if (resume) {
      this.createResumeTable();
      const now = Date.now();
      this.ctx.storage.sql.exec('DELETE FROM interrupted_players WHERE expires_at <= ?', now);
      const chair = state.player.sittingChairId && chairs.get(state.player.sittingChairId);
      const player = chair
        ? { ...state.player, ...computeSafeStandPosition(chair, OFFICE_MAP_DATA), y: 0 }
        : state.player;
      this.ctx.storage.sql.exec(
        'INSERT OR REPLACE INTO interrupted_players VALUES (?, ?, ?)',
        state.identity.tokenHash,
        now + ROOM_RESUME_MS,
        JSON.stringify(player),
      );
    }
    if (!this.members().length && this.npcTimer !== undefined) {
      this.stopNpcClock();
      this.npcs.save();
    }
    if (publish) this.flush();
    if (state.sfu) this.closeSfu(state.sfu);
    if (publish && this.sfu.enabled) this.refreshSfu();
  }

  private stoppedPlayer(player: NetworkPlayerSnapshot): NetworkPlayerSnapshot {
    return { ...player, vx: 0, vz: 0, isMoving: false, animation: 'idle' };
  }

  private scheduleMovementIdle(now: number, lastMoveAt: number): void {
    if (this.movementIdleTimer !== undefined) return;
    const deadline = lastMoveAt + MOVEMENT_IDLE_MS;
    void this.scheduleSweep(deadline).catch((error) => console.error('Unable to schedule movement alarm', error));
    this.movementIdleTimer = setTimeout(
      () => {
        this.movementIdleTimer = undefined;
        const current = Date.now();
        const earliest = this.expireMovement(current);
        if (earliest !== Infinity) this.scheduleMovementIdle(current, earliest);
      },
      Math.max(1, deadline - now),
    );
  }

  private expireMovement(now: number): number {
    let earliest = Infinity;
    for (const socket of this.members()) {
      const { player, lastMoveAt } = socket.state!;
      if (!player?.isMoving) continue;
      if (now - lastMoveAt >= MOVEMENT_IDLE_MS) this.setPlayer(socket, this.stoppedPlayer(player), {}, true);
      else earliest = Math.min(earliest, lastMoveAt);
    }
    return earliest;
  }

  private startNpcClock(): void {
    if (this.npcTimer !== undefined || !this.writer.state.npcEnabled || !this.members().length) return;
    this.npcs.resetClock();
    const tick = () => {
      this.npcTimer = undefined;
      if (!this.writer.state.npcEnabled || !this.members().length) return;
      try {
        this.npcs.step(Date.now());
        this.flush();
      } catch (error) {
        console.error('NPC simulation tick failed', error);
      } finally {
        this.npcTimer = setTimeout(tick, NPC_TICK_INTERVAL_MS);
      }
    };
    this.npcTimer = setTimeout(tick, NPC_TICK_INTERVAL_MS);
  }

  private stopNpcClock(): void {
    clearTimeout(this.npcTimer);
    this.npcTimer = undefined;
  }

  private schedulePatch(): void {
    if (this.patchTimer !== undefined) return;
    const delay = this.lastPatchAt + WORLD_PATCH_INTERVAL_MS - Date.now();
    if (delay <= 0) this.flush();
    else this.patchTimer = setTimeout(() => this.flush(), delay);
  }

  private flush(except?: Socket): void {
    clearTimeout(this.patchTimer);
    this.patchTimer = undefined;
    if (!this.writer.changed()) return;
    this.lastPatchAt = Date.now();
    this.writer.state.time = this.lastPatchAt;
    const frame = roomVisibilityFrame(this.writer.state);
    for (const socket of this.members(except)) {
      const patch = this.projectVisibility(socket, frame).patch();
      if (patch) this.write(socket, patch);
    }
    this.writer.discard();
  }

  private projectVisibility(socket: Socket, frame?: ReturnType<typeof roomVisibilityFrame>): RoomVisibility {
    const { epoch, player } = socket.state!;
    let view = this.visibility.get(epoch);
    if (!view) this.visibility.set(epoch, (view = new RoomVisibility()));
    view.project(this.writer.state, player!.id, this.radius, frame);
    return view;
  }

  private emit(event: RoomEvent): void {
    const text = messageText(event);
    for (const socket of this.members()) this.write(socket, text);
  }

  private send(socket: Socket, event: RoomEvent): void {
    this.write(socket, messageText(event));
  }
  private write(socket: Socket, data: string | Uint8Array<ArrayBuffer>): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(data);
    } catch {
      socket.close(1011, 'Connection failed');
    }
  }

  private fail(socket: Socket, code: string, message: string): void {
    this.send(socket, { type: 'ERROR', code, message });
  }

  private sfuStatus(now = Date.now()) {
    const pilot = hasSfuPilotConfig(this.env);
    const members = this.members();
    const policy = this.sfu.enabled && !this.sfuSweepUnavailable ? sfuPilotPolicy(this.env, now) : null;
    const cohort = pilot
      ? sfuPilotCohort(
          policy,
          members.filter(
            (member) =>
              member.state!.identity.user.accountType === 'guest' && now - member.state!.lastSeenAt < ROOM_IDLE_MS,
          ),
          (member) => member.state!.identity.user.id,
          (member) => member.state!.sfuOrigin,
        )
      : this.sfu.enabled
        ? members
        : [];
    let hz = 0;
    try {
      if (pilot && policy && cohort.length) hz = this.pilotQuota.rate(cohort.length, policy.capHz, now);
      else if (!pilot && cohort.length >= 2) hz = this.quota.rate(cohort.length, now);
    } catch {
      // A budget/storage failure must not break authenticated WS joins.
    }
    // Re-check a positive reservation before its UTC minute ends, and never
    // rely on a client command or the ordinary session sweep to end a pilot.
    const refreshAt =
      policy && cohort.length ? Math.min(policy.expiresAt, (Math.floor(now / 60_000) + 1) * 60_000) : Infinity;
    return { members, cohort, hz, refreshAt, pilot };
  }

  private sfuWireOffer({
    hz,
    refreshAt,
    pilot,
  }: ReturnType<OfficeRoomDurableObject['sfuStatus']>): Pick<
    Extract<RoomEvent, { type: 'SFU_PEERS' }>,
    'hz' | 'sfuMode' | 'sfuExpiresAt' | 'sfuLeaseMs'
  > {
    if (!pilot) return hz > 0 ? { hz, sfuMode: 'legacy' as const } : { hz: 0 };
    const lease = sfuPilotLeaseFields(hz, refreshAt);
    return { hz: lease.sfuExpiresAt ? hz : 0, ...lease };
  }

  private canUseSfu(socket: Socket): boolean {
    const { hz, cohort } = this.sfuStatus();
    return hz > 0 && cohort.includes(socket);
  }

  private refreshSfu(joining?: Socket, status = this.sfuStatus()): number {
    const { cohort, members, refreshAt } = status;
    const offer = this.sfuWireOffer(status);
    const peers = cohort.flatMap((socket) =>
      socket.state!.sfu?.publisher === undefined ? [] : [{ id: socket.state!.player!.id, epoch: socket.state!.epoch }],
    );
    const event = { type: 'SFU_PEERS' as const, peers, ...offer };
    const fingerprint = JSON.stringify([offer.hz, offer.sfuMode, offer.sfuExpiresAt, peers]);
    for (const socket of members) {
      const state = socket.state!;
      const delivery = sfuPilotDelivery(socket, cohort, offer.hz, Boolean(state.sfuAdvertised || state.sfu));
      if (delivery !== 'private') {
        if (state.sfu) this.stopSfu(socket);
        if (delivery === 'revoke') {
          socket.setState({ ...socket.state!, sfuAdvertised: undefined });
          this.send(socket, { type: 'SFU_PEERS', hz: 0, peers: [] });
        }
        this.sfuFingerprints.delete(socket);
        continue;
      }
      if (!state.sfuAdvertised) socket.setState({ ...state, sfuAdvertised: true });
      if (joining === socket || this.sfuFingerprints.get(socket) !== fingerprint) {
        this.sfuFingerprints.set(socket, fingerprint);
        this.send(socket, event);
      }
    }
    return refreshAt;
  }

  private closeSfu(sfu: SfuSession): void {
    const ids = Object.values(sfu.subscriptions).map((subscription) => subscription.channel);
    if (sfu.publisher !== undefined) ids.push(sfu.publisher);
    if (sfu.control !== undefined) ids.push(sfu.control);
    this.ctx.waitUntil(this.sfu.close(sfu, ids));
  }

  private stopSfu(socket: Socket): void {
    const state = socket.state;
    if (!state?.sfu) return;
    this.closeSfu(state.sfu);
    socket.setState({ ...state, sfu: undefined });
  }

  private async handleSfu(
    socket: Socket,
    operation: SfuOperation,
    now: number,
  ): Promise<{ offer?: string; channelId?: number }> {
    const state = socket.state!;
    const session = state.sfu;
    if (operation.type === 'stop') {
      this.stopSfu(socket);
      this.refreshSfu();
      return {};
    }
    if (!this.canUseSfu(socket)) throw new Error('SFU unavailable');
    if (operation.type === 'start') {
      if (now - state.lastSfuAt < 5_000) throw new Error('SFU retry limit');
      this.stopSfu(socket);
      this.refreshSfu();
      socket.setState({ ...socket.state!, lastSfuAt: now });
      const { session: next, offer } = await this.sfu.start();
      if (socket.state?.epoch !== state.epoch || !this.canUseSfu(socket)) {
        this.closeSfu(next);
        throw new Error('Membership changed');
      }
      socket.setState({ ...socket.state, sfu: next });
      return { offer };
    }
    if (!session) throw new Error('SFU session missing');
    const save = (next: SfuSession) => {
      if (socket.state?.epoch !== state.epoch || socket.state.sfu?.id !== session.id || !this.canUseSfu(socket)) {
        this.closeSfu(next);
        throw new Error('Membership changed');
      }
      socket.setState({ ...socket.state, sfu: next });
    };
    if (operation.type === 'answer' && session.stage === 'offer') {
      await this.sfu.answer(session, operation.sdp);
      save({ ...session, stage: 'connected' });
      return {};
    }
    if (session.stage !== 'connected') throw new Error('SFU session still negotiating');
    if (operation.type === 'publish') {
      const channelId = session.publisher ?? (await this.sfu.allocate(session));
      save({ ...session, publisher: channelId });
      this.refreshSfu();
      return { channelId };
    }
    if (operation.type === 'subscribe' || operation.type === 'unsubscribe') {
      const previous = session.subscriptions[operation.peerId];
      const subscriptions = { ...session.subscriptions };
      const findPublisher = () =>
        this.sfuStatus().cohort.find((other) => other !== socket && other.state!.player!.id === operation.peerId)
          ?.state;
      const peer = findPublisher();
      if (operation.type === 'subscribe' && peer?.sfu?.publisher !== undefined && previous?.epoch === peer.epoch) {
        return { channelId: previous.channel };
      }
      if (previous) {
        await this.sfu.close(session, [previous.channel]);
        delete subscriptions[operation.peerId];
        save({ ...session, subscriptions });
      }
      if (operation.type === 'unsubscribe') return {};
      if (peer?.sfu?.publisher === undefined) throw new Error('Publisher unavailable');
      const channelId = await this.sfu.allocate(session, peer.sfu);
      const currentPublisher = findPublisher();
      if (currentPublisher?.epoch !== peer.epoch || currentPublisher?.sfu?.id !== peer.sfu.id) {
        this.ctx.waitUntil(this.sfu.close(session, [channelId]));
        throw new Error('Publisher unavailable');
      }
      subscriptions[operation.peerId] = { epoch: peer.epoch, channel: channelId };
      save({ ...session, subscriptions });
      return { channelId };
    }
    throw new Error('Invalid SFU operation');
  }
}
