export { buildDeskOwnerRegistry } from './domain/deskOwnership';
export { inventoryFromAssets, migrateInventoryAssets } from './domain/inventoryAssets';
export { isInventoryAssetReserved, reservedInventoryAssets } from './domain/assetReservations';
export { CATALOG_CATEGORY_LABELS_VI, ITEM_CATALOG, catalogTemplateCategories, officeCatalog, getCatalogItemById, getItemDefinition } from './domain/itemCatalog';
export { getInventoryQuantity } from './domain/ownership';
export { inventoryCommands } from './services/commands';
export { createInventoryPort } from './services/inventoryPort';
export { connectInventoryClient, useInventoryStore } from './store/useInventoryStore';
export { InventoryTab } from './ui/InventoryTab';
export { CatalogManagerPanel } from './ui/CatalogManagerPanel';
export { AdminAssetPanel } from './ui/AdminAssetPanel';
export { CraftingTab } from './ui/CraftingTab';
export { ItemVoxelBadge, PetManagerTab } from './ui/PetManagerTab';

export { itemBehaviorService } from './services/itemBehaviorService';

export { InventoryHotbar } from './ui/InventoryHotbar';
