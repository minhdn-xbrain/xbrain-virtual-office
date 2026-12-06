import type { AvatarCosmetics, AvatarCosmeticSlot } from '../../../kernel/types/customization';
import {
  MAX_INVENTORY_QUICKBAR,
  type EquippedPetLoadout,
} from '../../../kernel/types/inventory';
import type { InventoryAsset, ItemDefinition } from '../../../kernel/types/inventoryAsset';

export const MAX_DISPLAY_STACK_COUNT = 999;

export type InventoryPrimaryActionKind =
  | 'place_desk'
  | 'equip_cosmetic'
  | 'unequip_cosmetic'
  | 'equip_pet'
  | 'unequip_pet'
  | 'equip_pet_accessory'
  | 'unequip_pet_accessory'
  | 'gift'
  | 'consume_info'
  | 'none';

export interface InventoryPrimaryAction {
  kind: InventoryPrimaryActionKind;
  labelVi: string;
  slot?: AvatarCosmeticSlot;
  disabled: boolean;
  disabledReasonVi?: string;
}

export interface InventoryDropState {
  visible: boolean;
  disabled: boolean;
  disabledReasonVi?: string;
}

export interface InventoryItemActionContext {
  item: ItemDefinition;
  asset?: InventoryAsset;
  ownedQuantity: number;
  usedCount: number;
  reserved: number;
  isProtected: boolean;
  avatarCosmetics: AvatarCosmetics;
  equippedPet: EquippedPetLoadout | null;
  canDrop: boolean;
}

export interface StackCountDisplay {
  badgeText: string | null;
  fullText: string;
  isCapped: boolean;
}

/**
 * Formats an inventory stack count cleanly for item tiles.
 * Hides `x1` for unique/single items (or when quantity <= 1),
 * displays `x2`..`x999`, and caps display at `999+` while preserving exact tooltip text.
 */
export function formatStackCount(quantity: number, isUniqueInstance = false): StackCountDisplay {
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 0;
  const fullText = safeQty.toLocaleString('vi-VN');
  if (isUniqueInstance || safeQty <= 1) {
    return { badgeText: null, fullText, isCapped: false };
  }
  if (safeQty > MAX_DISPLAY_STACK_COUNT) {
    return { badgeText: `${MAX_DISPLAY_STACK_COUNT}+`, fullText, isCapped: true };
  }
  return { badgeText: `x${safeQty}`, fullText, isCapped: false };
}

/**
 * Formats OC currency values compactly with Vietnamese locale separators.
 */
export function formatOfficeCoins(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.floor(amount) : 0;
  return `${safe.toLocaleString('vi-VN')} OC`;
}

/**
 * Returns a clean human-readable upgrade badge for enhanceable instances (e.g. "Cấp +2"),
 * hiding level 0 or non-enhanceable items and stripping all internal IDs / serialization strings.
 */
export function formatEnhancementBadge(
  asset: Pick<InventoryAsset, 'kind' | 'enhancement'> | undefined,
  item: Pick<ItemDefinition, 'capabilities'>,
  showZero = false,
): string | null {
  if (!asset || asset.kind !== 'instance' || !item.capabilities.enhance) {
    return null;
  }
  const level = Number.isSafeInteger(asset.enhancement) && asset.enhancement >= 0 ? asset.enhancement : 0;
  if (level === 0 && !showZero) {
    return null;
  }
  return `Cấp +${level}`;
}

/**
 * Detects whether a given string leaks internal legacy JSON serialization or raw UUIDs.
 */
