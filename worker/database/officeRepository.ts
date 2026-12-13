import { createDefaultOfficeWorldState, createDefaultPlayerProfile } from '../../shared/world/persistenceDefaults';
import { isOfficeWorld, isPlayerProfile } from '../../src/infrastructure/persistence/officeSaveValidation';
import { MAX_RECENT_SHOP_ORDERS } from '../../src/kernel/types/inventory';
import { getIsoWeekKey } from '../../src/kernel/types/dateKeys';
import { normalizeCommunityGoal } from '../../src/modules/activities/quests/domain/communityGoal';
import type { EconomyCommandResult, OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import { evaluateUnlockedAchievements } from '../../src/modules/activities/achievements/domain/achievements';
import { normalizeDailyQuestsAndHidden } from '../../src/modules/activities/quests/domain/dailyQuests';
import { normalizeDailyCaps } from '../../src/modules/economy/domain/gameCaps';
import { MAX_TRANSACTION_HISTORY } from '../../src/modules/economy/domain/wallet';
import { buildDeskOwnerRegistry } from '../../src/modules/inventory/domain/deskOwnership';
import { inventoryFromAssets, migrateInventoryAssets } from '../../src/modules/inventory/domain/inventoryAssets';

import { assetRowInsert, inventoryAssetProjection, inventoryAssetWrites } from './inventoryAssetRepository';
import { shopOfferProjection } from './shopOfferRepository';
import { marketProjection } from './marketRepository';
import { giftBoxProjection } from './assetGiftRepository';

const encode = JSON.stringify;
const changed = (before: unknown, next: unknown) => encode(before) !== encode(next);

function splitProfile(profile: PlayerProfileState) {
  const {
    walletBalance,
    transactions,
    inventory,
    inventoryAssets,
    equippedPet,
    recentShopOrders,
    assetGifts: _giftBox,
    marketListings: _market,
    shopOffers: _offers,
    campaignSchedules: _schedules,
    campaignAutomaticDelivery: _campaignAutomaticDelivery,
    quests,
    questsDateKey,
    collectedHiddenIds,
    collectedHiddenIdsDateKey,
    unlockedAchievements,
    claimedAchievements,
    activeBadgeId,
    stats,
    ...core
  } = profile;
  return {
    core,
    walletBalance,
    transactions,
    inventory,
    inventoryAssets,
    equippedPet,
    recentShopOrders,
    quests: { quests, questsDateKey, collectedHiddenIds, collectedHiddenIdsDateKey },
    achievements: { unlockedAchievements, claimedAchievements, activeBadgeId, stats },
  };
}

function splitWorld(world: OfficeWorldState) {
  const {
    deskLayouts,
    deskOwners: _derived,
    leaderboards,
    auditLogs,
    publicShowcases: _showcases,
    commerceMetrics: _metrics,
    ...core
  } = world;
  return { core, deskLayouts, leaderboards, auditLogs };
}

function profileQuery(db: D1Database, playerId: string) {
  return db
    .prepare(
      `
    SELECT p.core_json, w.balance,
      (SELECT created_at FROM transactions WHERE player_id = p.player_id
        AND json_extract(payload, '$.source') = 'community_goal' ORDER BY created_at DESC LIMIT 1) AS last_community_claim, i.items_json, pet.loadout_json, q.state_json AS quests, a.state_json AS achievements,
      (SELECT json_group_array(json(payload)) FROM (
        SELECT payload FROM transactions WHERE player_id = p.player_id
        ORDER BY created_at DESC, rowid DESC LIMIT ?
      )) AS transactions,
      (SELECT json_group_array(json_object(
        'id', orders.order_id, 'createdAt', orders.created_at, 'total', orders.total,
        'lines', json((SELECT json_group_array(json_object(
          'itemId', line.item_id, 'nameVi', line.item_name, 'quantity', line.quantity, 'unitPrice', line.unit_price
        ) ORDER BY line.position)
        FROM shop_order_lines line WHERE line.player_id = orders.player_id AND line.order_id = orders.order_id))
      )) FROM (SELECT player_id, order_id, created_at, total FROM shop_orders
        WHERE player_id = p.player_id ORDER BY created_at DESC, rowid DESC LIMIT ?
      ) orders) AS recent_shop_orders, ${giftBoxProjection}, ${marketProjection}, ${inventoryAssetProjection}, ${shopOfferProjection}
    FROM player_profiles p
    JOIN wallets w USING (player_id) JOIN inventory i USING (player_id)
    JOIN pet_loadouts pet USING (player_id) JOIN quests q USING (player_id)
    JOIN achievements a USING (player_id) WHERE p.player_id = ?
  `,
    )
    .bind(MAX_TRANSACTION_HISTORY, MAX_RECENT_SHOP_ORDERS, playerId);
}

function worldQuery(db: D1Database) {
  return db.prepare(`
    SELECT w.revision, w.state_json, l.state_json AS leaderboards,
      (SELECT json_group_object(desk_id, json(payload)) FROM desk_layouts) AS desk_layouts,
      (SELECT json_group_array(json(payload)) FROM (
        SELECT payload FROM (
          SELECT payload, created_at, rowid FROM audit_logs ORDER BY created_at DESC, rowid DESC LIMIT 250
        ) ORDER BY created_at, rowid
      )) AS audit_logs
    FROM office_world w JOIN leaderboards l ON l.world_id = w.id WHERE w.id = 1
  `);
}

type Row = Record<string, string | number>;

function decodeProfile(row: Row, playerId: string, now: number, timeZone?: string): PlayerProfileState {
  const profile: unknown = {
    ...JSON.parse(String(row.core_json)),
    ...JSON.parse(String(row.quests)),
    ...JSON.parse(String(row.achievements)),
    walletBalance: row.balance,
    transactions: JSON.parse(String(row.transactions)),
    recentShopOrders: JSON.parse(String(row.recent_shop_orders)),
    assetGifts: JSON.parse(String(row.asset_gifts)),
    marketListings: JSON.parse(String(row.market_listings)),
    shopOffers: JSON.parse(String(row.shop_offer_json)),
    inventory: JSON.parse(String(row.items_json)),
    inventoryAssets: JSON.parse(String(row.inventory_assets_json)),
    equippedPet: JSON.parse(String(row.loadout_json)),
  };
  if (!isPlayerProfile(profile, playerId)) throw new Error('Invalid stored player profile');
  const normalized = normalizeDailyQuestsAndHidden(
    {
      ...profile,
      inventory: inventoryFromAssets(profile.inventoryAssets ?? []),
      dailyCaps: normalizeDailyCaps(profile.dailyCaps, now, timeZone),
    },
    now,
    timeZone,
  );
  const legacyClaim = row.last_community_claim;
  const communityClaimWeek =
    normalized.communityClaimWeek ??
    (typeof legacyClaim === 'number' ? getIsoWeekKey(legacyClaim, timeZone) : undefined);
  return {
    ...normalized,
    ...(communityClaimWeek ? { communityClaimWeek } : {}),
    unlockedAchievements: evaluateUnlockedAchievements(normalized),
  };
}

function decodeWorld(row: Row): { world: OfficeWorldState; revision: number } {
  const deskLayouts = JSON.parse(String(row.desk_layouts));
  const world: unknown = {
    ...JSON.parse(String(row.state_json)),
    leaderboards: JSON.parse(String(row.leaderboards)),
    deskLayouts,
    deskOwners: buildDeskOwnerRegistry(deskLayouts),
    auditLogs: JSON.parse(String(row.audit_logs)),
  };
  if (!isOfficeWorld(world) || typeof row.revision !== 'number') throw new Error('Invalid stored office world');
  return { world, revision: row.revision };
}

async function initializeWorld(db: D1Database, now: number, timeZone?: string) {
  const { core, leaderboards } = splitWorld(createDefaultOfficeWorldState(false, now, timeZone));
  await db.batch([
    db
      .prepare('INSERT OR IGNORE INTO office_world (id, state_json, updated_at) VALUES (1, ?, ?)')
      .bind(encode(core), now),
    db.prepare('INSERT OR IGNORE INTO leaderboards (world_id, state_json) VALUES (1, ?)').bind(encode(leaderboards)),
  ]);
}

export async function loadWorld(db: D1Database, timeZone?: string, now = Date.now()) {
  const query = worldQuery(db);
  const row = await query.first<Row>();
  const project = (value: Row) => {
    const snapshot = decodeWorld(value);
    snapshot.world.communityGoal = normalizeCommunityGoal(snapshot.world.communityGoal, now, timeZone);
    return snapshot;
  };
  if (row) return project(row);
  await initializeWorld(db, now, timeZone);
  const initialized = await query.first<Row>();
  if (!initialized) throw new Error('Office world initialization failed');
  return project(initialized);
}

async function initializeProfile(db: D1Database, playerId: string, now: number, timeZone?: string) {
  const state = splitProfile(createDefaultPlayerProfile(playerId, now, timeZone));
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO player_profiles VALUES (?, ?, ?)').bind(playerId, encode(state.core), now),
    db.prepare('INSERT OR IGNORE INTO wallets VALUES (?, ?)').bind(playerId, state.walletBalance),
    db.prepare('INSERT OR IGNORE INTO inventory VALUES (?, ?)').bind(playerId, encode(state.inventory)),
    ...migrateInventoryAssets(playerId, state.inventory, 'starter').map((asset) =>
      assetRowInsert(db, playerId, asset, true),
    ),
    db.prepare('INSERT OR IGNORE INTO pet_loadouts VALUES (?, ?)').bind(playerId, encode(state.equippedPet)),
    db.prepare('INSERT OR IGNORE INTO quests VALUES (?, ?)').bind(playerId, encode(state.quests)),
    db.prepare('INSERT OR IGNORE INTO achievements VALUES (?, ?)').bind(playerId, encode(state.achievements)),
    ledgerEntry(db, playerId, state.transactions[0], true),
  ]);
}

