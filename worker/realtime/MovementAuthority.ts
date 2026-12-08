import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import type { RoomTransform } from '../../shared/multiplayer/types/world';
import type { AABB } from '../../src/world/types/worldTypes';
import {
  findZoneAtPosition,
  PLAYER_MOVE_SPEED,
  PLAYER_RADIUS,
  resolveMovementWithCollision,
} from '../../src/world/engine/movement';
import { officeMapWithDoor } from '../../src/world/engine/officeDoors';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';

export function zoneAt(x: number, z: number) {
  return findZoneAtPosition(x, z, OFFICE_MAP_DATA.zones)?.id ?? null;
}

export function acceptMovement(
  player: NetworkPlayerSnapshot,
  requested: RoomTransform,
  elapsedMs: number,
  doorClosed = false,
  dynamicColliders?: readonly AABB[],
) {
  const { x, y, z } = requested;
  if (
    Math.abs(x) > OFFICE_MAP_DATA.halfWidth ||
    Math.abs(z) > OFFICE_MAP_DATA.halfDepth ||
    (!player.sittingChairId && Math.abs(y) > 0.15)
  ) {
    return { player, moved: false, corrected: true, invalid: true };
  }
  if (player.sittingChairId)
    return {
      player: {
        ...player,
        headYaw: requested.headYaw,
        headPitch: requested.headPitch,
        lookYaw: requested.lookYaw,
        lookPitch: requested.lookPitch,
        animation: requested.animation === 'work' ? ('work' as const) : ('sit' as const),
      },
      moved: false,
      corrected: false,
      invalid: false,
    };
  // A queued seated checkpoint can arrive after the reliable stand command.
  if (requested.animation === 'sit' || requested.animation === 'work') {
    return { player, moved: false, corrected: false, invalid: false };
  }

  const elapsed = Math.max(0.001, Math.min(0.35, elapsedMs / 1000));
  const dx = x - player.x;
  const dz = z - player.z;
  const distance = Math.hypot(dx, dz);
  const maxDistance = PLAYER_MOVE_SPEED * elapsed + Math.min(0.18, 0.9 * elapsed);
  const scale = distance > maxDistance ? maxDistance / distance : 1;
  const position =
    distance > 0.001
      ? resolveMovementWithCollision(
          player.x,
          player.z,
          dx * scale,
          dz * scale,
          PLAYER_RADIUS,
          officeMapWithDoor(doorClosed, dynamicColliders),
        )
      : { x: player.x, z: player.z };
  const vx = (position.x - player.x) / elapsed;
  const vz = (position.z - player.z) / elapsed;
  const speed = Math.hypot(vx, vz);
  const moved = speed > 0.05;
  // The final idle checkpoint may still advance the server position.
  const isMoving = moved && requested.animation !== 'idle' && requested.animation !== 'pickup';
  const animation = isMoving
    ? requested.animation === 'run' && speed >= PLAYER_MOVE_SPEED * 0.85
      ? 'run'
      : 'walk'
    : requested.animation === 'pickup'
      ? 'pickup'
      : 'idle';

  const next: NetworkPlayerSnapshot = {
    ...player,
    ...requested,
    ...position,
    y: 0,
    vx: isMoving ? vx : 0,
    vy: 0,
    vz: isMoving ? vz : 0,
    isMoving,
    animation,
    zoneId: zoneAt(position.x, position.z),
  };
  return {
    player: next,
    moved,
    corrected: scale < 1 || Math.hypot(position.x - x, position.z - z) > 0.06,
    invalid: false,
  };
}

export function movementAck(player: NetworkPlayerSnapshot): RoomTransform {
  const { x, y, z, rotationY, vx, vy, vz, headYaw, headPitch, lookYaw, lookPitch, animation } = player;
  return { x, y, z, rotationY, vx, vy, vz, headYaw, headPitch, lookYaw, lookPitch, animation };
}
