import type { ChairData, OfficeMapData } from '../types/game';
import { circleIntersectsAABB, PLAYER_RADIUS } from './movement';

/**
 * Finds the closest unoccupied chair within its interaction radius.
 */
export function findNearestAvailableChair(
  playerX: number,
  playerZ: number,
  chairs: ChairData[],
  occupiedChairIds: ReadonlySet<string>,
  currentChairId: string | null,
): ChairData | null {
  let bestChair: ChairData | null = null;
  let bestDistSq = Infinity;

  for (const chair of chairs) {
    if (chair.id !== currentChairId && occupiedChairIds.has(chair.id)) {
      continue;
    }

    const dx = playerX - chair.x;
    const dz = playerZ - chair.z;
    const distSq = dx * dx + dz * dz;
    const maxR = chair.interactRadius;

    if (distSq <= maxR * maxR && distSq < bestDistSq) {
      bestDistSq = distSq;
      bestChair = chair;
    }
  }

  return bestChair;
}

/**
 * Calculates a collision-free stand-up position next to a chair so the player
 * never clips into a nearby desk or wall when pressing E to stand up.
 */
export function computeSafeStandPosition(
  chair: ChairData,
  map: Pick<OfficeMapData, 'halfWidth' | 'halfDepth' | 'colliders'>,
): { x: number; z: number } {
  const sinYaw = Math.sin(chair.facingYaw);
  const cosYaw = Math.cos(chair.facingYaw);

  // Try preferred standOffset along chair facing axis first, then opposite, then side offsets
  const candidates: Array<{ x: number; z: number }> = [
    {
      x: chair.x + sinYaw * chair.standOffset,
      z: chair.z + cosYaw * chair.standOffset,
    },
    {
      x: chair.x - sinYaw * 0.82,
      z: chair.z - cosYaw * 0.82,
    },
    {
      x: chair.x + cosYaw * 0.85,
      z: chair.z - sinYaw * 0.85,
    },
    {
      x: chair.x - cosYaw * 0.85,
      z: chair.z + sinYaw * 0.85,
    },
    {
      x: chair.x + sinYaw * 0.85,
      z: chair.z + cosYaw * 0.85,
    },
  ];

  const minX = -map.halfWidth + PLAYER_RADIUS + 0.3;
  const maxX = map.halfWidth - PLAYER_RADIUS - 0.3;
  const minZ = -map.halfDepth + PLAYER_RADIUS + 0.3;
  const maxZ = map.halfDepth - PLAYER_RADIUS - 0.3;

  for (const pt of candidates) {
    if (pt.x < minX || pt.x > maxX || pt.z < minZ || pt.z > maxZ) continue;
    const blocked = map.colliders.some((box) =>
      circleIntersectsAABB(pt.x, pt.z, PLAYER_RADIUS, box),
    );
    if (!blocked) {
      return pt;
    }
  }

  return { x: chair.x, z: chair.z };
}

/**
 * Sanitizes and clamps a chat message to 140 characters.
 */
export function sanitizeChatMessage(raw: string, maxLength = 140): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}
