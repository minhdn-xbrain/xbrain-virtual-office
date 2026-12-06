import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';
import { OFFICE_COLLECTIONS, discoveredItems, isCollectionAvailable } from '../domain/collectionBook';
import { SHOWCASE_MAX_ASSETS } from '../../../kernel/types/showcase';
import { purchaseItems } from './purchase';
import { MAX_PRIVATE_WISHLIST_ITEMS } from '../../../kernel/types/inventory';

export const commerceCommands = {
  PURCHASE_ITEM: (tx, command, now) => {
    let { profile, world } = tx;
    const { itemId, quantity = 1, expectedUnitPrice } = command.payload;
    const res = purchaseItems(
      command.playerId,
      [{ itemId, quantity, expectedUnitPrice }],
      command.idempotencyKey,
      now,
      tx,
    );
    if (!res.ok) {
      return { ok: false, errorVi: res.errorVi, profile, world };
    }
    profile = tx.profile;
    tx.publish('commerce.itemPurchased', { actorId: command.playerId, occurredAt: now, itemId, quantity });
    return { ok: true, coinsDelta: res.coinsDelta, profile, world };
  },
  PURCHASE_CART: (tx, command, now) => {
    const { profile, world } = tx;
    const result = purchaseItems(command.playerId, command.payload.lines, command.idempotencyKey, now, tx);
    if (!result.ok) return { ...result, profile, world };
    for (const { itemId, quantity } of command.payload.lines) {
      tx.publish('commerce.itemPurchased', { actorId: command.playerId, occurredAt: now, itemId, quantity });
    }
    return { ...result, profile: tx.profile, world };
  },
  SET_COLLECTION_SHOWCASE: (tx, command) => {
    const { profile, world } = tx;
    const choice = command.payload;
    const fail = () => ({
      ok: false,
      profile,
      world,
      errorVi: 'Chỉ trưng bày tối đa sáu vật phẩm đang sở hữu và huy hiệu đã mở khóa.',
    });
    if (
      !choice ||
      typeof choice.visible !== 'boolean' ||
      !Array.isArray(choice.assetIds) ||
      choice.assetIds.length > SHOWCASE_MAX_ASSETS ||
      new Set(choice.assetIds).size !== choice.assetIds.length ||
      choice.assetIds.some(
        (id) =>
          typeof id !== 'string' ||
          !profile.inventoryAssets?.some(
            (asset) =>
              asset.assetId === id &&
              asset.kind !== 'legacy' &&
              tx.inventory.getCatalogItem(command.playerId, asset.itemId)?.capabilities.showcase,
          ),
      ) ||
      (choice.badgeId !== null && !profile.unlockedAchievements.includes(choice.badgeId))
    )
      return fail();
    return {
      ok: true,
      world,
      profile: {
        ...profile,
        showcase: { visible: choice.visible, assetIds: [...choice.assetIds], badgeId: choice.badgeId },
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
    };
  },
  CLAIM_COLLECTION_REWARD: (tx, command, now) => {
    const { profile, world } = tx;
    const collection = OFFICE_COLLECTIONS.find(({ id }) => id === command.payload.collectionId);
    const claimed = profile.claimedCollectionIds ?? [];
    const known = discoveredItems(profile.discoveredCatalogItemIds ?? [], profile.inventory);
    if (
      !collection ||
      !isCollectionAvailable(collection, world.activeSeasonalEvent) ||
      !collection.itemIds.every((itemId) => known.has(itemId))
    ) {
      return { ok: false, errorVi: 'Bạn chưa hoàn thành bộ sưu tập này.', profile, world };
    }
    if (claimed.includes(collection.id)) return { ok: false, errorVi: 'Bạn đã nhận phần thưởng này.', profile, world };
    const { playerId, idempotencyKey } = command;
    if (!Number.isSafeInteger(tx.economy.balance(playerId) + collection.reward)) {
      return { ok: false, errorVi: 'Ví đã đạt giới hạn số dư.', profile, world };
    }
    tx.economy.credit(playerId, {
      id: JSON.stringify(['collection_reward', playerId, collection.id]),
      idempotencyKey,
      type: 'earn',
      amount: collection.reward,
      source: 'collection_reward',
      labelVi: `Hoàn thành bộ sưu tập ${collection.nameVi}`,
      createdAt: now,
    });
    tx.publish('commerce.collectionCompleted', {
      actorId: playerId,
      occurredAt: now,
      collectionId: collection.id,
      seasonal: collection.availability === 'seasonal-items',
    });
    return {
      ok: true,
      world,
      coinsDelta: collection.reward,
      profile: {
        ...tx.profile,
        claimedCollectionIds: [...claimed, collection.id],
        discoveredCatalogItemIds: [...new Set([...(profile.discoveredCatalogItemIds ?? []), ...collection.itemIds])],
        processedIdempotencyKeys: tx.recordCommand(playerId, idempotencyKey),
      },
    };
  },
  SET_WISHLIST_ITEM: (tx, command) => {
    const { profile, world } = tx;
    const { itemId, saved } = command.payload;
    const wishlist = profile.wishlistItemIds ?? [];
    if (saved && !tx.inventory.getCatalogItem(command.playerId, itemId)) {
      return { ok: false, errorVi: 'Vật phẩm không có trong danh mục.', profile, world };
    }
    if (saved && !wishlist.includes(itemId) && wishlist.length >= MAX_PRIVATE_WISHLIST_ITEMS) {
      return { ok: false, errorVi: 'Danh sách mong muốn đã đầy.', profile, world };
    }
    return {
      ok: true,
      world,
      profile: {
        ...profile,
        wishlistItemIds: saved
          ? wishlist.includes(itemId)
            ? wishlist
            : [...wishlist, itemId]
          : wishlist.filter((id) => id !== itemId),
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
    };
  },
} satisfies OfficeCommandHandlers<
  'PURCHASE_ITEM' | 'PURCHASE_CART' | 'SET_WISHLIST_ITEM' | 'CLAIM_COLLECTION_REWARD' | 'SET_COLLECTION_SHOWCASE'
>;
