import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { applyOfficeCommand } from '../../shared/office/officeCommands';
import { createDefaultOfficeWorldState, createDefaultPlayerProfile } from '../../shared/world/persistenceDefaults';
import { createEconomyPort } from '../modules/economy/services/walletPort';
import { CRAFTING_RECIPES } from '../modules/inventory/domain/craftingRecipes';
import { POLISHING_MATERIAL_ID, recycleYield, upgradeCost } from '../modules/inventory/domain/assetProgression';
import { ITEM_CATALOG, getItemDefinition } from '../modules/inventory/domain/itemCatalog';
import { canRunOfficeCommand } from '../../shared/office/runtimeCommandPolicy';
import { isClaimableA02Desk } from '../modules/customization';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import type { SessionUser } from '../kernel/types/identity';

const NOW = Date.UTC(2026, 11, 4, 10, 0, 0);

function makeProfile(id = 'qa-employee', walletBalance = 500) {
  return { ...createDefaultPlayerProfile(id, NOW), walletBalance };
}

function makeWorld() {
  return createDefaultOfficeWorldState(false, NOW);
}

test('DEF-01 regression: zero-bonus SEND_GIFT and non-wallet commands record idempotency keys and deduplicate replays', () => {
  const world = makeWorld();
  const baseProfile = {
    ...makeProfile('sender-1', 300),
    inventory: [
      { itemId: 'gift-milk-tea', quantity: 3, acquiredAt: NOW },
      { itemId: 'style-glasses-titan', quantity: 1, acquiredAt: NOW },
    ],
  };

  // SEND_GIFT to NPC yields 0 OC bonus; replay must deduplicate and NOT consume a second item.
  const giftCmd = {
    idempotencyKey: 'gift:npc-replay',
    type: 'SEND_GIFT' as const,
    playerId: 'sender-1',
    clientTimestamp: NOW,
    payload: { itemId: 'gift-milk-tea', toPlayerId: 'npc-linh', toPlayerName: 'Linh' },
  };
  const firstGift = applyOfficeCommand(baseProfile, world, giftCmd, NOW);
  assert.equal(firstGift.ok, true);
  assert.equal(firstGift.coinsDelta, 0);
  assert.equal(firstGift.profile.inventory.find((entry) => entry.itemId === 'gift-milk-tea')?.quantity, 2);
  assert.ok(firstGift.profile.processedIdempotencyKeys.includes(giftCmd.idempotencyKey));

  const replayGift = applyOfficeCommand(firstGift.profile, firstGift.world, giftCmd, NOW + 1000);
  assert.equal(replayGift.ok, true);
  assert.equal(replayGift.deduplicated, true);
  assert.equal(replayGift.profile.inventory.find((entry) => entry.itemId === 'gift-milk-tea')?.quantity, 2);

  // SET_INVENTORY_FAVORITE records idempotency key and deduplicates.
  const favCmd = {
    idempotencyKey: 'fav:replay-1',
    type: 'SET_INVENTORY_FAVORITE' as const,
    playerId: 'sender-1',
    clientTimestamp: NOW,
    payload: { itemIds: ['gift-milk-tea'], favorite: true },
  };
  const favRes = applyOfficeCommand(firstGift.profile, firstGift.world, favCmd, NOW);
  assert.equal(favRes.ok, true);
  assert.ok(favRes.profile.processedIdempotencyKeys.includes(favCmd.idempotencyKey));
  assert.equal(applyOfficeCommand(favRes.profile, favRes.world, favCmd, NOW).deduplicated, true);

  // SET_AVATAR_COSMETIC records idempotency key and deduplicates.
  const cosmeticCmd = {
    idempotencyKey: 'cosmetic:replay-1',
    type: 'SET_AVATAR_COSMETIC' as const,
    playerId: 'sender-1',
    clientTimestamp: NOW,
    payload: { slot: 'glasses' as const, itemId: 'style-glasses-titan' },
  };
  const cosmeticRes = applyOfficeCommand(favRes.profile, favRes.world, cosmeticCmd, NOW);
  assert.equal(cosmeticRes.ok, true);
  assert.ok(cosmeticRes.profile.processedIdempotencyKeys.includes(cosmeticCmd.idempotencyKey));
  assert.equal(applyOfficeCommand(cosmeticRes.profile, cosmeticRes.world, cosmeticCmd, NOW).deduplicated, true);

  // MANAGE_AVATAR_LOADOUT (save & apply) records idempotency key and deduplicates.
  const loadoutCmd = {
    idempotencyKey: 'loadout:save-1',
    type: 'MANAGE_AVATAR_LOADOUT' as const,
    playerId: 'sender-1',
    clientTimestamp: NOW,
    payload: { action: 'save' as const, name: 'Họp sáng' },
  };
  const loadoutRes = applyOfficeCommand(cosmeticRes.profile, cosmeticRes.world, loadoutCmd, NOW);
  assert.equal(loadoutRes.ok, true);
  assert.ok(loadoutRes.profile.processedIdempotencyKeys.includes(loadoutCmd.idempotencyKey));
  assert.equal(applyOfficeCommand(loadoutRes.profile, loadoutRes.world, loadoutCmd, NOW).deduplicated, true);

  // Claim a desk first so MANAGE_DESK_PRESET can save a preset, then verify idempotency recording & deduplication.
  const claimableDesk = OFFICE_MAP_DATA.desks.find((d) => isClaimableA02Desk(d));
  assert.ok(claimableDesk);
  const claimDeskRes = applyOfficeCommand(
    loadoutRes.profile,
    loadoutRes.world,
    {
      idempotencyKey: 'desk:claim-1',
      type: 'CLAIM_DESK' as const,
      playerId: 'sender-1',
      clientTimestamp: NOW,
      payload: { deskId: claimableDesk.id, playerName: 'Sender 1' },
    },
    NOW,
  );
  assert.equal(claimDeskRes.ok, true, claimDeskRes.errorVi);

  const presetCmd = {
    idempotencyKey: 'preset:save-1',
    type: 'MANAGE_DESK_PRESET' as const,
    playerId: 'sender-1',
    clientTimestamp: NOW,
    payload: { action: 'save' as const, name: 'Góc gọn' },
  };
  const presetRes = applyOfficeCommand(claimDeskRes.profile, claimDeskRes.world, presetCmd, NOW);
  assert.equal(presetRes.ok, true, presetRes.errorVi);
  assert.ok(presetRes.profile.processedIdempotencyKeys.includes(presetCmd.idempotencyKey));
  assert.equal(applyOfficeCommand(presetRes.profile, presetRes.world, presetCmd, NOW).deduplicated, true);

  // SET_COMMERCE_POLICY records idempotency key and deduplicates.
  const policyCmd = {
    idempotencyKey: 'policy:replay-1',
    type: 'SET_COMMERCE_POLICY' as const,
    playerId: 'sender-1',
    clientTimestamp: NOW,
    payload: { revision: 0, marketFeePercent: 8, giftLifetimeDays: 14, gestureReward: 3, rewardedGesturesPerDay: 2 },
  };
  const policyRes = applyOfficeCommand(presetRes.profile, presetRes.world, policyCmd, NOW);
  assert.equal(policyRes.ok, true);
  assert.ok(policyRes.profile.processedIdempotencyKeys.includes(policyCmd.idempotencyKey));
  assert.equal(applyOfficeCommand(policyRes.profile, policyRes.world, policyCmd, NOW).deduplicated, true);
});