export async function loadProfile(db: D1Database, playerId: string, now = Date.now(), timeZone?: string) {
  const query = profileQuery(db, playerId);
  const row = await query.first<Row>();
  if (row) return decodeProfile(row, playerId, now, timeZone);
  await initializeProfile(db, playerId, now, timeZone);
  const initialized = await query.first<Row>();
  if (!initialized) throw new Error('Player profile initialization failed');
  return decodeProfile(initialized, playerId, now, timeZone);
}

export async function loadOfficeSnapshot(db: D1Database, playerId: string, now: number, timeZone?: string) {
  return readOfficeSnapshot(db, playerId, now, timeZone);
}

export async function loadCommandSnapshot(
  db: D1Database,
  playerId: string,
  key: string,
  now: number,
  timeZone?: string,
) {
  return readOfficeSnapshot(db, playerId, now, timeZone, key);
}

async function readOfficeSnapshot(db: D1Database, playerId: string, now: number, timeZone?: string, key?: string) {
  const queries = [profileQuery(db, playerId), worldQuery(db)];
  if (key !== undefined) {
    queries.push(
      db
        .prepare(
          'SELECT fingerprint, result_json, fingerprint_version FROM command_idempotency WHERE player_id = ? AND idempotency_key = ?',
        )
        .bind(playerId, key),
    );
  }
  let [profile, world, command] = await db.batch<Row>(queries);
  if (!profile.results[0] || !world.results[0]) {
    if (!world.results[0]) await initializeWorld(db, now, timeZone);
    if (!profile.results[0]) await initializeProfile(db, playerId, now, timeZone);
    [profile, world, command] = await db.batch<Row>(queries);
  }
  if (!profile.results[0] || !world.results[0]) throw new Error('Office snapshot is incomplete');
  const row = command?.results[0];
  return {
    ...decodeWorld(world.results[0]),
    profile: decodeProfile(profile.results[0], playerId, now, timeZone),
    recorded: row && {
      fingerprint: String(row.fingerprint),
      version: Number(row.fingerprint_version),
      receipt: row.result_json
        ? (JSON.parse(String(row.result_json)) as Pick<EconomyCommandResult, 'coinsDelta' | 'meta'>)
        : undefined,
    },
  };
}

