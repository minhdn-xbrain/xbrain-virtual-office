export const HOTBAR_SLOT_COUNT = 4 as const;
export const HOTBAR_LABEL_FADE_MS = 2000;
export const HOTBAR_WHEEL_COOLDOWN_MS = 110;

export type HotbarSlotIndex = 0 | 1 | 2 | 3;
export type WorldHeldItem = 'laptop' | 'coffee' | null;

export const HOTBAR_SLOT_INDICES: readonly HotbarSlotIndex[] = [0, 1, 2, 3] as const;

export function isHotbarSlotIndex(value: number): value is HotbarSlotIndex {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

/**
 * Selects a hotbar slot or unequips/stows when the active slot is triggered again.
 */
export function toggleHotbarSlot(
  current: HotbarSlotIndex | null,
  target: HotbarSlotIndex,
): HotbarSlotIndex | null {
  return current === target ? null : target;
}

/**
 * Cycles across the 4 hotbar slots using mouse wheel direction.
 * Positive deltaY (scroll down) advances forward (0 -> 1 -> 2 -> 3 -> 0);
 * negative deltaY (scroll up) steps backward (0 -> 3 -> 2 -> 1 -> 0).
 */
export function cycleHotbarSlot(
  current: HotbarSlotIndex | null,
  deltaY: number,
): HotbarSlotIndex | null {
  if (!Number.isFinite(deltaY) || deltaY === 0) return current;
  if (deltaY > 0) {
    if (current === null) return 0;
    return ((current + 1) % HOTBAR_SLOT_COUNT) as HotbarSlotIndex;
  }
  if (current === null) return 3;
  return ((current + HOTBAR_SLOT_COUNT - 1) % HOTBAR_SLOT_COUNT) as HotbarSlotIndex;
}

/**
 * Debounces trackpad inertial bursts so one wheel flick steps cleanly without spinning.
 */
export function shouldAcceptHotbarWheel(
  nowMs: number,
  lastWheelAtMs: number,
  deltaY: number,
  cooldownMs: number = HOTBAR_WHEEL_COOLDOWN_MS,
): boolean {
  if (!Number.isFinite(deltaY) || Math.abs(deltaY) < 1) return false;
  return nowMs - lastWheelAtMs >= cooldownMs;
}

/**
 * Short Vietnamese display label for world-carried props (without "Đang cầm:" prefix).
 */
export function getWorldHeldItemLabelVi(heldItem: WorldHeldItem): string | null {
  if (heldItem === 'coffee') return 'Ly cà phê nóng';
  if (heldItem === 'laptop') return 'Laptop';
  return null;
}

/**
 * Resolves the item ID pinned to a given hotbar slot index (0..3).
 */
export function resolveSlotItemId(
  quickbarItemIds: readonly string[],
  slotIndex: HotbarSlotIndex | null,
): string | null {
  if (slotIndex === null) return null;
  const id = quickbarItemIds[slotIndex];
  return typeof id === 'string' && id.length > 0 ? id : null;
}

export interface HotbarLabelInput {
  hoveredSlotItemName?: string | null;
  activeSlotItemName?: string | null;
  heldItem?: WorldHeldItem;
  isPulseActive: boolean;
}

/**
 * Resolves the ephemeral short item name displayed directly above the bottom dock.
 * - Hovering a populated slot always shows its item name.
 * - Otherwise, during an active equip/switch pulse (~2s), shows the active slot's item name
 *   (or the world-carried prop's short name if no inventory slot item is active).
 * - Never includes a persistent "Đang cầm:" status prefix.
 */
export function resolveHotbarDisplayLabel(input: HotbarLabelInput): string | null {
  const hovered = input.hoveredSlotItemName?.trim();
  if (hovered) return hovered;

  if (!input.isPulseActive) return null;

  const active = input.activeSlotItemName?.trim();
  if (active) return active;

  return getWorldHeldItemLabelVi(input.heldItem ?? null);
}

export interface HotbarWheelGateInput {
  screen: 'title' | 'playing';
  pointerOverCanvas: boolean;
  activeModalOpen: boolean;
  chatOpen: boolean;
  popoverOpen: boolean;
  editableFocused: boolean;
  modifierHeld: boolean;
}

/**
 * Ensures scroll wheel hotbar switching only fires when the pointer is over the 3D viewport
 * and no input field, chat, modal, or menu/popover is open.
 */
export function shouldAllowHotbarWheel(input: HotbarWheelGateInput): boolean {
  if (input.screen !== 'playing') return false;
  if (!input.pointerOverCanvas) return false;
  if (input.activeModalOpen) return false;
  if (input.chatOpen) return false;
  if (input.popoverOpen) return false;
  if (input.editableFocused) return false;
  if (input.modifierHeld) return false;
  return true;
}
