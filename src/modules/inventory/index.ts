export { buildDeskOwnerRegistry } from './domain/deskOwnership';
export { CATALOG_CATEGORY_LABELS_VI, ITEM_CATALOG, getCatalogItemById } from './domain/itemCatalog';
export { getInventoryQuantity } from './domain/ownership';
export { inventoryCommands } from './services/commands';
export { createInventoryPort } from './services/inventoryPort';
export { connectInventoryClient, useInventoryStore } from './store/useInventoryStore';
export { InventoryTab } from './ui/InventoryTab';
export { ItemVoxelBadge, PetManagerTab } from './ui/PetManagerTab';
