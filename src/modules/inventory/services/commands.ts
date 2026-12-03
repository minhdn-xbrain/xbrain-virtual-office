import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';

export const inventoryCommands = {
  EQUIP_PET: (tx, command, now) => {
    let { profile, world } = tx;
    const loadout = command.payload;
    if (loadout !== null) {
      const petItem = tx.inventory.getCatalogItem(command.playerId, loadout.petId);
      if (!petItem || petItem.category !== 'pets') {
        return { ok: false, errorVi: 'Thú cưng không hợp lệ.', profile, world };
      }
      if (tx.inventory.quantity(command.playerId, loadout.petId) <= 0) {
        return { ok: false, errorVi: 'Bạn chưa sở hữu thú cưng này.', profile, world };
      }
      if (loadout.accessoryId) {
        const acc = tx.inventory.getCatalogItem(command.playerId, loadout.accessoryId);
        if (!acc || acc.category !== 'pet_accessory') {
          return { ok: false, errorVi: 'Phụ kiện thú cưng không hợp lệ.', profile, world };
        }
        if (tx.inventory.quantity(command.playerId, loadout.accessoryId) <= 0) {
          return { ok: false, errorVi: 'Bạn chưa sở hữu phụ kiện thú cưng này.', profile, world };
        }
      }
    }
    const cleanNickname = loadout
      ? (loadout.nickname.trim().slice(0, 18) || tx.inventory.getCatalogItem(command.playerId, loadout.petId)?.nameVi || 'Bạn nhỏ')
      : '';
    profile = {
      ...profile,
      equippedPet: loadout
        ? {
            petId: loadout.petId,
            accessoryId: loadout.accessoryId ?? null,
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
    if (!item) {
      return { ok: false, errorVi: 'Vật phẩm không tồn tại.', profile, world };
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
} satisfies OfficeCommandHandlers<'EQUIP_PET' | 'EQUIP_ITEM'>;