test('DEF-03 regression: walletPort rejects invalid/negative/overflow amounts and 0-OC purchase avoids noisy spend ledger rows', () => {
  let current = makeProfile('wallet-guard', 100);
  const economy = createEconomyPort({
    read: () => current,
    write: (_, next) => {
      current = next;
    },
  });

  for (const badAmount of [-1, -100, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() =>
      economy.credit('wallet-guard', {
        id: `bad-credit-${String(badAmount)}`,
        idempotencyKey: 'k1',
        createdAt: NOW,
        type: 'earn',
        source: 'initial_grant',
        amount: badAmount,
        labelVi: 'Bad',
      }),
    );
    assert.throws(() =>
      economy.debit('wallet-guard', {
        id: `bad-debit-${String(badAmount)}`,
        idempotencyKey: 'k2',
        createdAt: NOW,
        type: 'spend',
        source: 'shop_purchase',
        amount: badAmount,
        labelVi: 'Bad',
      }),
    );
  }

  // Debit exceeding balance throws and leaves balance unchanged.
  assert.throws(() =>
    economy.debit('wallet-guard', {
      id: 'overdraft',
      idempotencyKey: 'k3',
      createdAt: NOW,
      type: 'spend',
      source: 'shop_purchase',
      amount: 101,
      labelVi: 'Overdraft',
    }),
  );
  assert.equal(current.walletBalance, 100);

  // Credit overflowing MAX_SAFE_INTEGER throws.
  current = { ...current, walletBalance: Number.MAX_SAFE_INTEGER - 5 };
  assert.throws(() =>
    economy.credit('wallet-guard', {
      id: 'overflow',
      idempotencyKey: 'k4',
      createdAt: NOW,
      type: 'earn',
      source: 'initial_grant',
      amount: 10,
      labelVi: 'Overflow',
    }),
  );
  assert.equal(current.walletBalance, Number.MAX_SAFE_INTEGER - 5);

  // Purchasing a 0-OC custom shop item does not append a 0-OC spend transaction.
  const freeWorld = {
    ...makeWorld(),
    catalogRevisions: [
      {
        itemId: 'gift-free-sticker',
        templateId: 'gift-milk-tea',
        version: 1,
        nameVi: 'Sticker miễn phí',
        descriptionVi: 'Quà 0 OC.',
        rank: 'D' as const,
        primary: '#ffffff',
        secondary: '#eeeeee',
        accent: '#111111',
        price: 0,
        shop: true,
        retired: false,
        publishedAt: NOW,
        publishedBy: 'admin',
      },
    ],
  };
  const buyer = makeProfile('free-buyer', 100);
  const bought = applyOfficeCommand(
    buyer,
    freeWorld,
    {
      idempotencyKey: 'buy:free-0',
      type: 'PURCHASE_ITEM',
      playerId: 'free-buyer',
      clientTimestamp: NOW,
      payload: { itemId: 'gift-free-sticker', quantity: 1 },
    },
    NOW,
  );
  assert.equal(bought.ok, true);
  assert.equal(bought.profile.walletBalance, 100);
  assert.equal(bought.profile.transactions.length, buyer.transactions.length);
  assert.equal(bought.profile.inventory.find((entry) => entry.itemId === 'gift-free-sticker')?.quantity, 1);
});

