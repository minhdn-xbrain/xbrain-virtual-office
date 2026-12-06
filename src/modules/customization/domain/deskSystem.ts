import type { CatalogItem } from '../../../kernel/types/inventory';
import type { DeskCandidate } from '../../../kernel/contracts/OfficeTransaction';
import type { DeskLayout, DeskSlotDefinition, DeskSlotId } from '../../../kernel/types/customization';

export const DESK_SURFACE_Y = 0.75;

/**
 * 8 fixed local decoration slots strictly inside every A02 desk surface (1.25m × 0.75m).
 * Local space before rotationY:
 * - X in [-0.52, +0.52] (desk halfWidth = 0.625m → >= 0.105m inset from edges)
 * - Z in [-0.26, +0.26] (desk halfDepth = 0.375m → >= 0.115m inset from edges)
 * - Center zone (x in [-0.20, 0.20], z in [-0.05, 0.22]) is reserved for the existing
 *   monitor/laptop/snap-slot so desk decor stays clear of the laptop/coffee slot.
 */
export const DESK_SLOT_DEFINITIONS: readonly DeskSlotDefinition[] = [
  { id: 'slot_01', labelVi: 'Góc sau trái', localX: -0.48, localY: 0, localZ: -0.24, uiX: 14, uiY: 20 },
  { id: 'slot_02', labelVi: 'Sau giữa trái', localX: -0.22, localY: 0, localZ: -0.26, uiX: 35, uiY: 18 },
  { id: 'slot_03', labelVi: 'Sau giữa phải', localX: 0.22, localY: 0, localZ: -0.26, uiX: 65, uiY: 18 },
  { id: 'slot_04', labelVi: 'Góc sau phải', localX: 0.48, localY: 0, localZ: -0.24, uiX: 86, uiY: 20 },
  { id: 'slot_05', labelVi: 'Cạnh trái giữa', localX: -0.5, localY: 0, localZ: 0.02, uiX: 12, uiY: 54 },
  { id: 'slot_06', labelVi: 'Cạnh phải giữa', localX: 0.5, localY: 0, localZ: 0.02, uiX: 88, uiY: 54 },
  { id: 'slot_07', labelVi: 'Góc trước trái', localX: -0.46, localY: 0, localZ: 0.24, uiX: 16, uiY: 82 },
  { id: 'slot_08', labelVi: 'Góc trước phải', localX: 0.46, localY: 0, localZ: 0.24, uiX: 84, uiY: 82 },
] as const;

export const DESK_SLOT_IDS: readonly DeskSlotId[] = DESK_SLOT_DEFINITIONS.map((s) => s.id);

export function createEmptyDeskSlots(): Record<DeskSlotId, string | null> {
  return {
    slot_01: null,
    slot_02: null,
    slot_03: null,
    slot_04: null,
    slot_05: null,
    slot_06: null,
    slot_07: null,
    slot_08: null,
  };
}

export function isClaimableA02Desk(desk: DeskCandidate): boolean {
  return desk.zoneId === 'A02' && !desk.isExecutive && !desk.isReception;
}

export function getClaimableA02Desks<T extends DeskCandidate>(desks: readonly T[]): T[] {
  return desks.filter(isClaimableA02Desk);
}

export function getDeskDisplayLabelVi(deskId: string): string {
  // desk-p1-n-0 → "Cụm 1 · Bắc #1"
  const match = /^desk-p(\d+)-([ns])-(\d+)$/.exec(deskId);
  if (!match) return deskId;
  const pod = Number(match[1]);
  const side = match[2] === 'n' ? 'Bắc' : 'Nam';
  const seat = Number(match[3]) + 1;
  return `Cụm ${pod} · ${side} #${seat}`;
}

export function getDeskSlotWorldTransform(
  desk: { x: number; z: number; rotationY: number },
  slotId: DeskSlotId,
): { x: number; y: number; z: number; rotationY: number } {
  const slot = DESK_SLOT_DEFINITIONS.find((s) => s.id === slotId) ?? DESK_SLOT_DEFINITIONS[0];
  const cos = Math.cos(desk.rotationY);
  const sin = Math.sin(desk.rotationY);
  const worldX = desk.x + slot.localX * cos + slot.localZ * sin;
  const worldZ = desk.z - slot.localX * sin + slot.localZ * cos;
  return {
    x: worldX,
    y: DESK_SURFACE_Y + slot.localY,
    z: worldZ,
    rotationY: desk.rotationY,
  };
}

export function isItemDeskPlaceable(item: CatalogItem | undefined): boolean {
  if (!item) return false;
  return item.category === 'desk_decor' || Boolean(item.deskPlaceable);
}

export function countPlacedDeskItems(layout: DeskLayout | null | undefined): number {
  if (!layout) return 0;
  let count = 0;
  for (const id of DESK_SLOT_IDS) {
    if (layout.slots[id]) count += 1;
  }
  return count;
}

