import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';
import { MAX_INVENTORY_FAVORITES, MAX_INVENTORY_QUICKBAR } from '../../../kernel/types/inventory';

import { assetProgressionCommands } from './assetProgression';
import { craftingRecipe } from '../domain/craftingRecipes';

export const inventoryCommands = {
  ...assetProgressionCommands,
  CRAFT_ITEM: (tx, command, now) => {
    const { profile, world } = tx;
    const { playerId, idempotencyKey } = command;
    const recipe = craftingRecipe(command.payload.recipeId);
    const output = recipe && tx.inventory.getCatalogItem(playerId, recipe.outputId);
    if (
      !recipe ||
      recipe.status !== 'active' ||
      !output?.capabilities.craft ||
      output.lifecycle !== 'active' ||
      output.consumable ||
      (recipe.event && world.activeSeasonalEvent !== recipe.event) ||
      (command.payload.revision !== undefined && command.payload.revision !== recipe.revision) ||
      (recipe.blueprintCollectionId && command.payload.revision !== recipe.revision)
    ) {
      return { ok: false, errorVi: 'Công thức không hợp lệ hoặc đã đổi phiên bản.', profile, world };
    }
    if (recipe.blueprintCollectionId && !profile.claimedCollectionIds?.includes(recipe.blueprintCollectionId)) {
      return { ok: false, errorVi: 'Bạn chưa mở khóa bản vẽ từ phần thưởng bộ sưu tập.', profile, world };
    }
    if (tx.economy.balance(playerId) < recipe.coinCost) {
      return { ok: false, errorVi: 'Không đủ Office Coins để chế tạo.', profile, world };
    }
    if (tx.inventory.quantity(playerId, recipe.outputId) > 0) {
      return { ok: false, errorVi: 'Bạn đã sở hữu sản phẩm của công thức này.', profile, world };
    }
    for (const { itemId, quantity } of recipe.inputs) {
      if (
        !tx.inventory.getCatalogItem(playerId, itemId)?.consumable ||
        tx.inventory.quantity(playerId, itemId) < quantity
      ) {
        return { ok: false, errorVi: 'Bạn chưa có đủ nguyên liệu.', profile, world };
      }
      if (profile.protectedCatalogItemIds?.includes(itemId)) {
        return { ok: false, errorVi: 'Nguyên liệu đang được bảo vệ.', profile, world };
      }
    }
    for (const { itemId, quantity } of recipe.inputs) {
      const consumed = tx.inventory.consumeItem(playerId, itemId, quantity);
      // A rejected command leaves the adapter's underlying snapshot untouched.
      if (!consumed.ok)
        return { ok: false, errorVi: consumed.errorVi ?? 'Không thể dùng nguyên liệu.', profile, world };
    }
    if (recipe.inputInstanceId) {
      const selected = command.payload.instance;
      if (
        !selected ||
        selected.expectedLevel !== 0 ||
        !tx.inventory.getCatalogItem(playerId, recipe.inputInstanceId)?.capabilities.craft ||
        !tx.inventory.takeCommerceInstance(playerId, recipe.inputInstanceId, selected)
      ) {
        return { ok: false, errorVi: 'Chọn đúng bản thể +0, không được bảo vệ hoặc đang dùng.', profile, world };
      }
    } else if (command.payload.instance) {
      return { ok: false, errorVi: 'Công thức này không yêu cầu bản thể.', profile, world };
    }
    if (recipe.coinCost > 0)
      tx.economy.debit(playerId, {
        id: JSON.stringify(['craft', playerId, idempotencyKey]),
        idempotencyKey,
        createdAt: now,
        type: 'spend',
        source: 'crafting_fee',
        amount: recipe.coinCost,
        labelVi: `Chế tạo ${recipe.nameVi}`,
      });
    tx.inventory.addItem(playerId, recipe.outputId, now, 1, 'craft');
    return {
      ok: true,
      world,
      coinsDelta: recipe.coinCost ? -recipe.coinCost : 0,
      profile: {
        ...tx.profile,
        processedIdempotencyKeys: tx.recordCommand(playerId, idempotencyKey),
      },
    };
  },
  SET_ITEM_PROTECTION: (tx, command) => {
    const { profile, world } = tx;
    const { itemId, protected: protect } = command.payload;
    const ids = new Set(profile.protectedCatalogItemIds ?? []);
    if (protect) {
      if (
        !tx.inventory.getCatalogItem(command.playerId, itemId) ||
        tx.inventory.quantity(command.playerId, itemId) <= 0
      ) {
        return { ok: false, errorVi: 'Bạn chưa sở hữu vật phẩm này.', profile, world };
      }
      ids.add(itemId);
    } else ids.delete(itemId);
    return {
      ok: true,
      world,
      profile: {
        ...profile,
        protectedCatalogItemIds: [...ids],
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
    };
  },
  SET_INVENTORY_QUICKBAR: (tx, command) => {
    const { profile, world } = tx;
    const { itemIds } = command.payload;
    if (
      !Array.isArray(itemIds) ||
      itemIds.length > MAX_INVENTORY_QUICKBAR ||
      new Set(itemIds).size !== itemIds.length ||
      itemIds.some((id) => {
        const item = tx.inventory.getCatalogItem(command.playerId, id);
        return (
          typeof id !== 'string' ||
          !item ||
          tx.inventory.quantity(command.playerId, id) < 1 ||
          !Object.values(item.capabilities).some(Boolean)
        );
      })
    )
      return { ok: false, profile, world, errorVi: 'Thanh nhanh chỉ nhận tối đa 8 loại vật phẩm hợp lệ đang sở hữu.' };
    return {
      ok: true,
      world,
      profile: {
        ...profile,
        quickbarItemIds: [...itemIds],
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
    };
  },
  SET_INVENTORY_FAVORITE: (tx, command) => {
    const { profile, world } = tx;
    const { itemIds, favorite } = command.payload;
    if (
      !Array.isArray(itemIds) ||
      itemIds.length < 1 ||
      itemIds.length > MAX_INVENTORY_FAVORITES ||
      typeof favorite !== 'boolean'
    ) {
      return { ok: false, errorVi: 'Danh sách yêu thích không hợp lệ.', profile, world };
    }
    const ids = new Set(profile.favoriteCatalogItemIds ?? []);
    if (favorite && itemIds.some((id) => typeof id !== 'string' || tx.inventory.quantity(command.playerId, id) <= 0)) {
      return { ok: false, errorVi: 'Có vật phẩm chưa nằm trong kho đồ của bạn.', profile, world };
    }
    for (const id of itemIds) {
      if (favorite) ids.add(id);
      else ids.delete(id);
    }
    if (ids.size > MAX_INVENTORY_FAVORITES)
      return { ok: false, errorVi: 'Danh sách yêu thích đã đầy.', profile, world };
    return {
      ok: true,
      world,
      profile: {
        ...profile,
        favoriteCatalogItemIds: [...ids],
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
    };
  },
  EQUIP_PET: (tx, command, now) => {
    let { profile, world } = tx;
    const loadout = command.payload;
    const assets = tx.inventory.assets(command.playerId);
    const held = tx.inventory.reservations(command.playerId, { pet: true });
    const select = (itemId: string, selected?: string, previous?: string) => {
      const eligible = assets.filter(
        (asset) => asset.itemId === itemId && asset.quantity > (held.get(asset.assetId) ?? 0),
      );
      if (selected) return eligible.find((asset) => asset.kind === 'instance' && asset.assetId === selected);
      return eligible.find((asset) => asset.assetId === previous) ?? eligible[0];
    };
    const pet = loadout ? select(loadout.petId, loadout.petAssetId, profile.equippedPet?.petAssetId) : undefined;
    const accessory = loadout?.accessoryId
      ? select(loadout.accessoryId, loadout.accessoryAssetId, profile.equippedPet?.accessoryAssetId)
      : undefined;
    if (loadout !== null) {
      const petItem = tx.inventory.getCatalogItem(command.playerId, loadout.petId);
      if (!petItem?.capabilities.equip || petItem.category !== 'pets') {
        return { ok: false, errorVi: 'Thú cưng không hợp lệ.', profile, world };
      }
      if (!pet) {
        return { ok: false, errorVi: 'Bạn chưa sở hữu thú cưng này.', profile, world };
      }
      if (loadout.accessoryId) {
        const acc = tx.inventory.getCatalogItem(command.playerId, loadout.accessoryId);
        if (!acc?.capabilities.equip || acc.category !== 'pet_accessory') {
          return { ok: false, errorVi: 'Phụ kiện thú cưng không hợp lệ.', profile, world };
        }
        if (!accessory) {
          return { ok: false, errorVi: 'Bạn chưa sở hữu phụ kiện thú cưng này.', profile, world };
        }
      }
    }
    const cleanNickname = loadout
      ? loadout.nickname.trim().slice(0, 18) ||
        tx.inventory.getCatalogItem(command.playerId, loadout.petId)?.nameVi ||
        'Bạn nhỏ'
      : '';
    profile = {
      ...profile,
      equippedPet: loadout
        ? {
            petId: loadout.petId,
            ...(pet?.kind === 'instance' ? { petAssetId: pet.assetId } : {}),
            accessoryId: loadout.accessoryId ?? null,
            ...(accessory?.kind === 'instance' ? { accessoryAssetId: accessory.assetId } : {}),
            nickname: cleanNickname,
          }
        : null,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    tx.publish('inventory.petEquipped', { actorId: command.playerId, occurredAt: now, petId: loadout?.petId ?? null });
    return { ok: true, coinsDelta: 0, profile, world };
  },

  EQUIP_ITEM: (tx, command, now) => {
    let { profile, world } = tx;
    const { itemId } = command.payload;
    const item = tx.inventory.getCatalogItem(command.playerId, itemId);
    if (!item || !item.capabilities.equip) {
      return { ok: false, errorVi: 'Vật phẩm không thể trang bị.', profile, world };
    }
    if (tx.inventory.quantity(command.playerId, itemId) <= 0) {
      return { ok: false, errorVi: 'Bạn chưa sở hữu vật phẩm này.', profile, world };
    }
    profile = {
      ...profile,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    return { ok: true, coinsDelta: 0, profile, world, meta: { equippedItem: item } };
  },
} satisfies OfficeCommandHandlers<
  | 'EQUIP_PET'
  | 'EQUIP_ITEM'
  | 'SET_ITEM_PROTECTION'
  | 'SET_INVENTORY_FAVORITE'
  | 'SET_INVENTORY_QUICKBAR'
  | 'CRAFT_ITEM'
  | 'ENHANCE_ASSET'
  | 'RECYCLE_ASSET'
>;
