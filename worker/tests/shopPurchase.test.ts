import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import type { Env } from '../env';
import type { SessionUser } from '../../src/kernel/types/identity';
import { isClaimableA02Desk } from '../../src/modules/customization';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import { messageText, serverMessage } from '../../shared/multiplayer/protocol/messages';
import { WorldState, createWorldWriter, createWorldReader } from '../../shared/multiplayer/schema/WorldState';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import { WorldAuthority } from '../realtime/WorldAuthority';
import { getItemDefinition } from '../../src/modules/inventory';
import { loadCommerceMetrics } from '../database/commerceMetricsRepository';
import { loadPublicShowcases } from '../database/showcaseRepository';
import { loadWorld, loadProfile } from '../database/officeRepository';
import { parseCommandIntent } from '../services/commandIntent';
import { listCampaignSchedules } from '../database/giftCampaignScheduleRepository';
import {
  deliverScheduledGiftCampaigns,
  reconcileExpiredCommerce,
  settleExpiredCommerceHolds,
} from '../services/commerceMaintenance';
import { flushOfficeWorldOutbox, type OfficeWorldEvent } from '../services/officeWorldOutbox';
import { flushPrivateProfileOutbox } from '../services/privateProfileOutbox';
import { submitCommand, visibleWorld } from '../services/officeCommands';
import { getLocalD1Proxy } from './localD1Proxy';