test('DEF-04 regression: EQUIP_ITEM enforces capabilities.equip and rejects non-equippable items', () => {
  const profile = {
    ...makeProfile('equip-tester', 200),
    inventory: [
      { itemId: 'gift-milk-tea', quantity: 2, acquiredAt: NOW },
      { itemId: 'decor-cactus-mini', quantity: 1, acquiredAt: NOW },
      { itemId: POLISHING_MATERIAL_ID, quantity: 2, acquiredAt: NOW },
      { itemId: 'style-glasses-titan', quantity: 1, acquiredAt: NOW },
    ],
  };
  const world = makeWorld();

  for (const nonEquippable of ['gift-milk-tea', 'decor-cactus-mini', POLISHING_MATERIAL_ID]) {
    const res = applyOfficeCommand(
      profile,
      world,
      {
        idempotencyKey: `equip-deny:${nonEquippable}`,
        type: 'EQUIP_ITEM',
        playerId: 'equip-tester',
        clientTimestamp: NOW,
        payload: { itemId: nonEquippable },
      },
      NOW,
    );
    assert.equal(res.ok, false, `Expected ${nonEquippable} to be rejected by EQUIP_ITEM`);
  }

  const allowed = applyOfficeCommand(
    profile,
    world,
    {
      idempotencyKey: 'equip-allow:glasses',
      type: 'EQUIP_ITEM',
      playerId: 'equip-tester',
      clientTimestamp: NOW,
      payload: { itemId: 'style-glasses-titan' },
    },
    NOW,
  );
  assert.equal(allowed.ok, true);
});