export function containsRawDebugMetadata(text: string): boolean {
  if (!text) return false;
  return (
    /\["legacy"/.test(text) ||
    /employee:[0-9a-f-]{8,}/i.test(text) ||
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(text)
  );
}

/**
 * Resolves the avatar cosmetic slot for an item, if any.
 */
export function getCosmeticSlot(item: Pick<ItemDefinition, 'avatarStylePayload'>): AvatarCosmeticSlot | null {
  const style = item.avatarStylePayload;
  if (!style) return null;
  if (style.clothingColorId) return 'shirt';
  if (style.unlockGlasses) return 'glasses';
  if (style.unlockHeadphones) return 'headphones';
  return null;
}

/**
 * Checks whether a specific inventory item (or instance) is currently equipped on the avatar or pet.
 */
export function isItemCurrentlyEquipped(
  item: Pick<ItemDefinition, 'id' | 'category' | 'avatarStylePayload'>,
  avatarCosmetics: AvatarCosmetics,
  equippedPet: EquippedPetLoadout | null,
  asset?: Pick<InventoryAsset, 'assetId'>,
): boolean {
  const slot = getCosmeticSlot(item);
  if (slot) {
    return avatarCosmetics[slot] === item.id;
  }
  if (item.category === 'pets' && equippedPet?.petId === item.id) {
    return !asset || !equippedPet.petAssetId || equippedPet.petAssetId === asset.assetId;
  }
  if (item.category === 'pet_accessory' && equippedPet?.accessoryId === item.id) {
    return !asset || !equippedPet.accessoryAssetId || equippedPet.accessoryAssetId === asset.assetId;
  }
  return false;
}

/**
 * Resolves the single primary CTA button for the item detail inspector.
 */
export function resolvePrimaryItemAction(ctx: InventoryItemActionContext): InventoryPrimaryAction {
  const { item, asset, avatarCosmetics, equippedPet, isProtected, reserved } = ctx;
  const cosmeticSlot = getCosmeticSlot(item);

  if (cosmeticSlot) {
    const equipped = avatarCosmetics[cosmeticSlot] === item.id;
    return {
      kind: equipped ? 'unequip_cosmetic' : 'equip_cosmetic',
      labelVi: equipped ? 'Tháo trang phục' : 'Trang bị',
      slot: cosmeticSlot,
      disabled: false,
    };
  }

  if (item.category === 'pets' && item.capabilities.equip) {
    const equipped = isItemCurrentlyEquipped(item, avatarCosmetics, equippedPet, asset);
    return {
      kind: equipped ? 'unequip_pet' : 'equip_pet',
      labelVi: equipped ? 'Tháo thú cưng' : 'Dẫn theo',
      disabled: false,
    };
  }

  if (item.category === 'pet_accessory' && item.capabilities.equip) {
    const equipped = isItemCurrentlyEquipped(item, avatarCosmetics, equippedPet, asset);
    if (!equippedPet && !equipped) {
      return {
        kind: 'equip_pet_accessory',
        labelVi: 'Gắn phụ kiện',
        disabled: true,
        disabledReasonVi: 'Hãy dẫn theo 1 thú cưng trước khi gắn phụ kiện.',
      };
    }
    return {
      kind: equipped ? 'unequip_pet_accessory' : 'equip_pet_accessory',
      labelVi: equipped ? 'Tháo phụ kiện' : 'Gắn phụ kiện',
      disabled: false,
    };
  }

  if (item.capabilities.place) {
    return {
      kind: 'place_desk',
      labelVi: 'Đặt lên bàn',
      disabled: false,
    };
  }

  if (item.capabilities.consume && item.capabilities.gift) {
    const blocked = isProtected || reserved > 0;
    return {
      kind: 'gift',
      labelVi: 'Tặng quà',
      disabled: blocked,
      disabledReasonVi: isProtected
        ? 'Vật phẩm đang được bảo vệ. Bỏ bảo vệ để tặng.'
        : reserved > 0
          ? 'Vật phẩm đang được sử dụng.'
          : undefined,
    };
  }

  if (item.capabilities.consume) {
    return {
      kind: 'consume_info',
      labelVi: 'Dùng trong Chế tạo / Nâng cấp',
      disabled: false,
    };
  }

  return {
    kind: 'none',
    labelVi: '',
    disabled: true,
  };
}

/**
 * Computes visibility and guard state for the destructive "Thả xuống" action.
 */
export function resolveDropActionState(ctx: InventoryItemActionContext): InventoryDropState {
  const { item, ownedQuantity, usedCount, reserved, isProtected, canDrop } = ctx;
  if (!canDrop || !item.capabilities.drop) {
    return { visible: false, disabled: true };
  }
  if (isProtected) {
    return {
      visible: true,
      disabled: true,
      disabledReasonVi: 'Vật phẩm đang được bảo vệ. Hãy bỏ bảo vệ trước khi thả.',
    };
  }
  if (reserved > 0 || usedCount >= ownedQuantity) {
    return {
      visible: true,
      disabled: true,
      disabledReasonVi: 'Đang sử dụng trên bàn hoặc trang bị. Hãy gỡ ra trước khi thả.',
    };
  }
  return { visible: true, disabled: false };
}

/**
 * Pure quick-bar state transformations guaranteed to stay compliant with
 * SET_INVENTORY_QUICKBAR (dense unique owned item IDs, max 8).
 */
export function assignItemToQuickbarSlot(
  currentIds: readonly string[],
  ownedIds: ReadonlySet<string>,
  itemId: string,
  targetIndex: number,
  maxSlots = MAX_INVENTORY_QUICKBAR,
): string[] {
  if (!itemId || !ownedIds.has(itemId) || targetIndex < 0 || targetIndex >= maxSlots) {
    return [...currentIds];
  }
  const next = currentIds.filter((id) => ownedIds.has(id)).slice(0, maxSlots);
  const existingIndex = next.indexOf(itemId);

  if (existingIndex >= 0) {
    if (existingIndex === targetIndex) return next;
    // Swap if dropping onto another occupied slot, otherwise move to end
    if (targetIndex < next.length) {
      const targetItem = next[targetIndex];
      next[targetIndex] = itemId;
      next[existingIndex] = targetItem;
    } else {
      next.splice(existingIndex, 1);
      next.push(itemId);
    }
    return next;
  }

  if (targetIndex < next.length) {
    next[targetIndex] = itemId;
  } else if (next.length < maxSlots) {
    next.push(itemId);
  }
  return next;
}

export function reorderQuickbarSlots(
  currentIds: readonly string[],
  fromIndex: number,
  toIndex: number,
  maxSlots = MAX_INVENTORY_QUICKBAR,
): string[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= currentIds.length ||
    toIndex >= maxSlots ||
    fromIndex === toIndex
  ) {
    return [...currentIds];
  }
  const next = [...currentIds];
  const clampedTo = Math.min(toIndex, next.length - 1);
  if (clampedTo === fromIndex) return next;
  const [moved] = next.splice(fromIndex, 1);
  next.splice(clampedTo, 0, moved);
  return next;
}

export function toggleQuickbarPin(
  currentIds: readonly string[],
  ownedIds: ReadonlySet<string>,
  itemId: string,
  maxSlots = MAX_INVENTORY_QUICKBAR,
): string[] {
  if (currentIds.includes(itemId)) {
    return currentIds.filter((id) => id !== itemId);
  }
  if (!ownedIds.has(itemId) || currentIds.length >= maxSlots) {
    return [...currentIds];
  }
  return [...currentIds, itemId];
}

export function removeQuickbarItem(currentIds: readonly string[], itemId: string): string[] {
  return currentIds.filter((id) => id !== itemId);
}