test(
  'D1 commerce settles purchases, gifts and market sales exactly once with private outbox delivery',
  { timeout: 60_000 },
  async (t) => {
    const scratch = await mkdtemp(join(tmpdir(), 'xbrain-shop-smoke-'));
    t.after(() => rm(scratch, { recursive: true, force: true }));
    const applied = spawnSync(
      process.execPath,
      [
        resolve('node_modules/wrangler/bin/wrangler.js'),
        'd1',
        'migrations',
        'apply',
        'DB',
        '--local',
        '--persist-to',
        scratch,
      ],
      {
        env: {
          ...process.env,
          CI: 'true',
          WRANGLER_SEND_METRICS: 'false',
          CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false',
        },
        encoding: 'utf8',
      },
    );
    assert.equal(applied.status, 0, applied.stderr || applied.stdout);
    const proxy = await getLocalD1Proxy(scratch);
    try {
      const db = proxy.env.DB;
      const session = (id: string): SessionUser => ({
        id,
        displayName: id,
        accountType: 'employee',
        roles: ['employee'],
        avatarPresetId: 'minh',
        clothingColorId: 'sky',
        createdAt: 1,
      });
      const buyer = session('shop-buyer');
      const colleague = session('shop-colleague');
      const otherEmployee = session('shop-third');
      for (const employee of [buyer, colleague, otherEmployee]) {
        await db
          .prepare(
            `INSERT INTO employee_accounts
        (id, username, display_name, password_hash, is_admin, avatar_preset_id, clothing_color_id, created_at)
        VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
          )
          .bind(
            employee.id,
            employee.id,
            employee.id,
            'unused-test-hash',
            employee.avatarPresetId,
            employee.clothingColorId,
            employee.createdAt,
          )
          .run();
      }
      const initial = await loadProfile(db, buyer.id);
      const lines = [
        { itemId: 'gift-milk-tea', quantity: 2 },
        { itemId: 'gift-iced-milk-coffee', quantity: 2 },
      ];
      const execute = (idempotencyKey: string, type: string, payload: object, user = buyer) =>
        submitCommand(
          db,
          { user, authorityId: 'local-d1' },
          parseCommandIntent({ command: { idempotencyKey, type, payload } }, user.id),
        );

      const paid = await execute('cart:1', 'PURCHASE_CART', { lines });
      assert.equal(paid.result.ok, true);
      assert.equal(paid.result.coinsDelta, -160);
      assert.equal(paid.result.profile.walletBalance, initial.walletBalance - 160);
      const retry = await execute('cart:1', 'PURCHASE_CART', { lines: [...lines].reverse() });
      assert.equal(retry.result.deduplicated, true);
      assert.equal(retry.result.profile.walletBalance, paid.result.profile.walletBalance);
      await assert.rejects(execute('cart:1', 'PURCHASE_CART', { lines: [{ ...lines[0], quantity: 1 }] }), {
        code: 'IDEMPOTENCY_CONFLICT',
      });
      const guest: SessionUser = { ...session('guest:test'), accountType: 'guest', roles: ['guest'] };
      await assert.rejects(execute('guest:cart', 'PURCHASE_CART', { lines }, guest), { code: 'COMMAND_FORBIDDEN' });

      const saved = await execute('wishlist:1', 'SET_WISHLIST_ITEM', { itemId: lines[0].itemId, saved: true });
      assert.equal(saved.result.ok, true);
      const restored = await loadProfile(db, buyer.id);
      assert.deepEqual(restored.wishlistItemIds, [lines[0].itemId]);
      assert.equal(restored.recentShopOrders?.length, 1);
      assert.equal(restored.recentShopOrders?.[0]?.total, 160);
      assert.deepEqual(
        restored.recentShopOrders?.[0]?.lines.map(({ itemId, quantity }) => ({ itemId, quantity })),
        lines,
      );
      assert.equal((await loadProfile(db, colleague.id)).wishlistItemIds, undefined);
      assert.equal(Object.hasOwn(saved.result.world, 'wishlistItemIds'), false);
      const giftItemId = lines[0].itemId;
      const makeGift = (source: 'inventory' | 'shop') => ({
        recipientUsername: colleague.id,
        source,
        lines: [{ itemId: giftItemId, quantity: 1 }],
        message: 'Private test note',
        wrapping: 'classic',
      });
      const { recipientUsername, ...inventoryGift } = makeGift('inventory');
      const sent = await execute('gift:1', 'SEND_ASSET_GIFT', { ...inventoryGift, recipientId: colleague.id });
      assert.equal(sent.result.ok, true);
      const gift = sent.result.profile.assetGifts?.[0];
      assert.equal(gift?.status, 'pending');
      assert.equal((await loadProfile(db, otherEmployee.id)).assetGifts?.length, 0);
      assert.equal(Object.hasOwn(sent.result.world, 'assetGifts'), false);
      const toDecide = { giftId: gift!.id, decision: 'claim' };
      await assert.rejects(execute('gift:wrong', 'SETTLE_ASSET_GIFT', toDecide, otherEmployee), {
        code: 'COMMAND_REJECTED',
      });
      const claimed = await execute('gift:claim', 'SETTLE_ASSET_GIFT', toDecide, colleague);
      assert.equal(claimed.result.profile.assetGifts?.[0]?.status, 'claimed');
      assert.equal(claimed.result.profile.inventory.find((item) => item.itemId === giftItemId)?.quantity, 1);
      assert.equal((await execute('gift:claim', 'SETTLE_ASSET_GIFT', toDecide, colleague)).result.deduplicated, true);
      const boughtGift = await execute('gift:2', 'SEND_ASSET_GIFT', makeGift('shop'));
      assert.equal(boughtGift.result.coinsDelta, -45);
      const shopGift = boughtGift.result.profile.assetGifts?.find((gift) => gift.source === 'shop');
      assert.ok(shopGift);
      const declined = await execute(
        'gift:decline',
        'SETTLE_ASSET_GIFT',
        { giftId: shopGift.id, decision: 'decline' },
        colleague,
      );
      assert.equal(declined.result.coinsDelta, 0);
      const afterRefund = await loadProfile(db, buyer.id);
      assert.equal(afterRefund.walletBalance, restored.walletBalance);
      assert.equal(afterRefund.transactions.filter((row) => row.source === 'shop_gift_refund').length, 1);
      assert.equal(afterRefund.assetGifts?.find((record) => record.id === shopGift.id)?.status, 'declined');
      const posted = await execute('market:list', 'LIST_MARKET_ITEM', { itemId: giftItemId, quantity: 1, price: 40 });
      const listing = posted.result.profile.marketListings?.[0];
      assert.equal(listing?.status, 'open');
      const beforeMarketBuyer = await loadProfile(db, otherEmployee.id);
      const order = { listingId: listing!.id, decision: 'buy' };
      const sale = await execute('market:purchase', 'SETTLE_MARKET_ITEM', order, otherEmployee);
      assert.equal(sale.result.profile.walletBalance, beforeMarketBuyer.walletBalance - 40);
      assert.equal(sale.result.profile.inventory.find((item) => item.itemId === giftItemId)?.quantity, 1);
      const marketSeller = await loadProfile(db, buyer.id);
      assert.equal(marketSeller.walletBalance, afterRefund.walletBalance + 38);
      assert.equal(marketSeller.marketListings?.find((entry) => entry.id === listing?.id)?.status, 'sold');
      assert.equal(
        (await execute('market:purchase', 'SETTLE_MARKET_ITEM', order, otherEmployee)).result.deduplicated,
        true,
      );
      assert.equal((await loadProfile(db, buyer.id)).walletBalance, afterRefund.walletBalance + 38);

      const forExpiry = await execute(
        'market:expiry-list',
        'LIST_MARKET_ITEM',
        { itemId: giftItemId, quantity: 1, price: 40 },
        otherEmployee,
      );
      const expiring = forExpiry.result.profile.marketListings?.find(
        (entry) => entry.sellerId === otherEmployee.id && entry.status === 'open',
      );
      assert.ok(expiring);
      await db
        .prepare('UPDATE marketplace_listings SET created_at = ?, expires_at = ? WHERE listing_id = ?')
        .bind(1, 2, expiring.id)
        .run();
      await settleExpiredCommerceHolds(db);
      await settleExpiredCommerceHolds(db);
      const afterExpiry = await loadProfile(db, otherEmployee.id);
      assert.equal(afterExpiry.inventory.find((item) => item.itemId === giftItemId)?.quantity, 1);
      assert.equal(afterExpiry.marketListings?.find((entry) => entry.id === expiring.id)?.status, 'expired');
      const beforeTrader = await loadProfile(db, otherEmployee.id);
      const beforePartner = await loadProfile(db, colleague.id);
      const received = 'gift-iced-milk-coffee';
      const quotedTrade = await execute(
        'trade:offer',
        'SEND_ASSET_GIFT',
        {
          recipientUsername: colleague.id,
          source: 'inventory',
          wrapping: 'classic',
          message: '',
          lines: [{ itemId: giftItemId, quantity: 1 }],
          trade: { requested: [{ itemId: received, quantity: 1 }], offerCoins: 11, requestCoins: 7 },
        },
        otherEmployee,
      );
      assert.equal(quotedTrade.result.profile.walletBalance, beforeTrader.walletBalance - 11);
      const offer = quotedTrade.result.profile.assetGifts?.find((gift) => gift.trade);
      assert.ok(offer);
      const trade = await execute(
        'trade:accepted',
        'SETTLE_ASSET_GIFT',
        { giftId: offer.id, decision: 'claim' },
        colleague,
      );
      assert.equal(trade.result.profile.walletBalance, beforePartner.walletBalance + 4);
      const traderFinal = await loadProfile(db, otherEmployee.id);
      assert.equal(traderFinal.walletBalance, beforeTrader.walletBalance - 4);
      assert.equal(
        traderFinal.inventory.find((item) => item.itemId === received)?.quantity,
        (beforeTrader.inventory.find((item) => item.itemId === received)?.quantity ?? 0) + 1,
      );
      assert.equal(traderFinal.assetGifts?.find((gift) => gift.id === offer.id)?.trade?.requested[0]?.itemId, received);
      const delivered: Array<{ id: string; revision: number }> = [];
      await flushPrivateProfileOutbox(db, async (id, revision) => {
        delivered.push({ id, revision });
      });
      assert.deepEqual(new Set(delivered.map(({ id }) => id)), new Set([buyer.id, colleague.id, otherEmployee.id]));
      assert.equal(delivered.length, 3);
      assert.ok(delivered.every(({ revision }) => revision > 0));
      const stillQueued = await db
        .prepare('SELECT count(*) AS total FROM private_profile_outbox')
        .first<number>('total');
      assert.equal(stillQueued, 0);
      const cactus = 'decor-cactus-mini';
      const ownedCactus = (await loadProfile(db, buyer.id)).inventoryAssets?.find((entry) => entry.itemId === cactus);
      assert.equal(ownedCactus?.kind, 'instance');
      const game = new WorldState();
      const authority = new WorldAuthority(db, game);
      await authority.load();
      const playerAtOrigin = (user: SessionUser): NetworkPlayerSnapshot => ({
        id: user.id,
        nickname: user.displayName,
        avatarPresetId: user.avatarPresetId,
        clothingColorId: user.clothingColorId,
        x: 0,
        y: 0,
        z: 0,
        rotationY: 0,
        sittingChairId: null,
        emote: null,
      });
      const position = playerAtOrigin(buyer);
      assert.equal((await authority.apply(buyer, position, 'drop-cactus', { type: 'drop', itemId: cactus })).ok, true);
      const hold = await db
        .prepare('SELECT entity_id, asset_id FROM multiplayer_asset_holds WHERE owner_id = ?')
        .bind(buyer.id)
        .first<{ entity_id: string; asset_id: string }>();
      assert.equal(hold?.asset_id, ownedCactus?.assetId);
      assert.equal(
        (await loadProfile(db, buyer.id)).inventoryAssets?.some((entry) => entry.assetId === hold?.asset_id),
        false,
      );
      assert.equal(
        (await authority.apply(colleague, position, 'mismatched-pickup', { type: 'pickup', entityId: hold!.entity_id }))
          .error,
        'WORLD_FORBIDDEN',
      );
      assert.equal(
        (
          await authority.apply(colleague, playerAtOrigin(colleague), 'wrong-pickup', {
            type: 'pickup',
            entityId: hold!.entity_id,
          })
        ).error,
        'ITEM_NOT_OWNED',
      );
      assert.equal(
        (await authority.apply(buyer, position, 'pickup-cactus', { type: 'pickup', entityId: hold!.entity_id })).ok,
        true,
      );
      const recovered = (await loadProfile(db, buyer.id)).inventoryAssets?.find((entry) => entry.itemId === cactus);
      assert.deepEqual(recovered, ownedCactus);
      assert.equal(await db.prepare('SELECT count(*) AS count FROM multiplayer_asset_holds').first('count'), 0);
      const boughtDeco = await execute('deco:pink', 'PURCHASE_ITEM', { itemId: 'decor-cactus-pink' });
      const pink = boughtDeco.result.profile.inventoryAssets?.find((asset) => asset.itemId === 'decor-cactus-pink');
      assert.ok(pink);
      const recycled = await execute('recycle:pink', 'RECYCLE_ASSET', { assetId: pink.assetId, expectedLevel: 0 });
      assert.equal(
        recycled.result.profile.inventoryAssets?.some((asset) => asset.assetId === pink.assetId),
        false,
      );
      const enhanced = await execute('upgrade:cactus', 'ENHANCE_ASSET', {
        assetId: recovered!.assetId,
        expectedLevel: 0,
      });
      assert.equal(enhanced.result.coinsDelta, -20);
      assert.equal(
        (await loadProfile(db, buyer.id)).inventoryAssets?.find((asset) => asset.assetId === recovered!.assetId)
          ?.enhancement,
        1,
      );
      const inspect = { username: colleague.id, reason: 'Kiểm tra tài sản thử nghiệm', action: 'inspect' };
      await assert.rejects(execute('admin:deny', 'ADMIN_ASSET_ACTION', inspect, colleague), {
        code: 'COMMAND_FORBIDDEN',
      });
      const offerInput = {
        itemId: giftItemId,
        section: 'featured',
        unitPrice: 7,
        stockLimit: 3,
        perBuyerLimit: 2,
        startsInMinutes: 0,
        lastsMinutes: 10,
      };
      await assert.rejects(execute('offer:denied', 'PUBLISH_SHOP_OFFER', offerInput, colleague), {
        code: 'COMMAND_FORBIDDEN',
      });
      const adminSession: SessionUser = { ...buyer, roles: ['employee', 'admin'] };
      const given = await execute(
        'admin:grant',
        'ADMIN_ASSET_ACTION',
        { ...inspect, action: 'grant', itemId: 'pet-cat-tabby', quantity: 1 },
        adminSession,
      );
      assert.equal(given.result.ok, true);
      const checked = await execute('admin:inspect', 'ADMIN_ASSET_ACTION', inspect, adminSession);
      assert.ok(checked.result.meta?.assetInspection);
      const grantedAsset = (await loadProfile(db, colleague.id)).inventoryAssets?.find(
        (asset) => asset.itemId === 'pet-cat-tabby',
      );
      assert.equal(grantedAsset?.source, 'admin');
      assert.equal(
        (
          await execute(
            'admin:revoke',
            'ADMIN_ASSET_ACTION',
            { ...inspect, action: 'revoke', assetId: grantedAsset!.assetId },
            adminSession,
          )
        ).result.ok,
        true,
      );
      assert.equal(
        (await loadProfile(db, colleague.id)).inventoryAssets?.some((asset) => asset.assetId === grantedAsset!.assetId),
        false,
      );
      const created = await execute('offer:publish', 'PUBLISH_SHOP_OFFER', offerInput, adminSession);
      const promotion = created.result.profile.shopOffers?.[0];
      assert.ok(promotion && promotion.active);
      const sheet = { offerId: promotion.id, revision: promotion.revision, quantity: 2 };
      const redemption = await execute('offer:buy', 'REDEEM_SHOP_OFFER', sheet, colleague);
      assert.equal(redemption.result.coinsDelta, -14);
      assert.equal((await execute('offer:buy', 'REDEEM_SHOP_OFFER', sheet, colleague)).result.deduplicated, true);
      await assert.rejects(execute('offer:limit', 'REDEEM_SHOP_OFFER', { ...sheet, quantity: 1 }, colleague), {
        code: 'COMMAND_REJECTED',
      });
      const competing = await Promise.allSettled([
        execute('offer:last-a', 'REDEEM_SHOP_OFFER', { ...sheet, quantity: 1 }, otherEmployee),
        execute('offer:last-b', 'REDEEM_SHOP_OFFER', { ...sheet, quantity: 1 }, adminSession),
      ]);
      assert.equal(competing.filter((entry) => entry.status === 'fulfilled').length, 1);
      assert.equal((await loadProfile(db, buyer.id)).shopOffers?.find((row) => row.id === promotion.id)?.sold, 3);
      const closed = await execute(
        'offer:close',
        'CLOSE_SHOP_OFFER',
        { offerId: promotion.id, revision: promotion.revision },
        adminSession,
      );
      assert.equal(closed.result.profile.shopOffers?.find((row) => row.id === promotion.id)?.active, false);
      const future = await execute(
        'offer:future',
        'PUBLISH_SHOP_OFFER',
        { ...offerInput, startsInMinutes: 5 },
        adminSession,
      );
      const scheduled = future.result.profile.shopOffers?.find((candidate) => candidate.id !== promotion.id);
      assert.ok(scheduled);
      await assert.rejects(
        execute('offer:early', 'REDEEM_SHOP_OFFER', { offerId: scheduled.id, revision: 1, quantity: 1 }, colleague),
        { code: 'COMMAND_REJECTED' },
      );
      const bundleInput = {
        ...offerInput,
        unitPrice: 14,
        bundleLines: [
          { itemId: giftItemId, quantity: 11, unitPrice: 1 },
          { itemId: lines[1].itemId, quantity: 1, unitPrice: 3 },
        ],
      };
      await assert.rejects(
        execute('bundle:bad-price', 'PUBLISH_SHOP_OFFER', { ...bundleInput, unitPrice: 13 }, adminSession),
        { code: 'COMMAND_REJECTED' },
      );
      const bundlePublish = await execute('bundle:publish', 'PUBLISH_SHOP_OFFER', bundleInput, adminSession);
      const bundle = bundlePublish.result.profile.shopOffers?.find((offer) => offer.bundleLines);
      assert.ok(bundle);
      const bundleQuote = { offerId: bundle.id, revision: bundle.revision, quantity: 1 };
      const beforeBundle = await loadProfile(db, colleague.id);
      assert.deepEqual(
        beforeBundle.shopOffers?.find((entry) => entry.id === bundle.id)?.bundleLines,
        bundleInput.bundleLines,
      );
      await assert.rejects(
        execute('bundle:overflow', 'REDEEM_SHOP_OFFER', { ...bundleQuote, quantity: 2 }, colleague),
        { code: 'COMMAND_REJECTED' },
      );
      const unchanged = await loadProfile(db, colleague.id);
      assert.equal(unchanged.walletBalance, beforeBundle.walletBalance);
      assert.deepEqual(unchanged.inventory, beforeBundle.inventory);
      assert.equal(unchanged.shopOffers?.find((entry) => entry.id === bundle.id)?.sold, 0);
      const bundlePurchase = await execute('bundle:buy', 'REDEEM_SHOP_OFFER', bundleQuote, colleague);
      assert.equal(bundlePurchase.result.coinsDelta, -14);
      assert.equal(
        (await execute('bundle:buy', 'REDEEM_SHOP_OFFER', bundleQuote, colleague)).result.deduplicated,
        true,
      );
      const edit = {
        ...bundleInput,
        edit: { offerId: bundle.id, revision: bundle.revision },
        unitPrice: 15,
        bundleLines: [bundleInput.bundleLines[0], { ...bundleInput.bundleLines[1], unitPrice: 4 }],
      };
      await assert.rejects(execute('bundle:edit-denied', 'PUBLISH_SHOP_OFFER', edit, colleague), {
        code: 'COMMAND_FORBIDDEN',
      });
      assert.equal((await execute('bundle:edit', 'PUBLISH_SHOP_OFFER', edit, adminSession)).result.ok, true);
      await assert.rejects(execute('bundle:stale-edit', 'PUBLISH_SHOP_OFFER', edit, adminSession), {
        code: 'COMMAND_REJECTED',
      });
      await assert.rejects(execute('bundle:stale-buy', 'REDEEM_SHOP_OFFER', bundleQuote, colleague), {
        code: 'COMMAND_REJECTED',
      });
      const fresh = { ...bundleQuote, revision: bundle.revision + 1 };
      assert.equal((await execute('bundle:new-buy', 'REDEEM_SHOP_OFFER', fresh, colleague)).result.coinsDelta, -15);
      await assert.rejects(execute('bundle:limit', 'REDEEM_SHOP_OFFER', fresh, colleague), {
        code: 'COMMAND_REJECTED',
      });
      const afterBundle = await loadProfile(db, colleague.id);
      assert.equal(afterBundle.walletBalance, beforeBundle.walletBalance - 29);
      assert.deepEqual(
        afterBundle.recentShopOrders?.slice(0, 2).map((order) => order.total),
        [15, 14],
      );
      assert.deepEqual(
        afterBundle.recentShopOrders?.[0].lines.map(({ itemId, quantity, unitPrice }) => ({
          itemId,
          quantity,
          unitPrice,
        })),
        edit.bundleLines,
      );
      assert.equal(afterBundle.shopOffers?.find((entry) => entry.id === bundle.id)?.sold, 2);
      const definition = {
        itemId: 'gift-wsl-test-mocha',
        templateId: 'gift-iced-milk-coffee',
        expectedVersion: 0,
        nameVi: 'Mocha mới',
        descriptionVi: 'Vật phẩm thử nghiệm.',
        rank: 'SS',
        primary: '#755533',
        secondary: '#eeeeee',
        accent: '#dd9900',
        price: 2,
        shop: true,
        retired: false,
      };
      await assert.rejects(execute('catalog:denied', 'PUBLISH_CATALOG_ITEM', definition, colleague), {
        code: 'COMMAND_FORBIDDEN',
      });
      assert.equal((await execute('catalog:new', 'PUBLISH_CATALOG_ITEM', definition, adminSession)).result.ok, true);
      assert.equal(
        (await execute('catalog:buy1', 'PURCHASE_ITEM', { itemId: definition.itemId }, colleague)).result.coinsDelta,
        -2,
      );
      const updated = { ...definition, expectedVersion: 1, price: 3, nameVi: 'Mocha đổi tên' };
      assert.equal((await execute('catalog:update', 'PUBLISH_CATALOG_ITEM', updated, adminSession)).result.ok, true);
      assert.equal((await execute('catalog:stale', 'PUBLISH_CATALOG_ITEM', updated, adminSession)).result.ok, false);
      const staleQuote = { itemId: definition.itemId, expectedUnitPrice: 2 };
      const quoteBalance = (await loadProfile(db, colleague.id)).walletBalance;
      assert.equal((await execute('catalog:stale-single', 'PURCHASE_ITEM', staleQuote, colleague)).result.ok, false);
      assert.equal(
        (await execute('catalog:stale-cart', 'PURCHASE_CART', { lines: [{ ...staleQuote, quantity: 1 }] }, colleague))
          .result.ok,
        false,
      );
      await assert.rejects(
        execute(
          'catalog:stale-gift',
          'SEND_ASSET_GIFT',
          {
            source: 'shop',
            lines: [{ ...staleQuote, quantity: 1 }],
            recipientUsername: otherEmployee.id,
            message: '',
            wrapping: 'classic',
          },
          colleague,
        ),
        { code: 'COMMAND_REJECTED' },
      );
      assert.equal((await loadProfile(db, colleague.id)).walletBalance, quoteBalance);
      assert.equal(
        (await execute('catalog:buy2', 'PURCHASE_ITEM', { itemId: definition.itemId, expectedUnitPrice: 3 }, colleague))
          .result.coinsDelta,
        -3,
      );
      const retired = { ...updated, expectedVersion: 2, retired: true };
      assert.equal((await execute('catalog:retire', 'PUBLISH_CATALOG_ITEM', retired, adminSession)).result.ok, true);
      assert.equal(
        (await execute('catalog:buy3', 'PURCHASE_ITEM', { itemId: definition.itemId }, colleague)).result.ok,
        false,
      );
      const revisionHistory = (await loadWorld(db)).world.catalogRevisions!;
      assert.deepEqual(
        revisionHistory.map((row) => [row.version, row.price, row.retired]),
        [
          [1, 2, false],
          [2, 3, false],
          [3, 3, true],
        ],
      );
      const ownedAfterRetirement = (await loadProfile(db, colleague.id)).inventoryAssets!.filter(
        (asset) => asset.itemId === definition.itemId,
      );
      assert.deepEqual(
        ownedAfterRetirement.map((asset) => [asset.definitionVersion, asset.quantity]),
        [
          [1, 1],
          [2, 1],
        ],
      );
      const campaign = {
        campaignId: 'december-team',
        usernames: [colleague.id, otherEmployee.id],
        itemId: giftItemId,
        quantity: 2,
        message: 'Chỉ người nhận thấy.',
        wrapping: 'celebration',
      };
      await assert.rejects(execute('campaign:denied', 'LAUNCH_GIFT_CAMPAIGN', campaign, colleague), {
        code: 'COMMAND_FORBIDDEN',
      });
      const adminBeforeCampaign = await loadProfile(db, adminSession.id);
      const chosenBeforeCampaign = await loadProfile(db, colleague.id);
      await assert.rejects(
        execute(
          'campaign:bad',
          'LAUNCH_GIFT_CAMPAIGN',
          { ...campaign, usernames: [colleague.id, 'not-an-employee'] },
          adminSession,
        ),
        { code: 'COMMAND_REJECTED' },
      );
      assert.equal(
        (await loadProfile(db, colleague.id)).assetGifts?.some((gift) => gift.campaignId === campaign.campaignId),
        false,
      );
      const launched = await execute('campaign:launch', 'LAUNCH_GIFT_CAMPAIGN', campaign, adminSession);
      assert.equal(launched.result.ok, true);
      assert.equal(launched.result.profile.walletBalance, adminBeforeCampaign.walletBalance);
      assert.equal(
        (await execute('campaign:launch', 'LAUNCH_GIFT_CAMPAIGN', campaign, adminSession)).result.deduplicated,
        true,
      );
      await assert.rejects(execute('campaign:duplicate', 'LAUNCH_GIFT_CAMPAIGN', campaign, adminSession), {
        code: 'COMMAND_REJECTED',
      });
      const campaignGifts = (await loadProfile(db, colleague.id)).assetGifts?.filter(
        (gift) => gift.campaignId === campaign.campaignId,
      );
      assert.equal(campaignGifts?.length, 1);
      assert.equal(campaignGifts?.[0]?.message, campaign.message);
      const claimCampaign = { giftId: campaignGifts![0].id, decision: 'claim' };
      await assert.rejects(execute('campaign:outsider', 'SETTLE_ASSET_GIFT', claimCampaign, otherEmployee), {
        code: 'COMMAND_REJECTED',
      });
      const claimedCampaign = await execute('campaign:claim', 'SETTLE_ASSET_GIFT', claimCampaign, colleague);
      assert.equal(claimedCampaign.result.profile.walletBalance, chosenBeforeCampaign.walletBalance);
      const inventoryCount = (profile: typeof chosenBeforeCampaign) =>
        profile.inventory.find((entry) => entry.itemId === giftItemId)?.quantity ?? 0;
      assert.equal(inventoryCount(claimedCampaign.result.profile), inventoryCount(chosenBeforeCampaign) + 2);
      assert.equal(
        (await execute('campaign:claim', 'SETTLE_ASSET_GIFT', claimCampaign, colleague)).result.deduplicated,
        true,
      );
      assert.equal(
        (await loadProfile(db, colleague.id)).assetGifts?.find((gift) => gift.id === campaignGifts![0].id)?.status,
        'claimed',
      );
      const exactItem = 'decor-cactus-pink';
      const otherExactItem = 'decor-bonsai-maple';
      const seedAsset = (key: string, username: string, itemId: string) =>
        execute(
          key,
          'ADMIN_ASSET_ACTION',
          { username, itemId, quantity: 1, reason: 'Synthetic exact-asset test', action: 'grant' },
          adminSession,
        );
      assert.equal((await seedAsset('exact:seed', colleague.id, exactItem)).result.ok, true);
      assert.equal((await seedAsset('exact:material', colleague.id, 'material-polishing-kit')).result.ok, true);
      assert.equal((await seedAsset('exact:peer-seed', otherEmployee.id, otherExactItem)).result.ok, true);
      let exactStock = await loadProfile(db, colleague.id);
      const assetId = exactStock.inventoryAssets!.find(
        (asset) => asset.itemId === exactItem && asset.source === 'admin',
      )!.assetId;
      assert.equal(
        (await execute('exact:enhance', 'ENHANCE_ASSET', { assetId, expectedLevel: 0 }, colleague)).result.ok,
        true,
      );
      exactStock = await loadProfile(db, colleague.id);
      const originalInstance = exactStock.inventoryAssets!.find((asset) => asset.assetId === assetId)!;
      assert.equal(originalInstance.enhancement, 1);
      const show = { assetIds: [assetId], badgeId: null, visible: false };
      assert.equal(
        (await execute('showcase:nonowner', 'SET_COLLECTION_SHOWCASE', { ...show, visible: true }, otherEmployee))
          .result.ok,
        false,
      );
      assert.equal((await execute('showcase:private', 'SET_COLLECTION_SHOWCASE', show, colleague)).result.ok, true);
      assert.equal(
        (await loadPublicShowcases(db)).some((card) => card.playerId === colleague.id),
        false,
      );
      assert.equal(
        (await execute('showcase:public', 'SET_COLLECTION_SHOWCASE', { ...show, visible: true }, colleague)).result.ok,
        true,
      );
      const publicCard = (await loadPublicShowcases(db)).find((card) => card.playerId === colleague.id);
      assert.deepEqual(publicCard?.items, [{ itemId: exactItem, enhancement: 1 }]);
      assert.equal(JSON.stringify(publicCard).includes(assetId), false);
      const choice = { itemId: exactItem, quantity: 1, instance: { assetId, expectedLevel: 1 } };
      const makeExactGift = (user = otherEmployee) => ({
        recipientUsername: user.id,
        source: 'inventory',
        lines: [choice],
        message: 'Một bản thể',
        wrapping: 'classic',
      });
      await execute('exact:protect', 'SET_ITEM_PROTECTION', { itemId: exactItem, protected: true }, colleague);
      await assert.rejects(execute('exact:protected', 'SEND_ASSET_GIFT', makeExactGift(), colleague), {
        code: 'COMMAND_REJECTED',
      });
      await execute('exact:unprotect', 'SET_ITEM_PROTECTION', { itemId: exactItem, protected: false }, colleague);
      await assert.rejects(
        execute(
          'exact:stale',
          'LIST_MARKET_ITEM',
          { ...choice, instance: { assetId, expectedLevel: 0 }, price: 2 },
          colleague,
        ),
        { code: 'COMMAND_REJECTED' },
      );
      const createdExactGift = await execute('exact:gift', 'SEND_ASSET_GIFT', makeExactGift(), colleague);
      const pendingExactGift = createdExactGift.result.profile.assetGifts!.find((gift) =>
        gift.lines.some((line) => line.heldAsset?.assetId === assetId),
      )!;
      assert.deepEqual(pendingExactGift.lines[0].heldAsset, originalInstance);
      assert.equal(
        (await loadPublicShowcases(db)).some((card) => card.playerId === colleague.id),
        false,
      );
      await assert.rejects(execute('exact:double-hold', 'LIST_MARKET_ITEM', { ...choice, price: 2 }, colleague), {
        code: 'COMMAND_REJECTED',
      });
      await execute(
        'exact:gift-claim',
        'SETTLE_ASSET_GIFT',
        { giftId: pendingExactGift.id, decision: 'claim' },
        otherEmployee,
      );
      assert.deepEqual(
        (await loadProfile(db, otherEmployee.id)).inventoryAssets!.find((asset) => asset.assetId === assetId),
        originalInstance,
      );
      const makeListing = (key: string) => execute(key, 'LIST_MARKET_ITEM', { ...choice, price: 2 }, otherEmployee);
      const firstListing = (await makeListing('exact:market')).result.profile.marketListings!.find(
        (entry) => entry.itemId === exactItem,
      )!;
      assert.equal(firstListing.enhancement, 1);
      assert.equal(firstListing.heldAsset == null, true);
      await execute(
        'exact:cancel',
        'SETTLE_MARKET_ITEM',
        { listingId: firstListing.id, decision: 'cancel' },
        otherEmployee,
      );
      assert.deepEqual(
        (await loadProfile(db, otherEmployee.id)).inventoryAssets!.find((asset) => asset.assetId === assetId),
        originalInstance,
      );
      const nextListing = (await makeListing('exact:relist')).result.profile.marketListings!.find(
        (entry) => entry.itemId === exactItem && entry.status === 'open',
      )!;
      await execute('exact:buy', 'SETTLE_MARKET_ITEM', { listingId: nextListing.id, decision: 'buy' }, colleague);
      assert.deepEqual(
        (await loadProfile(db, colleague.id)).inventoryAssets!.find((asset) => asset.assetId === assetId),
        originalInstance,
      );
      const peerInstance = (await loadProfile(db, otherEmployee.id)).inventoryAssets!.find(
        (asset) => asset.itemId === otherExactItem && asset.source === 'admin',
      )!;
      const preciseRequest = {
        itemId: peerInstance.itemId,
        quantity: 1,
        instance: { assetId: peerInstance.assetId, expectedLevel: peerInstance.enhancement },
      };
      const exactTrade = await execute(
        'exact:trade',
        'SEND_ASSET_GIFT',
        { ...makeExactGift(), trade: { requested: [preciseRequest], offerCoins: 0, requestCoins: 0 } },
        colleague,
      );
      const exactTradeId = exactTrade.result.profile.assetGifts!.find((entry) =>
        entry.trade?.requested.some((line) => line.instance?.assetId === peerInstance.assetId),
      )!.id;
      const closeExactTrade = { giftId: exactTradeId, decision: 'claim' };
      await execute(
        'exact:peer-protect',
        'SET_ITEM_PROTECTION',
        { itemId: otherExactItem, protected: true },
        otherEmployee,
      );
      await assert.rejects(execute('exact:trade-protected', 'SETTLE_ASSET_GIFT', closeExactTrade, otherEmployee), {
        code: 'COMMAND_REJECTED',
      });
      assert.deepEqual(
        (await loadProfile(db, otherEmployee.id)).inventoryAssets!.find(
          (asset) => asset.assetId === peerInstance.assetId,
        ),
        peerInstance,
      );
      await execute(
        'exact:peer-unprotect',
        'SET_ITEM_PROTECTION',
        { itemId: otherExactItem, protected: false },
        otherEmployee,
      );
      assert.equal(
        (await execute('exact:trade-claim', 'SETTLE_ASSET_GIFT', closeExactTrade, otherEmployee)).result.ok,
        true,
      );
      assert.deepEqual(
        (await loadProfile(db, otherEmployee.id)).inventoryAssets!.find((asset) => asset.assetId === assetId),
        originalInstance,
      );
      assert.deepEqual(
        (await loadProfile(db, colleague.id)).inventoryAssets!.find((asset) => asset.assetId === peerInstance.assetId),
        peerInstance,
      );
      assert.equal(
        (await execute('exact:trade-claim', 'SETTLE_ASSET_GIFT', closeExactTrade, otherEmployee)).result.deduplicated,
        true,
      );
      for (const [i, itemId] of ['decor-cactus-mini', 'decor-bonsai-zen', 'decor-monstera-mini'].entries()) {
        assert.equal((await seedAsset(`blueprint:seed:${i}`, otherEmployee.id, itemId)).result.ok, true);
      }
      const craftingBefore = await loadProfile(db, otherEmployee.id);
      const bonsai = craftingBefore.inventoryAssets!.find(
        (asset) => asset.itemId === 'decor-bonsai-zen' && asset.source === 'admin',
      )!;
      const blueprintCraft = {
        recipeId: 'maple-bonsai-blueprint',
        revision: 1,
        instance: { assetId: bonsai.assetId, expectedLevel: 0 },
      };
      assert.equal((await execute('blueprint:locked', 'CRAFT_ITEM', blueprintCraft, otherEmployee)).result.ok, false);
      assert.equal(
        (await execute('blueprint:unlock', 'CLAIM_COLLECTION_REWARD', { collectionId: 'desk-garden' }, otherEmployee))
          .result.ok,
        true,
      );
      assert.equal(
        (await execute('blueprint:locked-old', 'CRAFT_ITEM', { ...blueprintCraft, revision: 2 }, otherEmployee)).result
          .ok,
        false,
      );
      for (const i of [0, 1])
        assert.equal(
          (await seedAsset(`blueprint:polish:${i}`, otherEmployee.id, 'material-polishing-kit')).result.ok,
          true,
        );
      await execute(
        'blueprint:protect',
        'SET_ITEM_PROTECTION',
        { itemId: bonsai.itemId, protected: true },
        otherEmployee,
      );
      const readyToCraft = await loadProfile(db, otherEmployee.id);
      assert.equal(
        (await execute('blueprint:protected', 'CRAFT_ITEM', blueprintCraft, otherEmployee)).result.ok,
        false,
      );
      const protectedCraft = await loadProfile(db, otherEmployee.id);
      assert.deepEqual(protectedCraft.inventory, readyToCraft.inventory);
      assert.equal(protectedCraft.walletBalance, readyToCraft.walletBalance);
      await execute(
        'blueprint:unprotect',
        'SET_ITEM_PROTECTION',
        { itemId: bonsai.itemId, protected: false },
        otherEmployee,
      );
      const freshCraft = await execute('blueprint:craft', 'CRAFT_ITEM', blueprintCraft, otherEmployee);
      assert.equal(freshCraft.result.ok, true, freshCraft.result.errorVi);
      assert.equal(freshCraft.result.coinsDelta, -30);
      assert.ok(
        freshCraft.result.profile.inventoryAssets!.some(
          (asset) => asset.itemId === 'decor-bonsai-maple' && asset.source === 'craft',
        ),
      );
      assert.equal(
        freshCraft.result.profile.inventoryAssets!.some((asset) => asset.assetId === bonsai.assetId),
        false,
      );
      assert.equal(
        (await execute('blueprint:craft', 'CRAFT_ITEM', blueprintCraft, otherEmployee)).result.deduplicated,
        true,
      );
      const offerGiftBundle = {
        ...offerInput,
        unitPrice: 4,
        stockLimit: 1,
        perBuyerLimit: 1,
        bundleLines: [
          { itemId: giftItemId, quantity: 1, unitPrice: 1 },
          { itemId: 'decor-robot-gold', quantity: 1, unitPrice: 3 },
        ],
      };
      const preparedGiftBundle = await execute(
        'offer-gift:publish',
        'PUBLISH_SHOP_OFFER',
        offerGiftBundle,
        adminSession,
      );
      const giftOffer = preparedGiftBundle.result.profile.shopOffers!.find((offer) =>
        offer.bundleLines?.some((line) => line.itemId === 'decor-robot-gold'),
      )!;
      const giftInput = {
        offerId: giftOffer.id,
        revision: giftOffer.revision,
        quantity: 1,
        recipientUsername: otherEmployee.id,
        message: 'Gói quà riêng',
        wrapping: 'classic',
        recognition: 'teamwork',
      };
      const giftBuyerBefore = await loadProfile(db, colleague.id);
      await assert.rejects(
        execute(
          'offer-gift:no-user',
          'SEND_OFFER_GIFT',
          { ...giftInput, recipientUsername: 'missing-account' },
          colleague,
        ),
        { code: 'COMMAND_REJECTED' },
      );
      assert.equal((await loadProfile(db, colleague.id)).walletBalance, giftBuyerBefore.walletBalance);
      const bundleGiftPurchase = await execute('offer-gift:buy', 'SEND_OFFER_GIFT', giftInput, colleague);
      assert.equal(bundleGiftPurchase.result.coinsDelta, -4);
      assert.equal(
        (await execute('offer-gift:buy', 'SEND_OFFER_GIFT', giftInput, colleague)).result.deduplicated,
        true,
      );
      const offerGift = bundleGiftPurchase.result.profile.assetGifts!.find(
        (entry) => entry.shopOffer?.id === giftOffer.id,
      )!;
      assert.equal(
        offerGift.lines.find((line) => line.itemId === 'decor-robot-gold')?.purchasedAsset?.kind,
        'instance',
      );
      assert.equal(
        (await loadProfile(db, buyer.id)).assetGifts!.some((entry) => entry.id === offerGift.id),
        false,
      );
      await assert.rejects(
        execute(
          'offer-gift:out-of-stock',
          'REDEEM_SHOP_OFFER',
          { offerId: giftOffer.id, revision: giftOffer.revision, quantity: 1 },
          otherEmployee,
        ),
        { code: 'COMMAND_REJECTED' },
      );
      const newTerms = {
        ...offerGiftBundle,
        unitPrice: 7,
        bundleLines: [offerGiftBundle.bundleLines[0], { ...offerGiftBundle.bundleLines[1], unitPrice: 6 }],
        edit: { offerId: giftOffer.id, revision: giftOffer.revision },
      };
      assert.equal((await execute('offer-gift:reprice', 'PUBLISH_SHOP_OFFER', newTerms, adminSession)).result.ok, true);
      const declineOfferGift = { giftId: offerGift.id, decision: 'decline' };
      assert.equal(
        (await execute('offer-gift:decline', 'SETTLE_ASSET_GIFT', declineOfferGift, otherEmployee)).result.ok,
        true,
      );
      assert.equal(
        (await execute('offer-gift:decline', 'SETTLE_ASSET_GIFT', declineOfferGift, otherEmployee)).result.deduplicated,
        true,
      );
      const afterGiftRefund = await loadProfile(db, colleague.id);
      assert.equal(afterGiftRefund.walletBalance, giftBuyerBefore.walletBalance);
      assert.equal(afterGiftRefund.shopOffers?.find((row) => row.id === giftOffer.id)?.sold, 0);
      await assert.rejects(execute('offer-gift:stale-buy', 'SEND_OFFER_GIFT', giftInput, colleague), {
        code: 'COMMAND_REJECTED',
      });
      const repricedGift = await execute(
        'offer-gift:again',
        'SEND_OFFER_GIFT',
        { ...giftInput, revision: giftOffer.revision + 1 },
        colleague,
      );
      assert.equal(repricedGift.result.coinsDelta, -7);
      const currentGift = repricedGift.result.profile.assetGifts!.find(
        (entry) => entry.shopOffer?.id === giftOffer.id && entry.status === 'pending',
      )!;
      const currentAsset = currentGift.lines.find((line) => line.purchasedAsset)!.purchasedAsset!;
      const claimedOfferGift = await execute(
        'offer-gift:claim',
        'SETTLE_ASSET_GIFT',
        { giftId: currentGift.id, decision: 'claim' },
        otherEmployee,
      );
      assert.equal(claimedOfferGift.result.ok, true);
      assert.deepEqual(
        (await loadProfile(db, otherEmployee.id)).inventoryAssets!.find(
          (asset) => asset.assetId === currentAsset.assetId,
        ),
        currentAsset,
      );
      assert.equal((await loadProfile(db, colleague.id)).shopOffers?.find((row) => row.id === giftOffer.id)?.sold, 1);
      const gatedEvent = (await loadWorld(db)).world.activeSeasonalEvent === 'tet' ? 'christmas' : 'tet';
      const gatedOffer = await execute(
        'rotation:publish',
        'PUBLISH_SHOP_OFFER',
        {
          ...offerInput,
          eventId: gatedEvent,
          rotation: 'permanent',
          unitPrice: 2,
        },
        adminSession,
      );
      const gated = gatedOffer.result.profile.shopOffers!.find((row) => row.eventId === gatedEvent)!;
      assert.equal(gated.rotation, 'permanent');
      const offerWindow = { offerId: gated.id, revision: gated.revision, quantity: 1 };
      await assert.rejects(execute('rotation:ineligible', 'REDEEM_SHOP_OFFER', offerWindow, colleague), {
        code: 'COMMAND_REJECTED',
      });
      assert.equal(
        (await execute('rotation:event', 'SET_SEASONAL_EVENT', { eventId: gatedEvent }, adminSession)).result.ok,
        true,
      );
      assert.equal(
        (await execute('rotation:eligible', 'REDEEM_SHOP_OFFER', offerWindow, colleague)).result.coinsDelta,
        -2,
      );
      const moderationList = await execute(
        'moderation:list',
        'LIST_MARKET_ITEM',
        { ...choice, price: 12 },
        otherEmployee,
      );
      const moderatedId = moderationList.result.profile.marketListings!.find(
        (entry) => entry.itemId === exactItem && entry.status === 'open',
      )!.id;
      const moderate = { listingId: moderatedId, reason: 'Chính sách tin đăng thử nghiệm' };
      const sellerBeforeModeration = await loadProfile(db, otherEmployee.id);
      const adminBeforeModeration = await loadProfile(db, adminSession.id);
      await assert.rejects(execute('moderation:denied', 'MODERATE_MARKET_LISTING', moderate, colleague), {
        code: 'COMMAND_FORBIDDEN',
      });
      const moderated = await execute('moderation:close', 'MODERATE_MARKET_LISTING', moderate, adminSession);
      assert.equal(moderated.result.ok, true);
      const sellerAfterModeration = await loadProfile(db, otherEmployee.id);
      assert.equal(sellerAfterModeration.walletBalance, sellerBeforeModeration.walletBalance);
      assert.deepEqual(
        sellerAfterModeration.inventoryAssets!.find((asset) => asset.assetId === assetId),
        originalInstance,
      );
      assert.equal(
        sellerAfterModeration.marketListings!.find((entry) => entry.id === moderatedId)?.status,
        'cancelled',
      );
      assert.deepEqual((await loadProfile(db, adminSession.id)).inventory, adminBeforeModeration.inventory);
      assert.ok(
        (await loadWorld(db)).world.auditLogs.some(
          (entry) => entry.action === 'MODERATE_MARKET_LISTING' && entry.detail.includes(moderate.reason),
        ),
      );
      assert.equal(
        (await execute('moderation:close', 'MODERATE_MARKET_LISTING', moderate, adminSession)).result.deduplicated,
        true,
      );
      assert.equal(currentGift.recognition, 'teamwork');
      await assert.rejects(
        execute('recognition:donor-denied', 'THANK_ASSET_GIFT', { giftId: currentGift.id }, colleague),
        { code: 'COMMAND_REJECTED' },
      );
      const recognitionWallet = (await loadProfile(db, otherEmployee.id)).walletBalance;
      const thanked = await execute(
        'recognition:thanks',
        'THANK_ASSET_GIFT',
        { giftId: currentGift.id },
        otherEmployee,
      );
      assert.equal(thanked.result.profile.walletBalance, recognitionWallet);
      assert.ok(
        (await loadProfile(db, colleague.id)).assetGifts!.find((entry) => entry.id === currentGift.id)?.thankedAt,
      );
      assert.equal(
        (await execute('recognition:thanks', 'THANK_ASSET_GIFT', { giftId: currentGift.id }, otherEmployee)).result
          .deduplicated,
        true,
      );
      await assert.rejects(
        execute('recognition:no-repeat', 'THANK_ASSET_GIFT', { giftId: currentGift.id }, otherEmployee),
        { code: 'COMMAND_REJECTED' },
      );

      // Give the fee comparison its own two sale units; either account can win the last offer above.
      const feeStock = await execute(
        'policy:seed-listings',
        'ADMIN_ASSET_ACTION',
        {
          username: otherEmployee.id,
          itemId: giftItemId,
          quantity: 2,
          reason: 'Synthetic market fee test',
          action: 'grant',
        },
        adminSession,
      );
      assert.equal(feeStock.result.ok, true);
      const policyInput = {
        revision: 0,
        marketFeePercent: 15,
        giftLifetimeDays: 14,
        gestureReward: 4,
        rewardedGesturesPerDay: 1,
      };
      const historicFeeListing = await execute(
        'policy:old-list',
        'LIST_MARKET_ITEM',
        { itemId: giftItemId, quantity: 1, price: 20 },
        otherEmployee,
      );
      const historicFee = historicFeeListing.result.profile.marketListings!.find(
        (entry) => entry.sellerId === otherEmployee.id && entry.price === 20 && entry.status === 'open',
      )!;
      assert.equal(historicFee.feePercent, 5);
      await assert.rejects(execute('policy:denied', 'SET_COMMERCE_POLICY', policyInput, colleague), {
        code: 'COMMAND_FORBIDDEN',
      });
      assert.equal((await execute('policy:save', 'SET_COMMERCE_POLICY', policyInput, adminSession)).result.ok, true);
      assert.equal(
        (await execute('policy:outdated', 'SET_COMMERCE_POLICY', policyInput, adminSession)).result.ok,
        false,
      );
      const sellerFeeBalance = (await loadProfile(db, otherEmployee.id)).walletBalance;
      assert.equal(
        (
          await execute(
            'policy:buy-old',
            'SETTLE_MARKET_ITEM',
            { listingId: historicFee.id, decision: 'buy' },
            colleague,
          )
        ).result.ok,
        true,
      );
      assert.equal((await loadProfile(db, otherEmployee.id)).walletBalance, sellerFeeBalance + 19);
      const feeListing = await execute(
        'policy:new-list',
        'LIST_MARKET_ITEM',
        { itemId: giftItemId, quantity: 1, price: 20 },
        otherEmployee,
      );
      const newFee = feeListing.result.profile.marketListings!.find(
        (entry) => entry.sellerId === otherEmployee.id && entry.price === 20 && entry.status === 'open',
      )!;
      assert.equal(newFee.feePercent, 15);
      const gesture = { itemId: giftItemId, toPlayerId: otherEmployee.id };
      const gestureCoins = (await loadProfile(db, colleague.id)).walletBalance;
      assert.equal((await execute('policy:gesture1', 'SEND_GIFT', gesture, colleague)).result.coinsDelta, 4);
      assert.equal((await execute('policy:gesture2', 'SEND_GIFT', gesture, colleague)).result.coinsDelta, 0);
      assert.equal((await loadProfile(db, colleague.id)).walletBalance, gestureCoins + 4);
      const metrics = await loadCommerceMetrics(db, Date.now());
      assert.ok(metrics.orders > 0 && metrics.gifts > 0 && metrics.refunds > 0 && metrics.marketFees > 0);
      const auditWorld = (await loadWorld(db)).world;
      assert.ok(auditWorld.auditLogs.some((entry) => entry.action === 'SET_COMMERCE_POLICY'));
      assert.equal(visibleWorld({ ...auditWorld, commerceMetrics: metrics }, colleague).commerceMetrics, undefined);
      {
        const plan = { ...campaign, campaignId: 'next-office-gift', usernames: [colleague.id], message: 'Lịch riêng' };
        const action = { action: 'schedule', at: Date.now() + 3600000, request: plan };
        await db.prepare('UPDATE employee_accounts SET is_admin = 1 WHERE id = ?').bind(adminSession.id).run();
        await assert.rejects(execute('campaign:schedule-denied', 'MANAGE_GIFT_CAMPAIGN', action, colleague), {
          code: 'COMMAND_FORBIDDEN',
        });
        const booked = await execute('campaign:schedule-ok', 'MANAGE_GIFT_CAMPAIGN', action, adminSession);
        assert.equal(booked.result.profile.campaignSchedules?.[0]?.status, 'scheduled');
        assert.equal(JSON.stringify(booked.result.profile.campaignSchedules).includes(plan.message), false);
        assert.equal((await listCampaignSchedules(db, colleague.id)).length, 0);
        await assert.rejects(
          execute(
            'campaign:deliver-early',
            'MANAGE_GIFT_CAMPAIGN',
            { action: 'deliver', id: plan.campaignId },
            adminSession,
          ),
          { code: 'COMMAND_REJECTED' },
        );
        const cancelPlan = { ...plan, campaignId: 'cancelled-test-gift' };
        await execute(
          'campaign:schedule-cancelled',
          'MANAGE_GIFT_CAMPAIGN',
          { ...action, request: cancelPlan },
          adminSession,
        );
        await execute(
          'campaign:cancel-schedule',
          'MANAGE_GIFT_CAMPAIGN',
          { action: 'cancel', id: cancelPlan.campaignId },
          adminSession,
        );
        const now = Date.now();
        await db
          .prepare('UPDATE gift_campaign_schedules SET created_at = ?, due_at = ? WHERE campaign_id = ?')
          .bind(now - 2000, now - 1000, plan.campaignId)
          .run();
        await reconcileExpiredCommerce({
          ...proxy.env,
          OFFICE_ROOM: {
            getByName: () => ({
              invalidatePrivateProfile: async () => {},
              publishCommittedWorldEvents: async () => {},
            }),
          } as unknown as Env['OFFICE_ROOM'],
          GIFT_CAMPAIGN_AUTOMATIC_DELIVERY: 'false',
        });
        assert.equal(
          (await listCampaignSchedules(db, adminSession.id)).find((row) => row.id === plan.campaignId)?.status,
          'scheduled',
        );
        await deliverScheduledGiftCampaigns(db);
        await deliverScheduledGiftCampaigns(db);
        assert.equal(
          (await listCampaignSchedules(db, adminSession.id)).find((row) => row.id === plan.campaignId)?.status,
          'sent',
        );
        const sentOnSchedule =
          (await loadProfile(db, colleague.id)).assetGifts?.filter((gift) => gift.campaignId === plan.campaignId) ?? [];
        assert.equal(sentOnSchedule.length, 1);
        assert.equal(sentOnSchedule[0].expiresAt - sentOnSchedule[0].createdAt, 14 * 86_400_000);
        assert.equal(
          (await loadProfile(db, otherEmployee.id)).assetGifts?.some((gift) => gift.campaignId === plan.campaignId),
          false,
        );
        assert.equal(
          (await listCampaignSchedules(db, adminSession.id)).find((row) => row.id === cancelPlan.campaignId)?.status,
          'cancelled',
        );
        const relinquishedPlan = { ...plan, campaignId: 'revoked-test-gift' };
        await execute(
          'campaign:schedule-revoked',
          'MANAGE_GIFT_CAMPAIGN',
          { ...action, request: relinquishedPlan },
          adminSession,
        );
        await db
          .prepare('UPDATE gift_campaign_schedules SET created_at = ?, due_at = ? WHERE campaign_id = ?')
          .bind(now - 2000, now - 1000, relinquishedPlan.campaignId)
          .run();
        await db.prepare('UPDATE employee_accounts SET is_admin = 0 WHERE id = ?').bind(adminSession.id).run();
        await db
          .prepare(
            `
          WITH RECURSIVE backlog(n) AS (VALUES(1) UNION ALL SELECT n + 1 FROM backlog WHERE n < 21)
          INSERT INTO gift_campaign_schedules
            (campaign_id, owner_id, due_at, created_at, recipient_count, request_json, status)
          SELECT 'backlog-' || n, owner_id, due_at + 1, created_at, recipient_count, request_json, 'scheduled'
          FROM gift_campaign_schedules CROSS JOIN backlog WHERE campaign_id = ?
        `,
          )
          .bind(relinquishedPlan.campaignId)
          .run();
        const backlogCount = () =>
          db
            .prepare(
              "SELECT count(*) AS remaining FROM gift_campaign_schedules WHERE campaign_id LIKE 'backlog-%' AND status = 'scheduled'",
            )
            .first<number>('remaining');
        await deliverScheduledGiftCampaigns(db);
        assert.equal(await backlogCount(), 2, 'one bounded sweep preserves the remaining backlog');
        await deliverScheduledGiftCampaigns(db);
        assert.equal(await backlogCount(), 0);
        assert.equal(
          (await listCampaignSchedules(db, adminSession.id)).find((row) => row.id === relinquishedPlan.campaignId)
            ?.status,
          'failed',
        );
        assert.equal(
          (await loadProfile(db, colleague.id)).assetGifts?.some(
            (gift) => gift.campaignId === relinquishedPlan.campaignId,
          ),
          false,
        );
      }
      {
        const initial = getItemDefinition(exactItem)!;
        const edits = {
          itemId: exactItem,
          templateId: exactItem,
          expectedVersion: 1,
          nameVi: 'Cây xương rồng có bản nháp',
          descriptionVi: initial.descriptionVi,
          price: initial.price,
          rank: initial.rank,
          ...initial.palette,
          retired: false,
          shop: true,
          allowEnhance: false,
          allowRecycle: false,
          collectionIds: ['desk-garden'],
        };
        const request = { itemId: exactItem, definition: edits };
        await assert.rejects(execute('catalog-draft:denied', 'SAVE_CATALOG_DRAFT', request, colleague), {
          code: 'COMMAND_FORBIDDEN',
        });
        await db.prepare('UPDATE employee_accounts SET is_admin = 1 WHERE id = ?').bind(adminSession.id).run();
        assert.equal(
          (await execute('catalog-draft:save', 'SAVE_CATALOG_DRAFT', request, adminSession)).result.ok,
          true,
        );
        assert.equal((await loadProfile(db, adminSession.id)).catalogDrafts?.[0].nameVi, edits.nameVi);
        assert.equal((await loadProfile(db, colleague.id)).catalogDrafts, undefined);
        assert.equal(
          (await loadWorld(db)).world.catalogRevisions?.some((entry) => entry.itemId === exactItem),
          false,
        );
        assert.equal(
          (await execute('catalog-draft:publish', 'PUBLISH_CATALOG_ITEM', edits, adminSession)).result.ok,
          true,
        );
        const updated = getItemDefinition(exactItem, (await loadWorld(db)).world.catalogRevisions)!;
        assert.equal(updated.capabilities.enhance, false);
        assert.equal(updated.capabilities.recycle, false);
        assert.deepEqual(updated.collectionIds, ['desk-garden']);
        assert.deepEqual((await loadProfile(db, adminSession.id)).catalogDrafts, []);
        const kept = (await loadProfile(db, otherEmployee.id)).inventoryAssets?.find(
          (asset) => asset.assetId === assetId,
        );
        assert.ok(kept);
        assert.equal(kept.definitionVersion, 1);
        assert.equal(
          (
            await execute(
              'catalog-draft:recycle-blocked',
              'RECYCLE_ASSET',
              { assetId, expectedLevel: kept.enhancement },
              otherEmployee,
            )
          ).result.ok,
          false,
        );
        assert.deepEqual(
          (await loadProfile(db, otherEmployee.id)).inventoryAssets!.find((asset) => asset.assetId === assetId),
          kept,
        );
      }
      {
        const deskId = OFFICE_MAP_DATA.desks.find((desk) => isClaimableA02Desk(desk))!.id;
        const occupant = otherEmployee;
        assert.equal((await execute('visual:claim-desk', 'CLAIM_DESK', { deskId }, occupant)).result.ok, true);
        const slots = {
          slot_01: exactItem,
          slot_02: null,
          slot_03: null,
          slot_04: null,
          slot_05: null,
          slot_06: null,
          slot_07: null,
          slot_08: null,
        };
        const placed = await execute(
          'visual:place',
          'SAVE_DESK_LAYOUT',
          { deskId, slots, slotAssets: { slot_01: assetId } },
          occupant,
        );
        assert.equal(placed.result.ok, true, placed.result.errorVi);
        assert.equal((await loadProfile(db, occupant.id)).deskPlacementAssetIds?.slot_01, assetId);
        const revision = placed.result.revision!;
        let failedDeliveryAttempts = 0;
        await flushOfficeWorldOutbox(
          db,
          async () => {
            failedDeliveryAttempts += 1;
            throw new Error('Room unavailable after commit');
          },
          revision,
        );
        assert.equal(failedDeliveryAttempts, 1);
        const seen: OfficeWorldEvent[] = [];
        let deliveryCount = 0;
        const notify = async (events: OfficeWorldEvent[]) => {
          deliveryCount += 1;
          seen.push(...events);
        };
        await flushOfficeWorldOutbox(db, notify, revision);
        await flushOfficeWorldOutbox(db, notify, revision);
        assert.equal(deliveryCount, 1);
        assert.ok(seen.every((event) => event.revision === revision));
        assert.deepEqual(
          seen.filter((event) => event.type === 'DESK_LAYOUT_UPDATED'),
          [
            {
              type: 'DESK_LAYOUT_UPDATED',
              deskId,
              layout: JSON.parse(JSON.stringify(placed.result.world.deskLayouts[deskId])),
              revision,
            },
          ],
        );

        const savedDesk = await execute(
          'visual:preset',
          'MANAGE_DESK_PRESET',
          { action: 'save', name: 'Góc cây cảnh' },
          occupant,
        );
        const presetId = savedDesk.result.profile.deskPresets?.[0]?.id;
        assert.ok(presetId);
        assert.equal(
          (await execute('visual:apply-preset', 'MANAGE_DESK_PRESET', { action: 'apply', id: presetId }, occupant))
            .result.ok,
          true,
        );
        const currentWorld = (await loadWorld(db)).world;
        assert.deepEqual(currentWorld.deskLayouts[deskId].slotEnhancements, { slot_01: 1 });
        assert.deepEqual(currentWorld.deskLayouts[deskId].slotDefinitionVersions, { slot_01: 1 });
        assert.equal(JSON.stringify(currentWorld.deskLayouts[deskId]).includes(assetId), false);
        const event = serverMessage.parse(
          JSON.parse(
            messageText({ type: 'DESK_LAYOUT_UPDATED', deskId, layout: currentWorld.deskLayouts[deskId], revision: 1 }),
          ),
        );
        assert.equal(event.type === 'DESK_LAYOUT_UPDATED' && event.layout?.slotEnhancements?.slot_01, 1);
        assert.equal((await execute('visual:release-desk', 'RELEASE_DESK', { deskId }, occupant)).result.ok, true);
        const writer = createWorldWriter();
        const renderAuthority = new WorldAuthority(db, writer.state);
        await renderAuthority.load();
        const occupantPosition = playerAtOrigin(occupant);
        assert.equal(
          (await renderAuthority.apply(occupant, occupantPosition, 'visual:drop', { type: 'drop', itemId: exactItem }))
            .ok,
          true,
        );
        const decoder = createWorldReader();
        const decoded = decoder(writer.full());
        const visible = [...decoded.state.entities.entries()].find(([, entry]) => entry.itemId === exactItem)!;
        assert.equal(visible[1].itemEnhancement, 1);
        assert.equal(visible[1].itemDefinitionVersion, 1);
        assert.equal(
          (
            await renderAuthority.apply(occupant, occupantPosition, 'visual:pickup', {
              type: 'pickup',
              entityId: visible[0],
            })
          ).ok,
          true,
        );
        assert.deepEqual(
          (await loadProfile(db, occupant.id)).inventoryAssets?.find((asset) => asset.assetId === assetId),
          originalInstance,
        );
      }
      {
        const shirt = 'style-shirt-emerald';
        const cosmetics = { slot: 'shirt', itemId: shirt };
        assert.equal(
          (await execute('appearance:unowned', 'SET_AVATAR_COSMETIC', cosmetics, adminSession)).result.ok,
          false,
        );
        const purchased = await execute('appearance:purchase', 'PURCHASE_ITEM', { itemId: shirt }, adminSession);
        assert.equal(purchased.result.ok, true, purchased.result.errorVi);
        const shirtAsset = purchased.result.profile.inventoryAssets?.find((asset) => asset.itemId === shirt);
        assert.ok(shirtAsset);
        assert.equal(
          (await execute('appearance:equip', 'SET_AVATAR_COSMETIC', cosmetics, adminSession)).result.ok,
          true,
        );
        const loadout = await execute(
          'appearance:save',
          'MANAGE_AVATAR_LOADOUT',
          { action: 'save', name: 'Tông xanh' },
          adminSession,
        );
        const loadoutId = loadout.result.profile.avatarLoadouts?.[0]?.id;
        assert.ok(loadoutId);
        assert.deepEqual((await loadProfile(db, adminSession.id)).avatarCosmetics, { shirt });
        const revoked = await execute(
          'appearance:revoke',
          'ADMIN_ASSET_ACTION',
          {
            username: adminSession.id,
            assetId: shirtAsset.assetId,
            action: 'revoke',
            reason: 'Fixture revocation',
          },
          adminSession,
        );
        assert.equal(revoked.result.ok, true);
        assert.deepEqual((await loadProfile(db, adminSession.id)).avatarCosmetics, {});
        assert.equal(
          (
            await execute(
              'appearance:stale-loadout',
              'MANAGE_AVATAR_LOADOUT',
              {
                action: 'apply',
                id: loadoutId,
              },
              adminSession,
            )
          ).result.ok,
          false,
        );
      }
      for (const line of lines) {
        const before = initial.inventory.find((item) => item.itemId === line.itemId)?.quantity ?? 0;
        assert.equal(restored.inventory.find((item) => item.itemId === line.itemId)?.quantity, before + line.quantity);
      }
      {
        const itemId = 'gift-milk-tea';
        const granted = await execute(
          'partial:seed',
          'ADMIN_ASSET_ACTION',
          {
            username: adminSession.id,
            action: 'grant',
            itemId,
            quantity: 6,
            reason: 'Partial sale fixture',
          },
          adminSession,
        );
        assert.equal(granted.result.ok, true);
        const quantityOf = (profile: typeof granted.result.profile) =>
          profile.inventory.find((item) => item.itemId === itemId)?.quantity ?? 0;
        const stock = quantityOf(granted.result.profile);
        const sellerBalance = granted.result.profile.walletBalance;
        const listing = await execute(
          'partial:open',
          'LIST_MARKET_ITEM',
          { itemId, quantity: 6, price: 21, partial: true },
          adminSession,
        );
        const lot = listing.result.profile.marketListings!.find((entry) => entry.partial?.originalPrice === 21)!;
        assert.ok(lot);
        const order = { listingId: lot.id, decision: 'buy', purchase: { quantity: 2, revision: 1 } };
        const sold = await execute('partial:first', 'SETTLE_MARKET_ITEM', order, colleague);
        assert.equal(sold.result.coinsDelta, -7);
        const remaining = sold.result.profile.marketListings!.find((entry) => entry.id === lot.id)!;
        assert.deepEqual([remaining.quantity, remaining.price, remaining.partial?.revision], [4, 14, 2]);
        assert.equal(quantityOf(await loadProfile(db, adminSession.id)), stock - 6);
        assert.equal(
          (await execute('partial:first', 'SETTLE_MARKET_ITEM', order, colleague)).result.deduplicated,
          true,
        );
        await assert.rejects(execute('partial:stale', 'SETTLE_MARKET_ITEM', order, colleague), {
          code: 'COMMAND_REJECTED',
        });
        const second = await execute(
          'partial:second',
          'SETTLE_MARKET_ITEM',
          {
            ...order,
            purchase: { quantity: 1, revision: 2 },
          },
          colleague,
        );
        assert.equal(second.result.coinsDelta, -3);
        const cancelled = await execute(
          'partial:cancel',
          'SETTLE_MARKET_ITEM',
          { listingId: lot.id, decision: 'cancel' },
          adminSession,
        );
        assert.equal(quantityOf(cancelled.result.profile), stock - 3);
        assert.equal(
          cancelled.result.profile.walletBalance,
          sellerBalance + 10 - Math.floor((10 * lot.feePercent!) / 100),
        );
      }
    } finally {
      await proxy.dispose();
    }
  },
);