test('DEF-05 regression: RECYCLE_ASSET preserves collection discovery history for migrated legacy profiles', () => {
  const world = makeWorld();
  // Buy a cactus pink instance, then strip discoveredCatalogItemIds to simulate a migrated legacy profile.
  const bought = applyOfficeCommand(
    makeProfile('recycler-1', 500),
    world,
    {
      idempotencyKey: 'buy:cactus-pink',
      type: 'PURCHASE_ITEM',
      playerId: 'recycler-1',
      clientTimestamp: NOW,
      payload: { itemId: 'decor-cactus-pink', quantity: 1 },
    },
    NOW,
  );
  assert.equal(bought.ok, true);
  const instance = bought.profile.inventoryAssets?.find((asset) => asset.itemId === 'decor-cactus-pink');
  assert.ok(instance);

  const legacyProfile = { ...bought.profile, discoveredCatalogItemIds: undefined };
  const recycled = applyOfficeCommand(
    legacyProfile,
    world,
    {
      idempotencyKey: 'recycle:cactus-pink',
      type: 'RECYCLE_ASSET',
      playerId: 'recycler-1',
      clientTimestamp: NOW,
      payload: { assetId: instance.assetId, expectedLevel: 0 },
    },
    NOW,
  );
  assert.equal(recycled.ok, true);
  assert.equal(
    recycled.profile.inventory.some((entry) => entry.itemId === 'decor-cactus-pink'),
    false,
  );
  assert.ok(
    recycled.profile.discoveredCatalogItemIds?.includes('decor-cactus-pink'),
    'Recycled item must remain recorded in discoveredCatalogItemIds',
  );
  assert.ok(
    recycled.profile.discoveredCatalogItemIds?.includes(POLISHING_MATERIAL_ID),
    'Polishing material reward should also be discovered',
  );
});

test('DEF-06 regression: EQUIP_BADGE does not mutate input profile.unlockedAchievements in place', () => {
  const originalUnlocked: Array<'ach_newcomer' | 'ach_shopper'> = ['ach_newcomer'];
  const profile = {
    ...makeProfile('badge-tester', 500),
    unlockedAchievements: originalUnlocked,
    stats: { ...makeProfile('badge-tester', 500).stats, itemsPurchased: 5 },
  };
  const snapshotBefore = [...originalUnlocked];

  const res = applyOfficeCommand(
    profile,
    makeWorld(),
    {
      idempotencyKey: 'badge:immutable',
      type: 'EQUIP_BADGE',
      playerId: 'badge-tester',
      clientTimestamp: NOW,
      payload: { achievementId: 'ach_newcomer' },
    },
    NOW,
  );
  assert.equal(res.ok, true);
  assert.deepEqual(originalUnlocked, snapshotBefore, 'Input unlockedAchievements array must never be mutated in place');
});

