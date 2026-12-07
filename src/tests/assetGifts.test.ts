import assert from 'node:assert/strict';
import test from 'node:test';
import { createLocalOfficePersistence } from '../app/localPersistence';
import type { EconomyCommandEnvelope, OfficeCommandPayloads } from '../kernel/ports/officeSave';
import { ASSET_GIFT_LIFETIME_MS } from '../kernel/types/assetGift';
import type { SessionUser } from '../kernel/types/identity';
import { selectGiftMailbox } from '../modules/social/domain/giftMailbox';

test('local gift and marketplace escrow transfer or refund exactly once without leaking another account’s inbox', async () => {
  let time = Date.UTC(2026, 11, 4);
  const identity = (id: string): SessionUser => ({
    id,
    username: id,
    accountType: 'employee',
    roles: ['employee'],
    displayName: id,
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 1,
  });
  const sender = identity('local-sender'),
    recipient = identity('local-recipient'),
    outsider = identity('local-third');
  let current = sender;
  const storage = new Map<string, string>();
  const adapter = createLocalOfficePersistence({
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value);
      },
      removeItem: (key) => {
        storage.delete(key);
      },
    },
    currentSession: () => current,
    currentActorId: () => current.id,
    clock: { now: () => time },
    isMarketSellerActive: async (id) => id === sender.id,
    findAssetGiftRecipientById: async (id) => (id === recipient.id ? recipient : null),
    findAssetGiftRecipient: async (username) =>
      username === recipient.username ? recipient : username === sender.username ? sender : null,
  });
  const submit = <T extends keyof OfficeCommandPayloads>(type: T, key: string, payload: OfficeCommandPayloads[T]) => {
    const command: EconomyCommandEnvelope<T> = {
      playerId: current.id,
      clientTimestamp: time,
      type,
      idempotencyKey: key,
      payload,
    };
    return adapter.submitCommand(command, current.id);
  };
  const itemId = 'gift-iced-milk-coffee';
  const quantity = async (id: string) =>
    (await adapter.loadPlayerProfile(id)).inventory.find((item) => item.itemId === itemId)?.quantity ?? 0;
  const before = await quantity(sender.id);
  assert.ok(before > 0);
  const sent = await submit('SEND_ASSET_GIFT', 'asset:send', {
    recipientId: recipient.id,
    source: 'inventory',
    lines: [{ itemId, quantity: 1 }],
    wrapping: 'classic',
    message: 'For the recipient alone.',
  });
  assert.equal(sent.ok, true, sent.errorVi);
  assert.equal(await quantity(sender.id), before - 1);
  const giftId = sent.profile.assetGifts![0].id;
  assert.deepEqual((await adapter.loadPlayerProfile(outsider.id)).assetGifts, []);
  current = outsider;
  assert.equal((await submit('SETTLE_ASSET_GIFT', 'asset:outsider', { giftId, decision: 'claim' })).ok, false);
  current = recipient;
  time += ASSET_GIFT_LIFETIME_MS;
  assert.equal((await submit('SETTLE_ASSET_GIFT', 'asset:too-late', { giftId, decision: 'claim' })).ok, false);
  const settled = await submit('SETTLE_ASSET_GIFT', 'asset:expired', { giftId, decision: 'reclaim-expired' });
  assert.equal(settled.ok, true, settled.errorVi);
  assert.equal(settled.profile.assetGifts?.[0]?.status, 'expired');
  assert.equal(
    (await submit('SETTLE_ASSET_GIFT', 'asset:expired', { giftId, decision: 'reclaim-expired' })).deduplicated,
    true,
  );
  assert.equal(await quantity(sender.id), before);

  // The same local revisioned commit holds the goods, pays the seller and grants the buyer.
  current = sender;
  const sellerBefore = (await adapter.loadPlayerProfile(sender.id)).walletBalance;
  const listed = await submit('LIST_MARKET_ITEM', 'market:list', { itemId, quantity: 1, price: 40 });
  assert.equal(listed.ok, true, listed.errorVi);
  assert.equal(await quantity(sender.id), before - 1);
  const listingId = listed.profile.marketListings![0].id;
  current = recipient;
  const buyerBefore = (await adapter.loadPlayerProfile(recipient.id)).walletBalance;
  const buyerQuantity = await quantity(recipient.id);
  const order = { listingId, decision: 'buy' as const };
  const paid = await submit('SETTLE_MARKET_ITEM', 'market:buy', order);
  assert.equal(paid.ok, true, paid.errorVi);
  assert.equal(paid.profile.walletBalance, buyerBefore - 40);
  assert.equal(await quantity(recipient.id), buyerQuantity + 1);
  assert.equal((await adapter.loadPlayerProfile(sender.id)).walletBalance, sellerBefore + 38);
  assert.equal((await submit('SETTLE_MARKET_ITEM', 'market:buy', order)).deduplicated, true);
  assert.equal((await adapter.loadPlayerProfile(sender.id)).walletBalance, sellerBefore + 38);

  const offer = {
    itemId,
    section: 'seasonal' as const,
    unitPrice: 5,
    perBuyerLimit: 1,
    stockLimit: 2,
    startsInMinutes: 1,
    lastsMinutes: 2,
  };
  assert.equal((await submit('PUBLISH_SHOP_OFFER', 'local:offer:denied', offer)).ok, false);
  current = { ...sender, roles: ['employee', 'admin'] };
  const posted = await submit('PUBLISH_SHOP_OFFER', 'local:offer:publish', offer);
  assert.equal(posted.ok, true, posted.errorVi);
  const listing = posted.profile.shopOffers![0];
  const purchaseOffer = { offerId: listing.id, revision: listing.revision, quantity: 1 };
  current = recipient;
  assert.equal((await submit('REDEEM_SHOP_OFFER', 'local:offer:early', purchaseOffer)).ok, false);
  time += 60_000;
  assert.equal((await submit('REDEEM_SHOP_OFFER', 'local:offer:buy', purchaseOffer)).coinsDelta, -5);
  assert.equal((await submit('REDEEM_SHOP_OFFER', 'local:offer:limit', purchaseOffer)).ok, false);

  const admin = { ...sender, roles: ['employee', 'admin'] } satisfies SessionUser;
  const tea = 'gift-milk-tea';
  const bundle = {
    ...offer,
    unitPrice: 14,
    startsInMinutes: 0,
    perBuyerLimit: 2,
    bundleLines: [
      { itemId, quantity: 11, unitPrice: 1 },
      { itemId: tea, quantity: 1, unitPrice: 3 },
    ],
  };
  current = admin;
  assert.equal((await submit('PUBLISH_SHOP_OFFER', 'local:bundle:bad-price', { ...bundle, unitPrice: 13 })).ok, false);
  const prepared = await submit('PUBLISH_SHOP_OFFER', 'local:bundle:publish', bundle);
  assert.equal(prepared.ok, true, prepared.errorVi);
  const createdBundle = prepared.profile.shopOffers!.find((entry) => entry.bundleLines)!;
  assert.deepEqual(createdBundle.bundleLines, bundle.bundleLines);
  const select = { offerId: createdBundle.id, revision: createdBundle.revision, quantity: 1 };
  current = recipient;
  const beforeBundle = await adapter.loadPlayerProfile(recipient.id);
  const count = (profile: typeof beforeBundle, id: string) =>
    profile.inventory.find((entry) => entry.itemId === id)?.quantity ?? 0;
  assert.equal((await submit('REDEEM_SHOP_OFFER', 'local:bundle:overflow', { ...select, quantity: 2 })).ok, false);
  const unchanged = await adapter.loadPlayerProfile(recipient.id);
  assert.deepEqual(unchanged.inventory, beforeBundle.inventory);
  assert.equal(unchanged.walletBalance, beforeBundle.walletBalance);
  assert.equal(unchanged.shopOffers?.find((entry) => entry.id === createdBundle.id)?.sold, 0);
  const bought = await submit('REDEEM_SHOP_OFFER', 'local:bundle:buy', select);
  assert.equal(bought.coinsDelta, -14);
  assert.equal(count(bought.profile, itemId), count(beforeBundle, itemId) + 11);
  assert.equal(count(bought.profile, tea), count(beforeBundle, tea) + 1);
  assert.equal((await submit('REDEEM_SHOP_OFFER', 'local:bundle:buy', select)).deduplicated, true);
  current = admin;
  const edit = {
    ...bundle,
    edit: { offerId: select.offerId, revision: select.revision },
    unitPrice: 15,
    bundleLines: [bundle.bundleLines[0], { ...bundle.bundleLines[1], unitPrice: 4 }],
  };
  const edited = await submit('PUBLISH_SHOP_OFFER', 'local:bundle:edit', edit);
  assert.equal(edited.ok, true, edited.errorVi);
  assert.equal(edited.profile.shopOffers?.find((entry) => entry.id === createdBundle.id)?.sold, 1);
  current = recipient;
  assert.equal((await submit('REDEEM_SHOP_OFFER', 'local:bundle:stale', select)).ok, false);
  const changed = await submit('REDEEM_SHOP_OFFER', 'local:bundle:fresh', { ...select, revision: select.revision + 1 });
  assert.equal(changed.coinsDelta, -15);
  assert.deepEqual(
    changed.profile.recentShopOrders?.slice(0, 2).map((order) => order.total),
    [15, 14],
  );

  const definition = {
    itemId: 'gift-local-mocha',
    templateId: itemId,
    expectedVersion: 0,
    nameVi: 'Mocha mới',
    descriptionVi: 'Quà mới trong danh mục.',
    rank: 'S' as const,
    primary: '#755533',
    secondary: '#eeeeee',
    accent: '#dd9900',
    price: 2,
    shop: true,
    retired: false,
  };
  assert.equal((await submit('PUBLISH_CATALOG_ITEM', 'local:cat:denied', definition)).ok, false);
  current = admin;
  assert.equal((await submit('PUBLISH_CATALOG_ITEM', 'local:cat:add', definition)).ok, true);
  current = recipient;
  assert.equal((await submit('PURCHASE_ITEM', 'local:cat:buy1', { itemId: definition.itemId })).coinsDelta, -2);
  current = admin;
  const revised = { ...definition, expectedVersion: 1, price: 3 };
  assert.equal((await submit('PUBLISH_CATALOG_ITEM', 'local:cat:change', revised)).ok, true);
  assert.equal((await submit('PUBLISH_CATALOG_ITEM', 'local:cat:stale', revised)).ok, false);
  current = recipient;
  assert.equal((await submit('PURCHASE_ITEM', 'local:cat:buy2', { itemId: definition.itemId })).coinsDelta, -3);
  current = admin;
  assert.equal(
    (await submit('PUBLISH_CATALOG_ITEM', 'local:cat:retire', { ...revised, expectedVersion: 2, retired: true })).ok,
    true,
  );
  current = recipient;
  assert.equal((await submit('PURCHASE_ITEM', 'local:cat:retired', { itemId: definition.itemId })).ok, false);
  assert.deepEqual(
    (await adapter.loadPlayerProfile(recipient.id))
      .inventoryAssets!.filter((asset) => asset.itemId === definition.itemId)
      .map((asset) => asset.definitionVersion),
    [1, 2],
  );

  const campaign = {
    campaignId: 'local-office',
    usernames: [recipient.id],
    itemId,
    quantity: 2,
    message: 'Quà riêng',
    wrapping: 'celebration' as const,
  };
  assert.equal((await submit('LAUNCH_GIFT_CAMPAIGN', 'local:campaign:deny', campaign)).ok, false);
  current = admin;
  const senderWallet = (await adapter.loadPlayerProfile(sender.id)).walletBalance;
  assert.equal(
    (await submit('LAUNCH_GIFT_CAMPAIGN', 'local:campaign:bad', { ...campaign, usernames: [recipient.id, 'missing'] }))
      .ok,
    false,
  );
  assert.equal(
    (await adapter.loadPlayerProfile(recipient.id)).assetGifts?.some((gift) => gift.campaignId === campaign.campaignId),
    false,
  );
  const launched = await submit('LAUNCH_GIFT_CAMPAIGN', 'local:campaign:go', campaign);
  assert.equal(launched.ok, true, launched.errorVi);
  assert.equal(launched.profile.walletBalance, senderWallet);
  assert.equal((await submit('LAUNCH_GIFT_CAMPAIGN', 'local:campaign:go', campaign)).deduplicated, true);
  assert.equal((await submit('LAUNCH_GIFT_CAMPAIGN', 'local:campaign:duplicate', campaign)).ok, false);
  assert.equal(
    (await adapter.loadPlayerProfile(outsider.id)).assetGifts?.some((gift) => gift.campaignId === campaign.campaignId),
    false,
  );
  current = recipient;
  const delivered = (await adapter.loadPlayerProfile(recipient.id)).assetGifts?.find(
    (gift) => gift.campaignId === campaign.campaignId,
  );
  assert.ok(delivered);
  const beforeCampaign = await quantity(recipient.id);
  const grab = { giftId: delivered.id, decision: 'claim' as const };
  assert.equal((await submit('SETTLE_ASSET_GIFT', 'local:campaign:claim', grab)).ok, true);
  assert.equal((await submit('SETTLE_ASSET_GIFT', 'local:campaign:claim', grab)).deduplicated, true);
  assert.equal(await quantity(recipient.id), beforeCampaign + 2);

  current = admin;
  const exactItem = 'decor-cactus-pink';
  const grant = await submit('ADMIN_ASSET_ACTION', 'local:exact:grant', {
    username: recipient.username!,
    reason: 'Synthetic asset',
    action: 'grant',
    itemId: exactItem,
    quantity: 1,
  });
  assert.equal(grant.ok, true, grant.errorVi);
  current = recipient;
  const instance = (await adapter.loadPlayerProfile(recipient.id)).inventoryAssets!.find(
    (asset) => asset.itemId === exactItem && asset.source === 'admin',
  )!;
  const visibility = { assetIds: [instance.assetId], badgeId: null, visible: true };
  assert.equal((await submit('SET_COLLECTION_SHOWCASE', 'local:showcase:on', visibility)).ok, true);
  assert.deepEqual(
    (await adapter.loadSnapshot(recipient.id)).world.publicShowcases?.find((card) => card.playerId === recipient.id)
      ?.items,
    [{ itemId: exactItem, enhancement: 0 }],
  );
  const selection = {
    itemId: exactItem,
    quantity: 1,
    price: 5,
    instance: { assetId: instance.assetId, expectedLevel: instance.enhancement },
  };
  assert.equal(
    (await submit('SET_ITEM_PROTECTION', 'local:exact:protect', { itemId: exactItem, protected: true })).ok,
    true,
  );
  assert.equal((await submit('LIST_MARKET_ITEM', 'local:exact:blocked', selection)).ok, false);
  await submit('SET_ITEM_PROTECTION', 'local:exact:unprotect', { itemId: exactItem, protected: false });
  const postedExact = await submit('LIST_MARKET_ITEM', 'local:exact:list', selection);
  assert.equal(postedExact.ok, true, postedExact.errorVi);
  const id = postedExact.profile.marketListings!.find((entry) => entry.itemId === exactItem)!.id;
  assert.equal(
    postedExact.profile.inventoryAssets!.some((asset) => asset.assetId === instance.assetId),
    false,
  );
  assert.equal(
    (await adapter.loadSnapshot(recipient.id)).world.publicShowcases?.some((card) => card.playerId === recipient.id),
    false,
  );
  time += 8 * 24 * 60 * 60 * 1000;
  const expiredExact = await submit('SETTLE_MARKET_ITEM', 'local:exact:reclaim', {
    listingId: id,
    decision: 'reclaim-expired',
  });
  assert.equal(expiredExact.ok, true, expiredExact.errorVi);
  assert.deepEqual(
    expiredExact.profile.inventoryAssets!.find((asset) => asset.assetId === instance.assetId),
    instance,
  );

  current = admin;
  for (const [index, itemId] of [
    'decor-cactus-mini',
    'decor-bonsai-zen',
    'decor-monstera-mini',
    'material-polishing-kit',
  ].entries()) {
    const seeded = await submit('ADMIN_ASSET_ACTION', `local:blueprint:seed:${index}`, {
      username: recipient.username!,
      reason: 'Synthetic craft',
      action: 'grant',
      itemId,
      quantity: index === 3 ? 2 : 1,
    });
    assert.equal(seeded.ok, true, seeded.errorVi);
  }
  current = recipient;
  const subject = await adapter.loadPlayerProfile(recipient.id);
  const base = subject.inventoryAssets!.find(
    (asset) => asset.itemId === 'decor-bonsai-zen' && asset.source === 'admin',
  )!;
  const make = {
    recipeId: 'maple-bonsai-blueprint',
    revision: 1,
    instance: { assetId: base.assetId, expectedLevel: 0 },
  };
  assert.equal((await submit('CRAFT_ITEM', 'local:blueprint:locked', make)).ok, false);
  assert.equal(
    (await submit('CLAIM_COLLECTION_REWARD', 'local:blueprint:unlock', { collectionId: 'desk-garden' })).ok,
    true,
  );
  const made = await submit('CRAFT_ITEM', 'local:blueprint:craft', make);
  assert.equal(made.ok, true, made.errorVi);
  assert.equal(made.coinsDelta, -30);
  assert.ok(
    made.profile.inventoryAssets!.some((asset) => asset.itemId === 'decor-bonsai-maple' && asset.source === 'craft'),
  );
  assert.equal(
    made.profile.inventoryAssets!.some((asset) => asset.assetId === base.assetId),
    false,
  );
  assert.equal((await submit('CRAFT_ITEM', 'local:blueprint:craft', make)).deduplicated, true);

  current = admin;
  const giftOfferTerms = {
    ...offer,
    startsInMinutes: 0,
    unitPrice: 5,
    stockLimit: 1,
    perBuyerLimit: 1,
    bundleLines: [
      { itemId, quantity: 1, unitPrice: 2 },
      { itemId: 'decor-robot-gold', quantity: 1, unitPrice: 3 },
    ],
  };
  const giftPromo = await submit('PUBLISH_SHOP_OFFER', 'local:offer-gift:publish', giftOfferTerms);
  const offerToGift = giftPromo.profile.shopOffers!.find((row) =>
    row.bundleLines?.some((line) => line.itemId === 'decor-robot-gold'),
  )!;
  const request = {
    offerId: offerToGift.id,
    revision: offerToGift.revision,
    quantity: 1,
    recipientUsername: recipient.id,
    message: 'Quà từ ưu đãi',
    wrapping: 'classic' as const,
  };
  const buyerBalance = (await adapter.loadPlayerProfile(sender.id)).walletBalance;
  const bundleGiftPurchase = await submit('SEND_OFFER_GIFT', 'local:offer-gift:buy', request);
  assert.equal(bundleGiftPurchase.coinsDelta, -5, bundleGiftPurchase.errorVi);
  const orderGift = bundleGiftPurchase.profile.assetGifts!.find((gift) => gift.shopOffer?.id === offerToGift.id)!;
  assert.equal(orderGift.totalPaid, 5);
  assert.equal(
    (await adapter.loadPlayerProfile(outsider.id)).assetGifts?.some((gift) => gift.id === orderGift.id),
    false,
  );
  current = recipient;
  assert.equal(
    (await submit('SETTLE_ASSET_GIFT', 'local:offer-gift:decline', { giftId: orderGift.id, decision: 'decline' })).ok,
    true,
  );
  const refunded = await adapter.loadPlayerProfile(sender.id);
  assert.equal(refunded.walletBalance, buyerBalance);
  assert.equal(refunded.shopOffers?.find((row) => row.id === offerToGift.id)?.sold, 0);
  current = admin;
  const nextGift = await submit('SEND_OFFER_GIFT', 'local:offer-gift:buy-again', request);
  assert.equal(nextGift.coinsDelta, -5, nextGift.errorVi);
  const pendingGift = nextGift.profile.assetGifts!.find(
    (gift) => gift.shopOffer?.id === offerToGift.id && gift.status === 'pending',
  )!;
  time += ASSET_GIFT_LIFETIME_MS;
  assert.equal(
    (await submit('SETTLE_ASSET_GIFT', 'local:offer-gift:exp', { giftId: pendingGift.id, decision: 'reclaim-expired' }))
      .ok,
    true,
  );
  assert.equal((await adapter.loadPlayerProfile(sender.id)).walletBalance, buyerBalance);
  assert.equal(
    (await adapter.loadPlayerProfile(sender.id)).shopOffers?.find((row) => row.id === offerToGift.id)?.sold,
    0,
  );

  time = Date.UTC(2027, 0, 8, 16, 59); // Friday, 23:59 in Ho Chi Minh City.
  const weekend = await submit('PUBLISH_SHOP_OFFER', 'local:rotation:weekend', {
    ...offer,
    startsInMinutes: 0,
    lastsMinutes: 10080,
    unitPrice: 4,
    rotation: 'weekend',
  });
  assert.equal(weekend.ok, true, weekend.errorVi);
  const weeklyDeal = weekend.profile.shopOffers!.find((entry) => entry.rotation === 'weekend')!;
  const weeklyRequest = { offerId: weeklyDeal.id, revision: weeklyDeal.revision, quantity: 1 };
  current = recipient;
  assert.equal((await submit('REDEEM_SHOP_OFFER', 'local:rotation:fri', weeklyRequest)).ok, false);
  time += 60_000;
  assert.equal((await submit('REDEEM_SHOP_OFFER', 'local:rotation:sat', weeklyRequest)).coinsDelta, -4);

  const localModerationListing = await submit('LIST_MARKET_ITEM', 'local:moderation:list', selection);
  assert.equal(localModerationListing.ok, true, localModerationListing.errorVi);
  const localModeratedId = localModerationListing.profile.marketListings!.find(
    (entry) => entry.itemId === exactItem && entry.status === 'open',
  )!.id;
  const moderation = { listingId: localModeratedId, reason: 'Synthetic moderation test' };
  assert.equal((await submit('MODERATE_MARKET_LISTING', 'local:moderation:deny', moderation)).ok, false);
  current = admin;
  const modResult = await submit('MODERATE_MARKET_LISTING', 'local:moderation:close', moderation);
  assert.equal(modResult.ok, true, modResult.errorVi);
  assert.ok(modResult.world.auditLogs.some((entry) => entry.detail.includes(moderation.reason)));
  assert.deepEqual(
    (await adapter.loadPlayerProfile(recipient.id)).inventoryAssets!.find(
      (asset) => asset.assetId === instance.assetId,
    ),
    instance,
  );
  assert.equal((await submit('MODERATE_MARKET_LISTING', 'local:moderation:close', moderation)).deduplicated, true);

  const adminPolicy = { revision: 0, gestureReward: 4, rewardedGesturesPerDay: 1, marketFeePercent: 12 };
  assert.equal((await submit('SET_COMMERCE_POLICY', 'local:policy:publish', adminPolicy)).ok, true);
  assert.equal((await adapter.loadSnapshot(sender.id)).world.commerceMetrics?.boundedHistory, true);
  assert.equal(
    (
      await submit('ADMIN_ASSET_ACTION', 'local:policy:seed', {
        username: sender.username!,
        itemId,
        quantity: 2,
        reason: 'Synthetic gesture-policy test',
        action: 'grant',
      })
    ).ok,
    true,
  );
  const gestureInput = { itemId, toPlayerId: recipient.id, toPlayerName: recipient.displayName };
  const firstGesture = await submit('SEND_GIFT', 'local:policy:gift1', gestureInput);
  assert.equal(firstGesture.ok, true, firstGesture.errorVi);
  assert.equal(firstGesture.coinsDelta, 4);
  assert.equal((await submit('SEND_GIFT', 'local:policy:gift2', gestureInput)).coinsDelta, 0);
  current = recipient;
  assert.equal((await adapter.loadSnapshot(recipient.id)).world.commerceMetrics, undefined);
  {
    const requested = { ...campaign, campaignId: 'local-later-gift', message: 'Lời riêng từ lịch' };
    const job = { action: 'schedule' as const, at: time + 60_000, request: requested };
    assert.equal((await submit('MANAGE_GIFT_CAMPAIGN', 'local:sched:denied', job)).ok, false);
    current = admin;
    const created = await submit('MANAGE_GIFT_CAMPAIGN', 'local:sched:save', job);
    assert.equal(created.ok, true, created.errorVi);
    assert.equal(created.profile.campaignSchedules?.[0]?.status, 'scheduled');
    assert.equal(JSON.stringify(created.profile.campaignSchedules).includes(requested.message), false);
    assert.equal(
      (await submit('MANAGE_GIFT_CAMPAIGN', 'local:sched:early', { action: 'deliver', id: requested.campaignId })).ok,
      false,
    );
    const cancelled = { ...requested, campaignId: 'local-cancelled-gift' };
    assert.equal(
      (await submit('MANAGE_GIFT_CAMPAIGN', 'local:sched:cancel-save', { ...job, request: cancelled })).ok,
      true,
    );
    assert.equal(
      (await submit('MANAGE_GIFT_CAMPAIGN', 'local:sched:cancel', { action: 'cancel', id: cancelled.campaignId })).ok,
      true,
    );
    time += 60_000;
    const shot = await adapter.loadSnapshot(sender.id);
    assert.equal(shot.profile.campaignSchedules?.find((row) => row.id === requested.campaignId)?.status, 'sent');
    await adapter.loadSnapshot(sender.id);
    current = recipient;
    const recipientAfterSchedule = await adapter.loadSnapshot(recipient.id);
    assert.equal(recipientAfterSchedule.profile.campaignSchedules, undefined);
    assert.equal(
      recipientAfterSchedule.profile.assetGifts?.filter((gift) => gift.campaignId === requested.campaignId).length,
      1,
    );
    assert.equal(
      recipientAfterSchedule.profile.assetGifts?.some((gift) => gift.campaignId === cancelled.campaignId),
      false,
    );
  }
  current = sender;
  const purchasedGift = await submit('SEND_ASSET_GIFT', 'local:instance-gift:buy', {
    source: 'shop',
    recipientId: recipient.id,
    lines: [{ itemId: 'decor-cactus-mini', quantity: 1 }],
    message: '',
    wrapping: 'classic',
  });
  assert.equal(purchasedGift.coinsDelta, -60, purchasedGift.errorVi);
  const boughtInstance = purchasedGift.profile.assetGifts!.find((gift) => gift.lines[0].purchasedAsset)?.lines[0]
    .purchasedAsset;
  assert.ok(boughtInstance);
  current = recipient;
  const deliveredInstanceGift = (await adapter.loadPlayerProfile(recipient.id)).assetGifts!.find((gift) =>
    gift.lines.some((line) => line.purchasedAsset?.assetId === boughtInstance.assetId),
  );
  assert.ok(deliveredInstanceGift);
  const claim = { giftId: deliveredInstanceGift.id, decision: 'claim' as const };
  assert.equal((await submit('SETTLE_ASSET_GIFT', 'local:instance-gift:claim', claim)).ok, true);
  assert.equal((await submit('SETTLE_ASSET_GIFT', 'local:instance-gift:claim', claim)).deduplicated, true);
  assert.equal(
    (await adapter.loadPlayerProfile(recipient.id)).inventoryAssets?.filter(
      (asset) => asset.assetId === boughtInstance.assetId,
    ).length,
    1,
  );

  current = admin;
  assert.equal(
    (
      await submit('ADMIN_ASSET_ACTION', 'local:partial:stock', {
        username: sender.id,
        action: 'grant',
        reason: 'Partial sale fixture',
        itemId,
        quantity: 3,
      })
    ).ok,
    true,
  );
  const stockBeforeListing = await quantity(sender.id);
  const partialListing = await submit('LIST_MARKET_ITEM', 'local:partial:open', {
    itemId,
    quantity: 3,
    price: 30,
    partial: true,
  });
  const partialLot = partialListing.profile.marketListings?.find((entry) => entry.partial?.originalPrice === 30);
  assert.ok(partialLot);
  current = recipient;
  const purchase = { listingId: partialLot.id, decision: 'buy' as const, purchase: { quantity: 1, revision: 1 } };
  const portion = await submit('SETTLE_MARKET_ITEM', 'local:partial:buy', purchase);
  assert.equal(portion.coinsDelta, -10, portion.errorVi);
  assert.equal(portion.profile.marketListings?.find((entry) => entry.id === partialLot.id)?.quantity, 2);
  assert.equal((await submit('SETTLE_MARKET_ITEM', 'local:partial:buy', purchase)).deduplicated, true);
  current = sender;
  assert.equal(
    (await submit('SETTLE_MARKET_ITEM', 'local:partial:cancel', { listingId: partialLot.id, decision: 'cancel' })).ok,
    true,
  );
  assert.equal(await quantity(sender.id), stockBeforeListing - 1);
});