function ledgerEntry(
  db: D1Database,
  playerId: string,
  transaction: PlayerProfileState['transactions'][number],
  seed = false,
) {
  const insert = seed ? 'INSERT OR IGNORE' : 'INSERT';
  return db
    .prepare(`${insert} INTO transactions VALUES (?, ?, ?, ?)`)
    .bind(playerId, transaction.idempotencyKey, transaction.createdAt, encode(transaction));
}

export function profileWrites(db: D1Database, previous: PlayerProfileState, profile: PlayerProfileState, now: number) {
  const before = splitProfile(previous);
  const next = splitProfile(profile);
  const id = profile.playerId;
  const statements: D1PreparedStatement[] = inventoryAssetWrites(
    db,
    id,
    before.inventoryAssets ?? [],
    next.inventoryAssets ?? [],
  );
  if (changed(before.core, next.core)) {
    statements.push(
      db
        .prepare('UPDATE player_profiles SET core_json = ?, updated_at = ? WHERE player_id = ?')
        .bind(encode(next.core), now, id),
    );
  }
  if (before.walletBalance !== next.walletBalance) {
    statements.push(db.prepare('UPDATE wallets SET balance = ? WHERE player_id = ?').bind(next.walletBalance, id));
  }
  for (const [table, column, last, value] of [
    ['inventory', 'items_json', before.inventory, next.inventory],
    ['pet_loadouts', 'loadout_json', before.equippedPet, next.equippedPet],
    ['quests', 'state_json', before.quests, next.quests],
    // Refresh derived progress before committing a changed profile.
    [
      'achievements',
      'state_json',
      before.achievements,
      {
        ...next.achievements,
        unlockedAchievements: evaluateUnlockedAchievements(profile),
      },
    ],
  ] as const) {
    if (changed(last, value)) {
      statements.push(db.prepare(`UPDATE ${table} SET ${column} = ? WHERE player_id = ?`).bind(encode(value), id));
    }
  }
  const keys = new Set(before.transactions.map((entry) => entry.idempotencyKey));
  for (const entry of next.transactions.filter((transaction) => !keys.has(transaction.idempotencyKey)).reverse()) {
    statements.push(ledgerEntry(db, id, entry));
  }
  const knownOrders = new Set(before.recentShopOrders?.map((order) => order.id));
  const newOrders = (next.recentShopOrders ?? []).filter((order) => !knownOrders.has(order.id)).reverse();
  for (const order of newOrders) {
    statements.push(
      db
        .prepare('INSERT INTO shop_orders (player_id, order_id, created_at, total) VALUES (?, ?, ?, ?)')
        .bind(id, order.id, order.createdAt, order.total),
    );
    for (const [position, line] of order.lines.entries()) {
      statements.push(
        db
          .prepare(
            'INSERT INTO shop_order_lines (player_id, order_id, position, item_id, item_name, quantity, unit_price) VALUES (?, ?, ?, ?, ?, ?, ?)',
          )
          .bind(id, order.id, position, line.itemId, line.nameVi, line.quantity, line.unitPrice),
      );
    }
  }
  return statements;
}