test('Economy invariants: ledger reconciliation and crafting/recycling non-minting proof', () => {
  // 1. Full ledger reconciliation across initial grant + purchases + crafting + gift bonus.
  let profile = createDefaultPlayerProfile('econ-player', NOW);
  let world = makeWorld();

  const steps = [
    { idempotencyKey: 'e1', type: 'PURCHASE_ITEM' as const, payload: { itemId: 'gift-matcha-latte', quantity: 2 } },
    { idempotencyKey: 'e2', type: 'PURCHASE_ITEM' as const, payload: { itemId: 'gift-mini-cake', quantity: 1 } },
    { idempotencyKey: 'e3', type: 'CRAFT_ITEM' as const, payload: { recipeId: 'tea-break-desk-set' } },
    { idempotencyKey: 'e4', type: 'PURCHASE_ITEM' as const, payload: { itemId: 'decor-cactus-pink', quantity: 1 } },
    { idempotencyKey: 'e5', type: 'PURCHASE_ITEM' as const, payload: { itemId: 'gift-milk-tea', quantity: 1 } },
    {
      idempotencyKey: 'e6',
      type: 'SEND_GIFT' as const,
      payload: { itemId: 'gift-milk-tea', toPlayerId: 'colleague-a', toPlayerName: 'An' },
    },
  ];

  for (const step of steps) {
    const res = applyOfficeCommand(profile, world, { ...step, playerId: 'econ-player', clientTimestamp: NOW }, NOW);
    assert.equal(res.ok, true, `Step ${step.idempotencyKey} failed: ${res.errorVi}`);
    profile = res.profile;
    world = res.world;
  }

  const netLedger = profile.transactions.reduce((acc, tx) => acc + (tx.type === 'earn' ? tx.amount : -tx.amount), 0);
  assert.equal(netLedger, profile.walletBalance, 'Wallet balance must reconcile strictly with transaction ledger');

  // 2. Non-minting proof: for every active crafting recipe, recycling its output cannot exceed the input value + coin cost.
  const polishingUnitValue = getItemDefinition(POLISHING_MATERIAL_ID)?.price ?? 25;
  for (const recipe of CRAFTING_RECIPES.filter((entry) => entry.status === 'active')) {
    const output = getItemDefinition(recipe.outputId);
    assert.ok(output, `Missing output item for recipe ${recipe.id}`);
    const inputCost =
      recipe.coinCost +
      recipe.inputs.reduce((sum, line) => sum + (getItemDefinition(line.itemId)?.price ?? 0) * line.quantity, 0) +
      (recipe.inputInstanceId ? (getItemDefinition(recipe.inputInstanceId)?.price ?? 0) : 0);
    const yieldValue = output.capabilities.recycle ? recycleYield(output.rank) * polishingUnitValue : 0;
    assert.ok(
      yieldValue < inputCost,
      `Recipe ${recipe.id} must not allow infinite material/coin minting (inputCost=${inputCost}, recycleYieldValue=${yieldValue})`,
    );
  }

  // 3. No shop item can be bought and recycled for a net value gain.
  for (const item of ITEM_CATALOG) {
    const def = getItemDefinition(item.id);
    if (def?.capabilities.shop && def.capabilities.recycle) {
      assert.ok(
        recycleYield(def.rank) * polishingUnitValue <= def.price,
        `Shop item ${def.id} price (${def.price}) must be >= recycle yield value (${recycleYield(def.rank) * polishingUnitValue})`,
      );
    }
  }

  // 4. Upgrade costs are strictly positive and monotonically increasing up to level 10.
  let previousCoins = 0;
  for (let level = 0; level < 10; level++) {
    const quote = upgradeCost(level);
    assert.ok(quote && quote.coins > previousCoins && quote.material >= 1);
    previousCoins = quote.coins;
  }
  assert.equal(upgradeCost(10), null);
});