test('mailbox status filtering keeps only the actor’s selected direction and distinguishes empty from no matches', async () => {
  let time = Date.UTC(2026, 11, 4);
  const identity = (id: string): SessionUser => ({
    id,
    username: id,
    accountType: 'employee',
    roles: ['employee'],
    displayName: id,
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 1,
  });
  const actor = identity('local-mailbox-actor');
  const peer = identity('local-mailbox-peer');
  const other = identity('local-mailbox-other');
  let current = actor;
  const storage = new Map<string, string>();
  const adapter = createLocalOfficePersistence({
    storage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value);
      },
      removeItem: (key) => {
        storage.delete(key);
      },
    },
    currentSession: () => current,
    currentActorId: () => current.id,
    clock: { now: () => time },
    findAssetGiftRecipientById: async (id) => [actor, peer, other].find((user) => user.id === id) ?? null,
  });
  const submit = <T extends keyof OfficeCommandPayloads>(type: T, key: string, payload: OfficeCommandPayloads[T]) =>
    adapter.submitCommand(
      { playerId: current.id, clientTimestamp: time, type, idempotencyKey: key, payload },
      current.id,
    );
  const send = async (from: SessionUser, to: SessionUser, key: string) => {
    current = from;
    const message = `Synthetic mailbox: ${key}`;
    const result = await submit('SEND_ASSET_GIFT', key, {
      recipientId: to.id,
      source: 'inventory',
      lines: [{ itemId: 'gift-iced-milk-coffee', quantity: 1 }],
      wrapping: 'celebration',
      message,
    });
    assert.equal(result.ok, true, result.errorVi);
    const gift = result.profile.assetGifts?.find((entry) => entry.message === message);
    assert.ok(gift);
    return gift;
  };
  const sent = await send(actor, peer, 'mail:sent');
  const received = await send(peer, actor, 'mail:received');
  const unrelated = await send(other, peer, 'mail:unrelated');

  current = actor;
  const own = (await adapter.loadPlayerProfile(actor.id)).assetGifts ?? [];
  assert.deepEqual(new Set(own.map((gift) => gift.id)), new Set([sent.id, received.id]));
  assert.ok(!own.some((gift) => gift.id === unrelated.id));
  // A mixed input must still never render an unrelated gift or an unauthenticated mailbox.
  const mixed = [...own, unrelated];
  const mailbox = (direction: 'inbox' | 'outbox', filter: 'all' | 'pending' | 'claimed' | 'expired') =>
    selectGiftMailbox(mixed, actor.id, direction, filter, time);
  assert.deepEqual(
    mailbox('inbox', 'pending').visibleGifts.map((gift) => gift.id),
    [received.id],
  );
  assert.deepEqual(
    mailbox('outbox', 'pending').visibleGifts.map((gift) => gift.id),
    [sent.id],
  );
  assert.deepEqual(mailbox('outbox', 'claimed'), { empty: false, visibleGifts: [] });
  assert.deepEqual(
    mailbox('outbox', 'all').visibleGifts.map((gift) => gift.id),
    [sent.id],
  );
  assert.deepEqual(selectGiftMailbox(mixed, other.id, 'inbox', 'all', time), { empty: true, visibleGifts: [] });
  assert.deepEqual(selectGiftMailbox(mixed, undefined, 'outbox', 'all', time), { empty: true, visibleGifts: [] });

  const claimed = await submit('SETTLE_ASSET_GIFT', 'mail:claim', { giftId: received.id, decision: 'claim' });
  assert.equal(claimed.ok, true, claimed.errorVi);
  const settled = selectGiftMailbox(claimed.profile.assetGifts ?? [], actor.id, 'inbox', 'claimed', time);
  assert.equal(settled.visibleGifts[0]?.id, received.id);
  assert.equal(settled.visibleGifts[0]?.message, received.message);
  assert.equal(settled.visibleGifts[0]?.wrapping, 'celebration');
  assert.deepEqual(settled.visibleGifts[0]?.lines, received.lines);

  time = sent.expiresAt;
  assert.deepEqual(mailbox('outbox', 'pending'), { empty: false, visibleGifts: [] });
  assert.deepEqual(
    mailbox('outbox', 'expired').visibleGifts.map((gift) => gift.id),
    [sent.id],
  );
  assert.equal(sent.status, 'pending', 'past-due presentation must not mutate the authoritative record');
});
