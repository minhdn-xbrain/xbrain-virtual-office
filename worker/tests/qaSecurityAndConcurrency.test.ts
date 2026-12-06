import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { getPlatformProxy } from 'wrangler';
import type { SessionUser } from '../../src/kernel/types/identity';
import { loadProfile } from '../database/officeRepository';
import { parseCommandIntent } from '../services/commandIntent';
import { submitCommand } from '../services/officeCommands';

test(
  'Worker D1 security regressions (DEF-01, DEF-02) and concurrency races preserve strict conservation',
  { timeout: 60_000 },
  async (t) => {
    const scratch = await mkdtemp(join(tmpdir(), 'xbrain-qa-worker-'));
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

    const proxy = await getPlatformProxy<{ DB: D1Database }>({
      configPath: resolve('wrangler.jsonc'),
      envFiles: [],
      remoteBindings: false,
      persist: { path: join(scratch, 'v3') },
    });

    try {
      const db = proxy.env.DB;
      const makeSession = (id: string, isAdmin = false): SessionUser => ({
        id,
        displayName: id,
        accountType: 'employee',
        roles: isAdmin ? ['employee', 'admin'] : ['employee'],
        avatarPresetId: 'minh',
        clothingColorId: 'sky',
        createdAt: 1,
      });
      const alice = makeSession('qa-alice');
      const bob = makeSession('qa-bob');
      const charlie = makeSession('qa-charlie');
      const suspended = makeSession('qa-suspended');

      for (const emp of [alice, bob, charlie, suspended]) {
        await db
          .prepare(
            `INSERT INTO employee_accounts
          (id, username, display_name, password_hash, is_admin, status, avatar_preset_id, clothing_color_id, created_at)
         VALUES (?, ?, ?, 'unused-hash', 0, ?, ?, ?, ?)`,
          )
          .bind(
            emp.id,
            emp.id,
            emp.id,
            emp.id === suspended.id ? 'suspended' : 'active',
            emp.avatarPresetId,
            emp.clothingColorId,
            emp.createdAt,
          )
          .run();
      }

      const execute = (idempotencyKey: string, type: string, payload: object, user: SessionUser) =>
        submitCommand(
          db,
          { user, authorityId: 'qa-local-d1' },
          parseCommandIntent({ command: { idempotencyKey, type, payload } }, user.id),
        );

      // Buy 3 milk teas (45 OC each = 135 OC) for Alice so she can test gifts and market listings.
      const stocked = await execute('qa:stock-alice', 'PURCHASE_ITEM', { itemId: 'gift-milk-tea', quantity: 3 }, alice);
      assert.equal(stocked.result.ok, true);

      // DEF-02 regression: SEND_GIFT to a suspended employee must be rejected with INVALID_RECIPIENT.
      await assert.rejects(
        execute('qa:gift-suspended', 'SEND_GIFT', { itemId: 'gift-milk-tea', toPlayerId: suspended.id }, alice),
        { code: 'INVALID_RECIPIENT' },
      );
      assert.equal((await loadProfile(db, alice.id)).inventory.find((i) => i.itemId === 'gift-milk-tea')?.quantity, 3);

      // DEF-01 regression in Worker: default gestureReward is 0 OC, so SEND_GIFT earns 0 coinsDelta.
      // Replaying the same idempotencyKey MUST deduplicate and NOT consume a second milk tea in D1!
      const g1 = await execute('qa:gift-bob-1', 'SEND_GIFT', { itemId: 'gift-milk-tea', toPlayerId: bob.id }, alice);
      assert.equal(g1.result.ok, true);
      assert.equal(g1.result.coinsDelta, 0);
      assert.equal((await loadProfile(db, alice.id)).inventory.find((i) => i.itemId === 'gift-milk-tea')?.quantity, 2);

      const g1Replay = await execute(
        'qa:gift-bob-1',
        'SEND_GIFT',
        { itemId: 'gift-milk-tea', toPlayerId: bob.id },
        alice,
      );
      assert.equal(g1Replay.result.ok, true);
      assert.equal(g1Replay.result.deduplicated, true);
      assert.equal((await loadProfile(db, alice.id)).inventory.find((i) => i.itemId === 'gift-milk-tea')?.quantity, 2);

      // Send one more milk tea so Alice has 1 left for the escrow claim/cancel race below.
      const g2 = await execute('qa:gift-bob-2', 'SEND_GIFT', { itemId: 'gift-milk-tea', toPlayerId: bob.id }, alice);
      assert.equal(g2.result.ok, true);
      assert.equal((await loadProfile(db, alice.id)).inventory.find((i) => i.itemId === 'gift-milk-tea')?.quantity, 1);

      // Concurrency test 1: parallel recipient claim vs sender cancel on the same pending asset gift.
      const sentGift = await execute(
        'qa:escrow-send',
        'SEND_ASSET_GIFT',
        {
          recipientUsername: bob.id,
          source: 'inventory',
          lines: [{ itemId: 'gift-milk-tea', quantity: 1 }],
          message: 'Race check',
          wrapping: 'classic',
        },
        alice,
      );
      assert.equal(sentGift.result.ok, true);
      const giftId = sentGift.result.profile.assetGifts?.[0]?.id;
      assert.ok(giftId);

      const giftRace = await Promise.allSettled([
        execute('qa:race-claim', 'SETTLE_ASSET_GIFT', { giftId, decision: 'claim' }, bob),
        execute('qa:race-cancel', 'SETTLE_ASSET_GIFT', { giftId, decision: 'cancel' }, alice),
      ]);
      const giftSuccesses = giftRace.filter((r) => r.status === 'fulfilled' && r.value.result.ok);
      assert.equal(giftSuccesses.length, 1, 'Exactly one of claim or cancel may succeed');
      const aliceQtyAfterGift =
        (await loadProfile(db, alice.id)).inventory.find((i) => i.itemId === 'gift-milk-tea')?.quantity ?? 0;
      const bobQtyAfterGift =
        (await loadProfile(db, bob.id)).inventory.find((i) => i.itemId === 'gift-milk-tea')?.quantity ?? 0;
      assert.equal(aliceQtyAfterGift + bobQtyAfterGift, 1, 'Item conservation must hold across claim/cancel race');

      // Concurrency test 2: parallel buys on the same marketplace listing.
      const seller = aliceQtyAfterGift === 1 ? alice : bob;
      const buyerA = seller.id === alice.id ? bob : alice;
      const buyerB = charlie;

      const listed = await execute(
        'qa:market-race-list',
        'LIST_MARKET_ITEM',
        {
          itemId: 'gift-milk-tea',
          quantity: 1,
          price: 30,
        },
        seller,
      );
      assert.equal(listed.result.ok, true);
      const listingId = listed.result.profile.marketListings?.find((l) => l.status === 'open')?.id;
      assert.ok(listingId);
      const sellerBalanceBefore = (await loadProfile(db, seller.id)).walletBalance;

      const marketRace = await Promise.allSettled([
        execute('qa:market-buy-a', 'SETTLE_MARKET_ITEM', { listingId, decision: 'buy' }, buyerA),
        execute('qa:market-buy-b', 'SETTLE_MARKET_ITEM', { listingId, decision: 'buy' }, buyerB),
      ]);
      const marketSuccesses = marketRace.filter((r) => r.status === 'fulfilled' && r.value.result.ok);
      assert.equal(marketSuccesses.length, 1, 'Exactly one buyer may purchase an open listing');

      const buyerAQty =
        (await loadProfile(db, buyerA.id)).inventory.find((i) => i.itemId === 'gift-milk-tea')?.quantity ?? 0;
      const buyerBQty =
        (await loadProfile(db, buyerB.id)).inventory.find((i) => i.itemId === 'gift-milk-tea')?.quantity ?? 0;
      assert.equal(buyerAQty + buyerBQty, 1, 'Exactly one buyer receives the listed item');
      const sellerBalanceAfter = (await loadProfile(db, seller.id)).walletBalance;
      assert.equal(
        sellerBalanceAfter,
        sellerBalanceBefore + 29,
        'Seller is credited exactly once after 5% fee (floor(30*0.05)=1)',
      );

      // Concurrency test 3: parallel wallet purchases competing for the last remaining OC balance.
      // Spend Charlie down to [45..89] OC via authoritative PURCHASE_ITEM so only one 45 OC buy can succeed.
      const charlieProfile = await loadProfile(db, charlie.id);
      const drainQty = Math.floor((charlieProfile.walletBalance - 45) / 45);
      assert.ok(drainQty >= 1);
      const drained = await execute(
        'qa:wallet-drain',
        'PURCHASE_ITEM',
        { itemId: 'gift-milk-tea', quantity: drainQty },
        charlie,
      );
      assert.equal(drained.result.ok, true);
      const remainingBeforeRace = drained.result.profile.walletBalance;
      assert.ok(
        remainingBeforeRace >= 45 && remainingBeforeRace < 90,
        `Expected remaining balance in [45, 90), got ${remainingBeforeRace}`,
      );

      const walletRace = await Promise.allSettled([
        execute('qa:wallet-race-1', 'PURCHASE_ITEM', { itemId: 'gift-milk-tea', quantity: 1 }, charlie),
        execute('qa:wallet-race-2', 'PURCHASE_ITEM', { itemId: 'gift-milk-tea', quantity: 1 }, charlie),
      ]);
      const walletSuccesses = walletRace.filter((r) => r.status === 'fulfilled' && r.value.result.ok);
      assert.equal(walletSuccesses.length, 1, 'Only one 45 OC purchase can succeed with balance < 90 OC');
      const charlieFinal = await loadProfile(db, charlie.id);
      assert.equal(
        charlieFinal.walletBalance,
        remainingBeforeRace - 45,
        'Wallet balance must never go negative under concurrent debits',
      );
    } finally {
      await proxy.dispose();
    }
  },
);
