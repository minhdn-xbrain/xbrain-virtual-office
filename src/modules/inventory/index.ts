export { buildDeskOwnerRegistry } from './domain/deskOwnership';
export { inventoryFromAssets, migrateInventoryAssets } from './domain/inventoryAssets';
export { isInventoryAssetReserved, reservedInventoryAssets } from './domain/assetReservations';
export {
  CATALOG_CATEGORY_LABELS_VI,
  ITEM_CATALOG,
  catalogTemplateCategories,
  officeCatalog,
  getCatalogItemById,
  getItemDefinition,
} from './domain/itemCatalog';
export { getInventoryQuantity } from './domain/ownership';
export { inventoryCommands } from './services/commands';
export { createInventoryPort } from './services/inventoryPort';
export { connectInventoryClient, useInventoryStore } from './store/useInventoryStore';
export { InventoryTab } from './ui/InventoryTab';
export { refreshOwnedInventory } from './ui/inventoryBrowse';
export { CatalogManagerPanel } from './ui/CatalogManagerPanel';
export { AdminAssetPanel } from './ui/AdminAssetPanel';
export { CraftingTab } from './ui/CraftingTab';
export { ItemVoxelBadge, PetManagerTab } from './ui/PetManagerTab';

export { itemBehaviorService } from './services/itemBehaviorService';

export { InventoryHotbar } from './ui/InventoryHotbar';
export {
  assignItemToQuickbarSlot,
  containsRawDebugMetadata,
  formatEnhancementBadge,
  formatOfficeCoins,
  formatStackCount,
  getCosmeticSlot,
  isItemCurrentlyEquipped,
  MAX_DISPLAY_STACK_COUNT,
  removeQuickbarItem,
  reorderQuickbarSlots,
  resolveDropActionState,
  resolvePrimaryItemAction,
  toggleQuickbarPin,
} from './domain/inventoryViewModel';
export type {
  InventoryDropState,
  InventoryItemActionContext,
  InventoryPrimaryAction,
  InventoryPrimaryActionKind,
  StackCountDisplay,
} from './domain/inventoryViewModel';