test('Security & RBAC boundaries: guest and non-admin blocked from privileged commands; self-gift rejected', () => {
  const guest: SessionUser = {
    id: 'guest:anon',
    displayName: 'Khách',
    accountType: 'guest',
    roles: ['guest'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: NOW,
  };
  const employee: SessionUser = {
    id: 'emp-1',
    displayName: 'Nhân viên',
    accountType: 'employee',
    roles: ['employee'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: NOW,
  };

  assert.equal(canRunOfficeCommand(guest, 'PURCHASE_ITEM'), false);
  assert.equal(canRunOfficeCommand(employee, 'SET_COMMERCE_POLICY'), false);
  assert.equal(canRunOfficeCommand(employee, 'ADMIN_ASSET_ACTION'), false);
  assert.equal(canRunOfficeCommand(employee, 'PUBLISH_CATALOG_ITEM'), false);
  assert.equal(canRunOfficeCommand(employee, 'LAUNCH_GIFT_CAMPAIGN'), false);

  const selfGift = applyOfficeCommand(
    { ...makeProfile('emp-1', 200), inventory: [{ itemId: 'gift-milk-tea', quantity: 1, acquiredAt: NOW }] },
    makeWorld(),
    {
      idempotencyKey: 'self-gift',
      type: 'SEND_GIFT',
      playerId: 'emp-1',
      clientTimestamp: NOW,
      payload: { itemId: 'gift-milk-tea', toPlayerId: 'emp-1', toPlayerName: 'Self' },
    },
    NOW,
  );
  assert.equal(selfGift.ok, false);
});

test('D1 SQL migrations 0001..0031 pass fresh install and 0016->0031 legacy upgrade with foreign-key and integrity checks', () => {
  const migrationsDir = resolve('migrations');
  const files = readdirSync(migrationsDir)
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  assert.equal(files.length, 31, `Expected 31 SQL migrations, found ${files.length}`);

  // 1. Fresh database: apply 0001..0031
  const freshDb = new DatabaseSync(':memory:');
  try {
    freshDb.exec('PRAGMA foreign_keys = ON;');
    for (const file of files) {
      const sql = readFileSync(resolve(migrationsDir, file), 'utf8');
      freshDb.exec(sql);
    }
    const integrity = freshDb.prepare('PRAGMA integrity_check;').get() as { integrity_check: string };
    assert.equal(integrity.integrity_check, 'ok');
    const fkViolations = freshDb.prepare('PRAGMA foreign_key_check;').all();
    assert.deepEqual(fkViolations, []);
    const seededZone = freshDb
      .prepare('SELECT zone_instance_id, definition_id FROM world_zones WHERE zone_instance_id = ?')
      .get('zone:office-main') as { zone_instance_id: string; definition_id: string } | undefined;
    assert.equal(seededZone?.zone_instance_id, 'zone:office-main');
    assert.equal(seededZone?.definition_id, 'office-hq-template');
  } finally {
    freshDb.close();
  }

  // 2. Upgrade database: apply 0001..0016, seed legacy rows, then apply 0017..0031
  const upgradeDb = new DatabaseSync(':memory:');
  try {
    upgradeDb.exec('PRAGMA foreign_keys = ON;');
    const pre = files.filter((name) => Number(name.slice(0, 4)) <= 16);
    const post = files.filter((name) => Number(name.slice(0, 4)) > 16);
    for (const file of pre) {
      upgradeDb.exec(readFileSync(resolve(migrationsDir, file), 'utf8'));
    }

    upgradeDb
      .prepare(
        `INSERT INTO employee_accounts (id, username, display_name, password_hash, is_admin, avatar_preset_id, clothing_color_id, created_at)
       VALUES (?, ?, ?, ?, 0, 'minh', 'sky', ?)`,
      )
      .run('legacy-emp-1', 'legacy_user', 'Legacy User', 'pbkdf2$100000$aa$bb', NOW);

    upgradeDb
      .prepare(
        `INSERT INTO player_profiles (player_id, core_json, updated_at)
       VALUES (?, ?, ?)`,
      )
      .run('legacy-emp-1', JSON.stringify(makeProfile('legacy-emp-1', 150)), NOW);

    upgradeDb
      .prepare(`INSERT INTO inventory (player_id, items_json) VALUES (?, ?)`)
      .run('legacy-emp-1', JSON.stringify([{ itemId: 'decor-cactus-mini', quantity: 1, acquiredAt: NOW }]));

    upgradeDb
      .prepare(
        `INSERT INTO auth_sessions (token_hash, employee_id, avatar_preset_id, clothing_color_id, expires_at)
        VALUES ('legacy-session', 'legacy-emp-1', 'minh', 'sky', ?)`,
      )
      .run(NOW + 60000);

    upgradeDb
      .prepare(
        `INSERT INTO multiplayer_entities (entity_id, payload) VALUES ('legacy-entity', '{"id":"legacy-entity"}')`,
      )
      .run();

    for (const file of post) {
      upgradeDb.exec(readFileSync(resolve(migrationsDir, file), 'utf8'));
    }

    const preserved = upgradeDb
      .prepare(`SELECT id, username, status FROM employee_accounts WHERE id = ?`)
      .get('legacy-emp-1') as { id: string; username: string; status: string };
    assert.equal(preserved.id, 'legacy-emp-1');
    assert.equal(preserved.status, 'active');
    const legacySession = upgradeDb
      .prepare(
        `SELECT avatar_preset_id, clothing_color_id, expires_at, has_glasses, has_headphones
       FROM auth_sessions WHERE token_hash = 'legacy-session'`,
      )
      .get();
    assert.deepEqual(
      { ...legacySession },
      {
        avatar_preset_id: 'minh',
        clothing_color_id: 'sky',
        expires_at: NOW + 60000,
        has_glasses: null,
        has_headphones: null,
      },
    );
    const backfilled = upgradeDb
      .prepare(`SELECT zone_instance_id FROM multiplayer_entities WHERE entity_id = 'legacy-entity'`)
      .get() as { zone_instance_id: string } | undefined;
    assert.equal(backfilled?.zone_instance_id, 'zone:office-main');

    const integrity = upgradeDb.prepare('PRAGMA integrity_check;').get() as { integrity_check: string };
    assert.equal(integrity.integrity_check, 'ok');
    const fkViolations = upgradeDb.prepare('PRAGMA foreign_key_check;').all();
    assert.deepEqual(fkViolations, []);
  } finally {
    upgradeDb.close();
  }
});
