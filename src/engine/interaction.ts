import type { ArcadeStationAnchor } from '../config/arcadeStations';
import type {
  ActiveModalType,
  ChairData,
  ContextualInteractionTarget,
  DeskLampData,
  HeldItemType,
  LightingMode,
  OfficeMapData,
  PlaceableItemKind,
  SnapSlotData,
  SnapSlotState,
  WorldInteractableAnchor,
} from '../types/game';
import type { HiddenObjectSpawn } from '../types/v2';
import { isDeskLampIlluminated } from './lighting';
import { circleIntersectsAABB, isOutsideCurvedCorner, PLAYER_RADIUS } from './movement';

export const MAX_CHAIR_SLIDE_METERS = 0.08;
export const MAX_CHAIR_ROTATION_RAD = (8 * Math.PI) / 180; // 8 degrees max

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
  map: Pick<OfficeMapData, 'halfWidth' | 'halfDepth' | 'colliders' | 'curvedCorner'>,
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
    {
      x: chair.x - sinYaw * 1.05,
      z: chair.z - cosYaw * 1.05,
    },
  ];

  const minX = -map.halfWidth + PLAYER_RADIUS + 0.28;
  const maxX = map.halfWidth - PLAYER_RADIUS - 0.28;
  const minZ = -map.halfDepth + PLAYER_RADIUS + 0.28;
  const maxZ = map.halfDepth - PLAYER_RADIUS - 0.28;

  for (const pt of candidates) {
    if (pt.x < minX || pt.x > maxX || pt.z < minZ || pt.z > maxZ) continue;
    if (isOutsideCurvedCorner(pt.x, pt.z, PLAYER_RADIUS, map.curvedCorner)) continue;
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

/**
 * Safe keyboard key normalizer (guards against undefined/synthetic events where e.key is missing).
 */
export function normalizeKeySafe(key: unknown): string | null {
  if (typeof key !== 'string' || key.length === 0) return null;
  return key.toLowerCase();
}

/**
 * Determines whether a chair is positioned in front of an active computer/laptop workstation,
 * activating typing animation and monitor glow.
 * Uses actual DeskUnit.interactiveLaptopSlotId metadata (replacing obsolete desk-ws-r3-c1 hardcoding).
 */
export function isWorkstationChair(
  chair: ChairData | undefined,
  snapSlots?: Record<string, SnapSlotState>,
  desks?: readonly { id: string; interactiveLaptopSlotId?: string }[],
): boolean {
  if (!chair || !chair.workstationDeskId) return false;
  if (snapSlots) {
    const linkedDesk = desks?.find((d) => d.id === chair.workstationDeskId);
    if (linkedDesk?.interactiveLaptopSlotId) {
      const slot = snapSlots[linkedDesk.interactiveLaptopSlotId];
      if (slot && slot.currentItem !== 'laptop') {
        return false;
      }
    } else if (chair.workstationDeskId === 'desk-p1-n-0' && snapSlots['slot-a02-p1-laptop']) {
      // Fallback when caller omits desks array for default map workstation
      if (snapSlots['slot-a02-p1-laptop'].currentItem !== 'laptop') {
        return false;
      }
    }
  }
  return true;
}

/**
 * Computes strictly bounded local chair animation displacement (<= 0.08m slide, <= 8 deg rotation).
 * Chairs remain anchored to their original world coordinates and smoothly return when unoccupied.
 */
export function computeChairAnimationOffset(
  isOccupied: boolean,
  timeSec: number,
  seed = 0,
): { localBackSlide: number; localYawOffset: number } {
  if (!isOccupied) {
    return { localBackSlide: 0, localYawOffset: 0 };
  }
  const slide = Math.min(MAX_CHAIR_SLIDE_METERS, 0.068);
  const rawYaw = Math.sin(timeSec * 0.9 + seed) * (5.5 * Math.PI) / 180;
  const clampedYaw = Math.max(
    -MAX_CHAIR_ROTATION_RAD,
    Math.min(MAX_CHAIR_ROTATION_RAD, rawYaw),
  );
  return { localBackSlide: slide, localYawOffset: clampedYaw };
}

/**
 * Pure snap-slot eligibility check: validates compatibility and occupancy.
 */
export function canPlaceItemInSlot(
  slot: SnapSlotData,
  slotState: SnapSlotState | undefined,
  item: PlaceableItemKind,
): boolean {
  if (!slot.acceptedItems.includes(item)) return false;
  if (slotState && slotState.currentItem !== null) return false;
  return true;
}

/**
 * Applies a placement operation cleanly, returning updated slot states and remaining held item.
 */
export function applySnapSlotPlacement(
  slotId: string,
  item: PlaceableItemKind,
  playerId: string,
  slots: readonly SnapSlotData[],
  slotStates: Record<string, SnapSlotState>,
): { success: boolean; nextSlotStates: Record<string, SnapSlotState>; nextHeldItem: HeldItemType } {
  const slot = slots.find((s) => s.slotId === slotId);
  if (!slot) {
    return { success: false, nextSlotStates: slotStates, nextHeldItem: item };
  }
  const current = slotStates[slotId];
  if (!canPlaceItemInSlot(slot, current, item)) {
    return { success: false, nextSlotStates: slotStates, nextHeldItem: item };
  }
  return {
    success: true,
    nextSlotStates: {
      ...slotStates,
      [slotId]: {
        slotId,
        currentItem: item,
        occupiedBy: playerId,
      },
    },
    nextHeldItem: null,
  };
}

/**
 * Applies a pickup operation from a snap slot cleanly.
 */
export function applySnapSlotPickup(
  slotId: string,
  currentHeldItem: HeldItemType,
  slotStates: Record<string, SnapSlotState>,
): { success: boolean; nextSlotStates: Record<string, SnapSlotState>; nextHeldItem: HeldItemType } {
  if (currentHeldItem !== null) {
    return { success: false, nextSlotStates: slotStates, nextHeldItem: currentHeldItem };
  }
  const current = slotStates[slotId];
  if (!current || !current.currentItem) {
    return { success: false, nextSlotStates: slotStates, nextHeldItem: currentHeldItem };
  }
  const picked = current.currentItem;
  return {
    success: true,
    nextSlotStates: {
      ...slotStates,
      [slotId]: {
        slotId,
        currentItem: null,
        occupiedBy: null,
      },
    },
    nextHeldItem: picked,
  };
}

export interface InteractionResolverInput {
  playerX: number;
  playerZ: number;
  sittingChairId: string | null;
  heldItem: HeldItemType;
  activeModal: ActiveModalType;
  chatOpen: boolean;
  inputFocused?: boolean;
  lightingMode: LightingMode;
  occupiedChairIds: ReadonlySet<string>;
  chairs: ChairData[];
  snapSlots: readonly SnapSlotData[];
  snapSlotStates: Record<string, SnapSlotState>;
  deskLamps: readonly DeskLampData[];
  deskLampStates: Record<string, { isOn: boolean; manuallyToggled: boolean }>;
  interactables: readonly WorldInteractableAnchor[];
  /** Optional V2.1 A06 arcade stations */
  arcadeStations?: readonly ArcadeStationAnchor[];
  /** Optional V2.4 uncollected daily hidden objects */
  hiddenObjects?: readonly HiddenObjectSpawn[];
}

/**
 * Centralized 6-level E-key Contextual Interaction Priority Resolver:
 * 1. Modal / chat / editable input lock -> null
 * 2. Sitting state -> StandFromChair
 * 3. Held item placement into nearest compatible unoccupied snap slot
 * 4. Contextual item pickup (laptop on eligible slot or coffee from coffee machine)
 * 5. Nearby functional objects (desk lamp, A01 announcement board, A03 projector, A06 Gomoku)
 * 6. Nearest available unoccupied chair -> SitOnChair
 */
export function resolveContextualInteraction(
  ctx: InteractionResolverInput,
): ContextualInteractionTarget | null {
  // Priority 1: Modal or text input locks all world interactions
  if (ctx.activeModal !== null || ctx.chatOpen || ctx.inputFocused) {
    return null;
  }

  // Priority 2: Sitting state always stands up first
  if (ctx.sittingChairId) {
    const chair = ctx.chairs.find((c) => c.id === ctx.sittingChairId);
    return {
      type: 'StandFromChair',
      targetId: ctx.sittingChairId,
      hintVi: 'Nhấn E để đứng dậy',
      worldX: chair?.x,
      worldZ: chair?.z,
    };
  }

  // Priority 3: Held item placement into nearest compatible unoccupied snap slot
  if (ctx.heldItem !== null) {
    let bestSlot: SnapSlotData | null = null;
    let bestDistSq = Infinity;

    for (const slot of ctx.snapSlots) {
      if (!canPlaceItemInSlot(slot, ctx.snapSlotStates[slot.slotId], ctx.heldItem)) {
        continue;
      }
      const dx = ctx.playerX - slot.position.x;
      const dz = ctx.playerZ - slot.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq <= slot.interactRadius * slot.interactRadius && distSq < bestDistSq) {
        bestDistSq = distSq;
        bestSlot = slot;
      }
    }

    if (bestSlot) {
      return ctx.heldItem === 'laptop'
        ? {
            type: 'PlaceLaptop',
            targetId: bestSlot.slotId,
            hintVi: 'Nhấn E để đặt laptop',
            worldX: bestSlot.position.x,
            worldZ: bestSlot.position.z,
          }
        : {
            type: 'PlaceCoffee',
            targetId: bestSlot.slotId,
            hintVi: 'Nhấn E để đặt ly cà phê',
            worldX: bestSlot.position.x,
            worldZ: bestSlot.position.z,
          };
    }
  }

  // Priority 4: Contextual item pickup when hands are empty
  if (ctx.heldItem === null) {
    let bestPickup: ContextualInteractionTarget | null = null;
    let bestPickupDistSq = Infinity;

    // 4a. Pickupable laptop (or placed coffee cup) from snap slots
    for (const slot of ctx.snapSlots) {
      const st = ctx.snapSlotStates[slot.slotId];
      if (!st || !st.currentItem) continue;
      const dx = ctx.playerX - slot.position.x;
      const dz = ctx.playerZ - slot.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq <= slot.interactRadius * slot.interactRadius && distSq < bestPickupDistSq) {
        bestPickupDistSq = distSq;
        bestPickup =
          st.currentItem === 'laptop'
            ? {
                type: 'PickUpLaptop',
                targetId: slot.slotId,
                hintVi: 'Nhấn E để lấy laptop',
                worldX: slot.position.x,
                worldZ: slot.position.z,
              }
            : {
                type: 'PickUpCoffee',
                targetId: slot.slotId,
                hintVi: 'Nhấn E để lấy ly cà phê',
                worldX: slot.position.x,
                worldZ: slot.position.z,
              };
      }
    }

    // 4b. Coffee machine in A04
    for (const anchor of ctx.interactables) {
      if (anchor.kind !== 'coffee-machine') continue;
      const dx = ctx.playerX - anchor.x;
      const dz = ctx.playerZ - anchor.z;
      const distSq = dx * dx + dz * dz;
      if (distSq <= anchor.interactRadius * anchor.interactRadius && distSq < bestPickupDistSq) {
        bestPickupDistSq = distSq;
        bestPickup = {
          type: 'UseCoffeeMachine',
          targetId: anchor.id,
          hintVi: 'Nhấn E để lấy cà phê',
          worldX: anchor.x,
          worldZ: anchor.z,
        };
      }
    }

    if (bestPickup) {
      return bestPickup;
    }
  }

  // Priority 5: Nearby functional objects (Desk lamps, Announcement board, Meeting projector, Gomoku)
  let bestFunctional: ContextualInteractionTarget | null = null;
  let bestFuncDistSq = Infinity;

  for (const lamp of ctx.deskLamps) {
    const dx = ctx.playerX - lamp.x;
    const dz = ctx.playerZ - lamp.z;
    const distSq = dx * dx + dz * dz;
    if (distSq <= lamp.interactRadius * lamp.interactRadius && distSq < bestFuncDistSq) {
      bestFuncDistSq = distSq;
      const entry = ctx.deskLampStates[lamp.id];
      const illuminated = isDeskLampIlluminated(
        entry ? entry.isOn : lamp.defaultOn,
        ctx.lightingMode,
        entry ? entry.manuallyToggled : false,
      );
      bestFunctional = {
        type: 'ToggleDeskLamp',
        targetId: lamp.id,
        hintVi: illuminated ? 'Nhấn E để tắt đèn bàn' : 'Nhấn E để bật đèn bàn',
        worldX: lamp.x,
        worldZ: lamp.z,
      };
    }
  }

  for (const anchor of ctx.interactables) {
    if (anchor.kind === 'coffee-machine') continue;
    const dx = ctx.playerX - anchor.x;
    const dz = ctx.playerZ - anchor.z;
    const distSq = dx * dx + dz * dz;
    if (distSq <= anchor.interactRadius * anchor.interactRadius && distSq < bestFuncDistSq) {
      bestFuncDistSq = distSq;
      if (anchor.kind === 'announcement-board') {
        bestFunctional = {
          type: 'OpenAnnouncementBoard',
          targetId: anchor.id,
          hintVi: 'Nhấn E để xem thông báo',
          worldX: anchor.x,
          worldZ: anchor.z,
        };
      } else if (anchor.kind === 'meeting-projector') {
        bestFunctional = {
          type: 'OpenMeetingProjector',
          targetId: anchor.id,
          hintVi: 'Nhấn E để mở ghi chú phòng họp',
          worldX: anchor.x,
          worldZ: anchor.z,
        };
      } else if (anchor.kind === 'gomoku-table') {
        bestFunctional = {
          type: 'OpenGomokuGame',
          targetId: anchor.id,
          hintVi: 'Nhấn E để chơi Cờ Caro',
          worldX: anchor.x,
          worldZ: anchor.z,
        };
      }
    }
  }

  // Optional V2.4 uncollected daily hidden objects (radius 1.75m)
  if (ctx.hiddenObjects && ctx.hiddenObjects.length > 0) {
    for (const obj of ctx.hiddenObjects) {
      const dx = ctx.playerX - obj.x;
      const dz = ctx.playerZ - obj.z;
      const distSq = dx * dx + dz * dz;
      const maxR = 1.75;
      if (distSq <= maxR * maxR && distSq < bestFuncDistSq) {
        bestFuncDistSq = distSq;
        bestFunctional = {
          type: 'CollectHiddenObject',
          targetId: obj.id,
          hintVi: `Nhấn E để nhặt ${obj.nameVi} (+${obj.rewardOc} OC)`,
          worldX: obj.x,
          worldZ: obj.z,
        };
      }
    }
  }

  // Optional V2.1 A06 arcade stations (Snake, Tetris, Memory Cards)
  if (ctx.arcadeStations && ctx.arcadeStations.length > 0) {
    for (const station of ctx.arcadeStations) {
      const dx = ctx.playerX - station.x;
      const dz = ctx.playerZ - station.z;
      const distSq = dx * dx + dz * dz;
      if (distSq <= station.interactRadius * station.interactRadius && distSq < bestFuncDistSq) {
        bestFuncDistSq = distSq;
        bestFunctional = {
          type: 'OpenArcadeStation',
          targetId: station.gameId,
          hintVi: station.hintVi,
          worldX: station.x,
          worldZ: station.z,
        };
      }
    }
  }

  if (bestFunctional) {
    return bestFunctional;
  }

  // Priority 6: Nearest available unoccupied chair
  const nearestChair = findNearestAvailableChair(
    ctx.playerX,
    ctx.playerZ,
    ctx.chairs,
    ctx.occupiedChairIds,
    ctx.sittingChairId,
  );

  if (nearestChair) {
    return {
      type: 'SitOnChair',
      targetId: nearestChair.id,
      hintVi: 'Nhấn E để ngồi',
      worldX: nearestChair.x,
      worldZ: nearestChair.z,
    };
  }

  return null;
}