export function worldWrites(
  db: D1Database,
  revision: number,
  previous: OfficeWorldState,
  world: OfficeWorldState,
  now: number,
) {
  const before = splitWorld(previous);
  const next = splitWorld(world);
  const statements = [
    db
      .prepare('UPDATE office_world SET revision = ?, state_json = ?, updated_at = ? WHERE id = 1')
      .bind(revision + 1, encode(next.core), now),
  ];
  if (changed(before.leaderboards, next.leaderboards)) {
    statements.push(
      db.prepare('UPDATE leaderboards SET state_json = ? WHERE world_id = 1').bind(encode(next.leaderboards)),
    );
  }
  for (const deskId of Object.keys(before.deskLayouts)) {
    if (!Object.hasOwn(next.deskLayouts, deskId)) {
      statements.push(db.prepare('DELETE FROM desk_layouts WHERE desk_id = ?').bind(deskId));
    }
  }
  for (const [deskId, layout] of Object.entries(next.deskLayouts)) {
    if (changed(before.deskLayouts[deskId], layout)) {
      statements.push(
        db
          .prepare(
            `INSERT INTO desk_layouts (desk_id, owner_id, payload) VALUES (?, ?, ?)
        ON CONFLICT(desk_id) DO UPDATE SET owner_id = excluded.owner_id, payload = excluded.payload`,
          )
          .bind(deskId, layout.ownerId, encode(layout)),
      );
    }
  }
  const logged = new Set(before.auditLogs.map((entry) => entry.id));
  for (const entry of next.auditLogs) {
    if (!logged.has(entry.id)) {
      statements.push(
        db.prepare('INSERT INTO audit_logs VALUES (?, ?, ?)').bind(entry.id, entry.timestamp, encode(entry)),
      );
    }
  }
  return statements;
}

export function isRevisionConflict(error: unknown): boolean {
  return error instanceof Error && error.message.includes('OFFICE_REVISION_CONFLICT');
}

export function commandReceiptWrite(
  db: D1Database,
  playerId: string,
  key: string,
  fingerprint: string,
  now: number,
  result: EconomyCommandResult,
) {
  return db
    .prepare(
      `INSERT INTO command_idempotency
    (player_id, idempotency_key, fingerprint, created_at, result_json, fingerprint_version) VALUES (?, ?, ?, ?, ?, 2)`,
    )
    .bind(playerId, key, fingerprint, now, encode({ coinsDelta: result.coinsDelta, meta: result.meta }));
}

export function entitlementWrite(
  db: D1Database,
  playerId: string,
  businessKey: string,
  commandId: string,
  now: number,
) {
  return db.prepare('INSERT INTO command_entitlements VALUES (?, ?, ?, ?)').bind(playerId, businessKey, commandId, now);
}

export function isEntitlementConflict(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.includes('command_entitlements.player_id, command_entitlements.business_key')
  );
}
