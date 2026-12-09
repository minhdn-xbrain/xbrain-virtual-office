import { isItemInstanceState } from '../../kernel/types/itemBehavior';
import { createWorldReader, readWorldObject, type PlayerState } from '../../../shared/multiplayer/schema/WorldState';
import { DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../../shared/world/zone';
import type {
  OfficePropSlot,
  RoomTransform,
  VisualPacket,
  WorldBlock,
  WorldEntity,
  WorldProjectionSnapshot,
} from '../../../shared/multiplayer/types/world';
import type { NetworkPlayerSnapshot } from '../../kernel/types/world';
import { KootaWorld } from '../ecs/KootaWorld';
import type { HybridPilotDiagnostics } from '../diagnostics/HybridPilotDiagnostics';
import {
  SnapshotInterpolationAdapter,
  type InterpolationObservation,
} from '../interpolation/SnapshotInterpolationAdapter';

type RemoteClock = {
  epoch: string;
  checkpoint: number;
  visual: number;
  streamSequence: number;
  receivedAt: number;
  sentAt: number;
  motion?: RoomTransform;
  visualBlockedUntil?: number;
  renderedVisualSamples?: number;
  pilotGeneration?: number;
  checkpointAt?: number;
};

// These clocks and positions belong exclusively to the displayed avatar, never to authority consumers.
type AvatarDraw = {
  id: string;
  clock: RemoteClock;
  source: 'sfu' | 'websocket';
  now: number;
  x: number;
  z: number;
  handoff?: { at: number; x: number; z: number };
  resumeSfuAfter?: number;
};

const VISUAL_BUFFER_MS = 75;
const VISUAL_MAX_AGE_MS = 280;
const CONTINUITY_MAX_FRAME_GAP_MS = 300;
const HANDOFF_MAX_OFFSET_M = 2;
const HANDOFF_BLEND_MS = 300;
const FALLBACK_BUFFER_GROWTH = 0.25;
const RETURN_FRESH_VISUAL_SAMPLES = 3;

function readPlayer(id: string, player: PlayerState): NetworkPlayerSnapshot {
  const pet = player.equippedPet;
  return {
    id,
    ...readPose(player.transform),
    nickname: player.nickname,
    avatarPresetId: player.avatarPresetId,
    clothingColorId: player.clothingColorId,
    sittingChairId: player.sittingChairId || null,
    heldItem: (player.heldItem || null) as NetworkPlayerSnapshot['heldItem'],
    workingStatus: player.workingStatus as NetworkPlayerSnapshot['workingStatus'],
    zoneId: (player.zoneId || null) as NetworkPlayerSnapshot['zoneId'],
    emote: (player.emote || null) as NetworkPlayerSnapshot['emote'],
    emoteUntil: player.emoteUntil,
    isNpc: player.isNpc,
    isMoving: player.isMoving,
    hasGlasses: player.hasGlasses,
    hasHeadphones: player.hasHeadphones,
    claimedDeskId: player.claimedDeskId || null,
    activeBadgeId: player.activeBadgeId || null,
    walkPhase: player.walkPhase || undefined,
    actionLabelVi: player.actionLabelVi || undefined,
    equippedPet: pet.petId
      ? {
          petId: pet.petId,
          accessoryId: pet.accessoryId || null,
          nickname: pet.nickname,
          behavior:
            pet.behavior === 'rest' || pet.behavior === 'play' || pet.behavior === 'happy' ? pet.behavior : 'follow',
        }
      : null,
    speechBubble: player.speechId
      ? { id: player.speechId, text: player.speechText, expiresAt: player.speechUntil }
      : null,
  };
}

function readPose(value: Omit<RoomTransform, 'animation'> & { animation: string }): RoomTransform {
  const { x, y, z, rotationY, vx, vy, vz, headYaw, headPitch, lookYaw, lookPitch, animation } = value;
  return {
    x,
    y,
    z,
    rotationY,
    vx,
    vy,
    vz,
    headYaw,
    headPitch,
    lookYaw,
    lookPitch,
    animation: animation as RoomTransform['animation'],
  };
}

export class EntityReplicationAdapter {
  private read = createWorldReader();
  private readonly world = new KootaWorld();
  private readonly authority: SnapshotInterpolationAdapter;
  private readonly visual: SnapshotInterpolationAdapter;
  private readonly clocks = new Map<string, RemoteClock>();
  private readonly entities = new Set<string>();
  private avatarHandoffs?: {
    previous: Map<string, AvatarDraw>;
    awaitingDraw: WeakMap<NetworkPlayerSnapshot, AvatarDraw>;
  };
  private readonly authorityBufferMs: number;
  private readonly petMotion: SnapshotInterpolationAdapter;
  private readonly petSamples = new Map<string, { x: number; z: number; itemId: string }>();
  private slotRevision = -1;
  private pilotGeneration = 0;
  private snapshot: WorldProjectionSnapshot = {
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    revision: -1,
    chunks: {},
    entities: [],
    objects: [],
    slots: {},
  };

  constructor(
    interpolationMs: number,
    private readonly visualFallback: () => void = () => {},
    private readonly pilot?: HybridPilotDiagnostics,
  ) {
    this.authorityBufferMs = pilot?.config.bufferMs ?? interpolationMs;
    this.authority = new SnapshotInterpolationAdapter(this.authorityBufferMs);
    this.visual = new SnapshotInterpolationAdapter(pilot?.config.bufferMs ?? VISUAL_BUFFER_MS);
    this.petMotion = new SnapshotInterpolationAdapter(interpolationMs);
  }

  apply(
    bytes: Uint8Array,
    now = Date.now(),
    pilotSelf?: string,
  ): { full: boolean; world?: WorldProjectionSnapshot; npcEnabled?: boolean } {
    const receivedMs = this.pilot?.arrive();
    const { state, full, ignored } = this.read(bytes);
    if (ignored) return { full };
    if (full) {
      this.avatarHandoffs?.previous.clear();
      this.world.clear();
      this.authority.clear();
      this.visual.clear();
      this.petMotion.clear();
      this.petSamples.clear();
      this.clocks.clear();
      this.entities.clear();
    }
    for (const [id, entry] of state.players) {
      const player = readPlayer(id, entry);
      const previous = this.world.player(id);
      const clock = this.clocks.get(id);
      const newSession = !clock || clock.epoch !== entry.epoch;
      const checkpointChanged = newSession || entry.sequence !== clock.checkpoint;
      const transition = Boolean(
        previous &&
        (previous.sittingChairId !== player.sittingChairId ||
          (this.avatarHandoffs && previous.zoneId !== player.zoneId) ||
          Math.hypot(previous.x - player.x, previous.z - player.z) > 2),
      );
      if (newSession || transition) {
        this.avatarHandoffs?.previous.delete(id);
        this.authority.remove(id);
        this.visual.remove(id);
        this.clocks.set(id, {
          epoch: entry.epoch,
          checkpoint: entry.sequence,
          visual: 0,
          receivedAt: 0,
          streamSequence: newSession ? 0 : clock.streamSequence,
          sentAt: newSession ? 0 : clock.sentAt,
          visualBlockedUntil: transition ? now + 300 : undefined,
          ...(this.pilot ? { pilotGeneration: ++this.pilotGeneration, checkpointAt: receivedMs } : {}),
        });
      } else {
        if (
          entry.sequence > clock.checkpoint &&
          clock.visual > clock.checkpoint &&
          now - clock.receivedAt > VISUAL_MAX_AGE_MS
        )
          this.visualFallback();
        clock.checkpoint = entry.sequence;
        if (this.pilot && checkpointChanged) clock.checkpointAt = receivedMs;
      }
      if (
        newSession ||
        transition ||
        !previous ||
        previous.x !== player.x ||
        previous.y !== player.y ||
        previous.z !== player.z ||
        previous.rotationY !== player.rotationY ||
        previous.headYaw !== player.headYaw ||
        previous.headPitch !== player.headPitch ||
        previous.lookYaw !== player.lookYaw ||
        previous.lookPitch !== player.lookPitch
      )
        this.authority.push(
          id,
          player,
          now,
          receivedMs === undefined ? undefined : { seq: entry.sequence, arrivedAt: receivedMs },
        );
      if (this.pilot && checkpointChanged && !player.isNpc && id !== pilotSelf)
        this.pilot.checkpoint(id, entry.sequence);
      this.world.setPlayer(player);
    }
    for (const id of this.clocks.keys()) {
      if (state.players.has(id)) continue;
      this.clocks.delete(id);
      this.avatarHandoffs?.previous.delete(id);
      this.authority.remove(id);
      this.visual.remove(id);
      this.world.remove(id);
    }

    const worldChanged = full || state.revision !== this.snapshot.revision;
    for (const [id, entry] of state.entities) {
      const kind = entry.kind as WorldEntity['kind'];
      if (kind === 'pet') {
        const pose = readPose(entry.transform);
        const last = this.petSamples.get(id);
        if (last && (entry.itemId !== last.itemId || Math.hypot(pose.x - last.x, pose.z - last.z) > 1.8)) {
          this.petMotion.remove(id);
        }
        this.petMotion.push(id, pose, now);
        this.petSamples.set(id, { x: pose.x, z: pose.z, itemId: entry.itemId });
      }
      if (worldChanged || kind === 'pet' || kind === 'moving')
        this.world.setEntity({
          id,
          kind,
          ...readPose(entry.transform),
          ownerId: entry.ownerId || undefined,
          itemId: entry.itemId || undefined,
          quantity: entry.quantity || undefined,
          itemDefinitionVersion: entry.itemDefinitionVersion || undefined,
          instance: decodeItemInstance(entry.itemInstance),
          itemEnhancement: entry.kind === 'item' ? Math.min(10, entry.itemEnhancement) : undefined,
          durability: entry.durability < 0 ? undefined : entry.durability,
          active: entry.active,
          behavior: entry.behavior || undefined,
        });
      this.entities.add(id);
    }
    for (const id of this.entities) {
      if (state.entities.has(id)) continue;
      this.entities.delete(id);
      this.petMotion.remove(id);
      this.petSamples.delete(id);
      this.world.remove(id);
    }
    const slotsChanged = full || state.slotRevision !== this.slotRevision;
    this.slotRevision = state.slotRevision;
    if (worldChanged || slotsChanged)
      this.snapshot = {
        zoneInstanceId: state.zoneInstanceId || DEFAULT_OFFICE_ZONE_INSTANCE_ID,
        revision: state.revision,
        chunks: !worldChanged
          ? this.snapshot.chunks
          : Object.fromEntries(
              Array.from(state.chunks, ([id, chunk]) => [
                id,
                {
                  revision: chunk.revision,
                  blocks: Array.from(chunk.blocks.values(), (block) => ({
                    zoneInstanceId: state.zoneInstanceId || DEFAULT_OFFICE_ZONE_INSTANCE_ID,
                    x: block.x,
                    y: block.y,
                    z: block.z,
                    rotation: block.rotation,
                    active: block.active,
                    material: block.material as WorldBlock['material'],
                  })),
                },
              ]),
            ),
        entities: worldChanged ? this.world.entities() : this.snapshot.entities,
        objects: worldChanged ? Array.from(state.objects.values(), readWorldObject) : this.snapshot.objects,
        slots: slotsChanged
          ? Object.fromEntries(
              Array.from(state.slots, ([slotId, slot]) => [
                slotId,
                {
                  slotId,
                  currentItem: (slot.item || null) as OfficePropSlot['currentItem'],
                  occupiedBy: slot.ownerId || null,
                },
              ]),
            )
          : this.snapshot.slots,
      };
    return { full, world: worldChanged || slotsChanged ? this.snapshot : undefined, npcEnabled: state.npcEnabled };
  }

  acceptVisual(id: string, packet: VisualPacket, now: number): number | undefined {
    const clock = this.clocks.get(id);
    const player = this.world.player(id);
    if (
      !clock ||
      !player ||
      player.sittingChairId ||
      player.isNpc ||
      now < (clock.visualBlockedUntil ?? 0) ||
      packet.transform.animation === 'sit' ||
      packet.transform.animation === 'work' ||
      packet.epoch !== clock.epoch ||
      packet.sequence <= Math.max(clock.checkpoint, clock.visual) ||
      packet.at <= clock.sentAt ||
      packet.streamSequence <= clock.streamSequence ||
      now - clock.receivedAt < 12 ||
      Math.abs(packet.transform.y - player.y) > 0.3 ||
      Math.hypot(packet.transform.x - player.x, packet.transform.z - player.z) > 2
    ) {
      this.pilot?.received(id, false, 0, packet.sequence);
      return;
    }
    const missing = clock.streamSequence ? Math.min(120, packet.streamSequence - clock.streamSequence - 1) : 0;
    clock.visual = packet.sequence;
    clock.streamSequence = packet.streamSequence;
    clock.motion = packet.transform;
    clock.sentAt = packet.at;
    clock.receivedAt = now;
    if (this.avatarHandoffs) clock.renderedVisualSamples = (clock.renderedVisualSamples ?? 0) + 1;
    const receivedMs = this.pilot?.arrive();
    this.visual.push(
      id,
      packet.transform,
      now,
      receivedMs === undefined ? undefined : { seq: packet.sequence, arrivedAt: receivedMs },
    );
    this.pilot?.received(id, true, clock.pilotGeneration ?? 0, packet.sequence);
    return missing;
  }

  enableAvatarHandoffs(): void {
    this.avatarHandoffs ??= { previous: new Map(), awaitingDraw: new WeakMap() };
  }

  hasAvatarHandoffs(): boolean {
    return this.avatarHandoffs !== undefined;
  }

  avatarPose(id: string, now: number, allowSfu: boolean): NetworkPlayerSnapshot | undefined {
    if (!this.avatarHandoffs) return;
    const player = this.world.player(id);
    const clock = this.clocks.get(id);
    if (!player || !clock || player.isNpc || player.sittingChairId) return;
    return this.samplePlayer(id, now, { allowSfu, clock });
  }

  confirmAvatarDraw(pose: NetworkPlayerSnapshot): void {
    const handoffs = this.avatarHandoffs;
    const draw = handoffs?.awaitingDraw.get(pose);
    if (!handoffs || !draw) return;
    handoffs.awaitingDraw.delete(pose);
    if (this.clocks.get(draw.id) === draw.clock && draw.now >= (handoffs.previous.get(draw.id)?.now ?? 0))
      handoffs.previous.set(draw.id, draw);
  }

  player(id: string, now?: number): NetworkPlayerSnapshot | undefined {
    return this.samplePlayer(id, now);
  }

  private samplePlayer(
    id: string,
    now?: number,
    avatar?: { allowSfu: boolean; clock: RemoteClock },
  ): NetworkPlayerSnapshot | undefined {
    const player = this.world.player(id);
    if (!player) return;
    const clock = this.clocks.get(id);
    const previousDraw = avatar && this.avatarHandoffs?.previous.get(id);
    const before =
      previousDraw && now !== undefined && now - previousDraw.now <= CONTINUITY_MAX_FRAME_GAP_MS
        ? previousDraw
        : undefined;
    if (before && now !== undefined) now = Math.max(before.now, now);
    const acceptedVisualSamples = avatar?.clock.renderedVisualSamples ?? 0;
    const observation: InterpolationObservation | undefined = this.pilot ? { seq: -1, arrivedAt: 0 } : undefined;
    const visual =
      now !== undefined &&
      clock &&
      (!avatar ||
        (avatar.allowSfu &&
          (before?.resumeSfuAfter === undefined || acceptedVisualSamples >= before.resumeSfuAfter))) &&
      clock.visual > clock.checkpoint &&
      now - clock.receivedAt < VISUAL_MAX_AGE_MS
        ? this.visual.sample(id, now, undefined, observation)
        : undefined;
    const source = visual ? 'sfu' : 'websocket';
    const switched = before !== undefined && source !== before.source;
    let handoff = switched ? undefined : before?.handoff;
    const handoffAge = now !== undefined && handoff ? now - handoff.at : 0;
    const authorityBuffer =
      avatar && source === 'websocket' && (switched || handoff)
        ? Math.min(this.authorityBufferMs, handoffAge * FALLBACK_BUFFER_GROWTH)
        : undefined;
    const pose =
      now === undefined ? undefined : (visual ?? this.authority.sample(id, now, authorityBuffer, observation));
    if (avatar && now !== undefined && before && switched && pose?.x !== undefined && pose.z !== undefined) {
      const dx = before.x - pose.x;
      const dz = before.z - pose.z;
      const bounded = Math.hypot(dx, dz) <= HANDOFF_MAX_OFFSET_M;
      handoff = { at: now, x: bounded ? dx : 0, z: bounded ? dz : 0 };
    }
    const resumeSfuAfter =
      source === 'sfu'
        ? undefined
        : switched
          ? acceptedVisualSamples + RETURN_FRESH_VISUAL_SAMPLES
          : before?.resumeSfuAfter;
    const motion = visual ? clock?.motion : undefined;
    const petId = `pet:${id}`;
    const pet =
      player.equippedPet && now !== undefined
        ? (this.petMotion.sample(petId, now) ?? this.petMotion.sample(petId, now, 0))
        : undefined;
    const result: NetworkPlayerSnapshot = {
      ...player,
      ...motion,
      ...pose,
      isMoving: motion ? motion.animation === 'walk' || motion.animation === 'run' : player.isMoving,
      equippedPet:
        pet && player.equippedPet
          ? {
              ...player.equippedPet,
              position: [pet.x!, pet.y!, pet.z!],
              yaw: pet.rotationY,
            }
          : player.equippedPet,
      emote:
        (player.emoteUntil || !player.isNpc) && (player.emoteUntil ?? 0) <= (now ?? Date.now()) ? null : player.emote,
    };
    if (avatar && now !== undefined && this.avatarHandoffs) {
      if (handoff) {
        const retained = Math.max(0, 1 - handoffAge / HANDOFF_BLEND_MS);
        result.x += handoff.x * retained;
        result.z += handoff.z * retained;
        if (handoffAge >= Math.max(HANDOFF_BLEND_MS, this.authorityBufferMs / FALLBACK_BUFFER_GROWTH))
          handoff = undefined;
      }
      this.avatarHandoffs.awaitingDraw.set(result, {
        id,
        clock: avatar.clock,
        source,
        now,
        x: result.x,
        z: result.z,
        handoff,
        resumeSfuAfter,
      });
    }
    if (this.pilot && now !== undefined && clock && observation)
      this.pilot.selected(result, {
        source,
        seq: observation.seq >= 0 ? observation.seq : clock.checkpoint,
        arrivedAt: observation.seq >= 0 ? observation.arrivedAt : (clock.checkpointAt ?? this.pilot.arrive()),
        generation: clock.pilotGeneration ?? 0,
        stale: clock.visual > clock.checkpoint && now - clock.receivedAt >= VISUAL_MAX_AGE_MS,
      });
    return result;
  }

  players(): NetworkPlayerSnapshot[] {
    return this.world.players();
  }
  worldEntities(): WorldEntity[] {
    return this.world.entities();
  }

  clear(): void {
    this.read = createWorldReader();
    this.avatarHandoffs = undefined;
    this.world.clear();
    this.clocks.clear();
    this.entities.clear();
    this.authority.clear();
    this.visual.clear();
    this.petMotion.clear();
    this.petSamples.clear();
    this.slotRevision = -1;
    this.snapshot = {
      zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
      revision: -1,
      chunks: {},
      entities: [],
      objects: [],
      slots: {},
    };
  }
}

function decodeItemInstance(raw: string) {
  if (!raw || raw.length > 1024) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    return isItemInstanceState(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