export function claimDeskInWorld(
  deskLayouts: Record<string, DeskLayout>,
  desks: readonly DeskCandidate[],
  playerId: string,
  playerName: string,
  targetDeskId: string,
  nowMs = Date.now(),
  currentDeskId?: string | null,
): {
  ok: boolean;
  errorVi?: string;
  deskLayouts: Record<string, DeskLayout>;
  claimedDeskId: string | null;
  carriedFromDeskId?: string;
} {
  const desk = desks.find((d) => d.id === targetDeskId);
  if (!desk || !isClaimableA02Desk(desk)) {
    return {
      ok: false,
      errorVi: 'Chỉ có thể nhận quyền sở hữu bàn làm việc tại khu A02.',
      deskLayouts,
      claimedDeskId: null,
    };
  }

  const existingTarget = deskLayouts[targetDeskId];
  if (existingTarget && existingTarget.ownerId !== playerId) {
    return {
      ok: false,
      errorVi: `Bàn này đang thuộc về ${existingTarget.ownerName}. Hãy chọn bàn khác.`,
      deskLayouts,
      claimedDeskId: null,
    };
  }

  // If switching from another claimed desk owned by the same player, release the old one cleanly
  const nextLayouts: Record<string, DeskLayout> = {};
  let carriedFromDeskId: string | undefined;

  for (const [id, layout] of Object.entries(deskLayouts)) {
    if (layout.ownerId === playerId && id !== targetDeskId) {
      if (!existingTarget && (carriedFromDeskId === undefined || carriedFromDeskId !== currentDeskId)) {
        carriedFromDeskId = id;
      }
      continue;
    }
    nextLayouts[id] = layout;
  }

  const carriedLayout = carriedFromDeskId === undefined ? undefined : deskLayouts[carriedFromDeskId];
  const nextLayout: DeskLayout = existingTarget
    ? {
        ...existingTarget,
        ownerName: playerName,
        version: existingTarget.version + 1,
        updatedAt: nowMs,
      }
    : {
        deskId: targetDeskId,
        ownerId: playerId,
        ownerName: playerName,
        version: 1,
        slots: carriedLayout ? { ...carriedLayout.slots } : createEmptyDeskSlots(),
        ...(carriedLayout?.slotEnhancements && { slotEnhancements: { ...carriedLayout.slotEnhancements } }),
        ...(carriedLayout?.slotDefinitionVersions && {
          slotDefinitionVersions: { ...carriedLayout.slotDefinitionVersions },
        }),
        ...(carriedLayout?.slotInstances && { slotInstances: { ...carriedLayout.slotInstances } }),
        updatedAt: nowMs,
      };

  nextLayouts[targetDeskId] = nextLayout;

  return {
    ok: true,
    deskLayouts: nextLayouts,
    claimedDeskId: targetDeskId,
    ...(carriedFromDeskId !== undefined && { carriedFromDeskId }),
  };
}

export function releaseDeskInWorld(
  deskLayouts: Record<string, DeskLayout>,
  playerId: string,
  deskId?: string | null,
): {
  ok: boolean;
  deskLayouts: Record<string, DeskLayout>;
} {
  const nextLayouts: Record<string, DeskLayout> = {};
  let removed = false;
  for (const [id, layout] of Object.entries(deskLayouts)) {
    if (layout.ownerId === playerId && (!deskId || id === deskId)) {
      removed = true;
      continue;
    }
    nextLayouts[id] = layout;
  }
  return { ok: removed, deskLayouts: nextLayouts };
}

export function updateDeskSlotsInWorld(
  deskLayouts: Record<string, DeskLayout>,
  playerId: string,
  deskId: string,
  nextSlots: Record<DeskSlotId, string | null>,
  ownedItemIds: ReadonlySet<string>,
  nowMs: number,
  canPlaceItem: (itemId: string) => boolean,
): {
  ok: boolean;
  errorVi?: string;
  deskLayouts: Record<string, DeskLayout>;
  placedCount: number;
} {
  const existing = deskLayouts[deskId];
  if (!existing || existing.ownerId !== playerId) {
    return {
      ok: false,
      errorVi: 'Bạn chưa sở hữu bàn làm việc này.',
      deskLayouts,
      placedCount: 0,
    };
  }

  const sanitized: Record<DeskSlotId, string | null> = createEmptyDeskSlots();
  let placedCount = 0;

  for (const slotId of DESK_SLOT_IDS) {
    const candidate = nextSlots[slotId];
    if (candidate === null || candidate === undefined) {
      sanitized[slotId] = null;
      continue;
    }
    if (!ownedItemIds.has(candidate)) {
      return {
        ok: false,
        errorVi: 'Có vật phẩm chưa nằm trong kho đồ của bạn.',
        deskLayouts,
        placedCount: 0,
      };
    }
    if (!canPlaceItem(candidate)) {
      return {
        ok: false,
        errorVi: 'Vật phẩm này không thể đặt lên bàn làm việc.',
        deskLayouts,
        placedCount: 0,
      };
    }
    sanitized[slotId] = candidate;
    placedCount += 1;
  }

  const updated: DeskLayout = {
    ...existing,
    version: existing.version + 1,
    slots: sanitized,
    updatedAt: nowMs,
  };

  return {
    ok: true,
    deskLayouts: {
      ...deskLayouts,
      [deskId]: updated,
    },
    placedCount,
  };
}

export function findNearestClaimableDesk<T extends DeskCandidate & { x: number; z: number }>(
  playerX: number,
  playerZ: number,
  desks: readonly T[],
  maxDist = 4.0,
): T | null {
  let best: T | null = null;
  let bestDist = maxDist;
  for (const desk of desks) {
    if (!isClaimableA02Desk(desk)) continue;
    const dist = Math.hypot(desk.x - playerX, desk.z - playerZ);
    if (dist <= bestDist) {
      bestDist = dist;
      best = desk;
    }
  }
  return best;
}
