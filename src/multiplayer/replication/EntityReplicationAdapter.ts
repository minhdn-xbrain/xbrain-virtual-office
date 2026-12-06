import { isItemInstanceState } from '../../kernel/types/itemBehavior';
import { createWorldReader, type PlayerState } from '../../../shared/multiplayer/schema/WorldState';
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
import { SnapshotInterpolationAdapter } from '../interpolation/SnapshotInterpolationAdapter';

type RemoteClock = {
  epoch: string;
  checkpoint: number;
  visual: number;
  streamSequence: number;
  receivedAt: number;
  sentAt: number;
  motion?: RoomTransform;
  visualBlockedUntil?: number;
};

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
          behavior: pet.behavior === 'rest' ? 'rest' : 'follow',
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
  private readonly petMotion: SnapshotInterpolationAdapter;
  private readonly petSamples = new Map<string, { x: number; z: number; itemId: string }>();
  private slotRevision = -1;
  private snapshot: WorldProjectionSnapshot = { revision: -1, chunks: {}, entities: [], slots: {} };

  constructor(
    interpolationMs: number,
    private readonly visualFallback: () => void = () => {},
  ) {
    this.authority = new SnapshotInterpolationAdapter(interpolationMs);
    this.visual = new SnapshotInterpolationAdapter(75);
    this.petMotion = new SnapshotInterpolationAdapter(interpolationMs);
  }

  apply(bytes: Uint8Array, now = Date.now()): { full: boolean; world?: WorldProjectionSnapshot; npcEnabled?: boolean } {
    const { state, full, ignored } = this.read(bytes);
    if (ignored) return { full };
    if (full) {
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
      const transition = Boolean(
        previous &&
        (previous.sittingChairId !== player.sittingChairId ||
          Math.hypot(previous.x - player.x, previous.z - player.z) > 2),
      );
      if (newSession || transition) {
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
        });
      } else {
        if (entry.sequence > clock.checkpoint && clock.visual > clock.checkpoint && now - clock.receivedAt > 280)
          this.visualFallback();
        clock.checkpoint = entry.sequence;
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
        this.authority.push(id, player, now);
      this.world.setPlayer(player);
    }
    for (const id of this.clocks.keys()) {
      if (state.players.has(id)) continue;
      this.clocks.delete(id);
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
        revision: state.revision,
        chunks: !worldChanged
          ? this.snapshot.chunks
          : Object.fromEntries(
              Array.from(state.chunks, ([id, chunk]) => [
                id,
                {
                  revision: chunk.revision,
                  blocks: Array.from(chunk.blocks.values(), (block) => ({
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
    )
      return;
    const missing = clock.streamSequence ? Math.min(120, packet.streamSequence - clock.streamSequence - 1) : 0;
    clock.visual = packet.sequence;
    clock.streamSequence = packet.streamSequence;
    clock.motion = packet.transform;
    clock.sentAt = packet.at;
    clock.receivedAt = now;
    this.visual.push(id, packet.transform, now);
    return missing;
  }

  player(id: string, now?: number): NetworkPlayerSnapshot | undefined {
    const player = this.world.player(id);
    if (!player) return;
    const clock = this.clocks.get(id);
    const visual =
      now !== undefined && clock && clock.visual > clock.checkpoint && now - clock.receivedAt < 280
        ? this.visual.sample(id, now)
        : undefined;
    const pose = now === undefined ? undefined : (visual ?? this.authority.sample(id, now));
    const motion = visual ? clock?.motion : undefined;
    const petId = `pet:${id}`;
    const pet =
      player.equippedPet && now !== undefined
        ? (this.petMotion.sample(petId, now) ?? this.petMotion.sample(petId, now, 0))
        : undefined;
    return {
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
  }

  players(): NetworkPlayerSnapshot[] {
    return this.world.players();
  }
  worldEntities(): WorldEntity[] {
    return this.world.entities();
  }

  clear(): void {
    this.read = createWorldReader();
    this.world.clear();
    this.clocks.clear();
    this.entities.clear();
    this.authority.clear();
    this.visual.clear();
    this.petMotion.clear();
    this.petSamples.clear();
    this.slotRevision = -1;
    this.snapshot = { revision: -1, chunks: {}, entities: [], slots: {} };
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
