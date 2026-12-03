import type { InventoryPort } from '../../../kernel/contracts/InventoryPort';
import type { ProfileDraft } from '../../../kernel/contracts/OfficeTransaction';
import { getCatalogItemById } from '../domain/itemCatalog';
import { consumeInventoryItem, getInventoryQuantity } from '../domain/ownership';

export function createInventoryPort(draft: ProfileDraft): InventoryPort {
  return {
    getCatalogItem: (_actorId, itemId) => getCatalogItemById(itemId),
    quantity: (actorId, itemId) => getInventoryQuantity(draft.read(actorId).inventory, itemId),
    addItem: (actorId, itemId, acquiredAt) => {
      const profile = draft.read(actorId);
      const existingIndex = profile.inventory.findIndex((entry) => entry.itemId === itemId);
      const inventory = existingIndex >= 0
        ? profile.inventory.map((entry, index) =>
            index === existingIndex ? { ...entry, quantity: entry.quantity + 1 } : entry)
        : [...profile.inventory, { itemId, quantity: 1, acquiredAt }];
      draft.write(actorId, { ...profile, inventory });
    },
    consumeItem: (actorId, itemId, quantity) => {
      const profile = draft.read(actorId);
      const result = consumeInventoryItem(profile.inventory, itemId, quantity);
      if (result.ok) draft.write(actorId, { ...profile, inventory: result.inventory });
      return { ok: result.ok, errorVi: result.errorVi };
    },
  };
}
