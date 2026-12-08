import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { projectMarket } from '../../shared/office/marketOperation';
import {
  MARKET_FEE_PERCENT,
  MARKET_LIFETIME_MS,
  MARKET_MAX_OPEN_PER_SELLER,
  MARKET_RESULT_LIMIT,
  type MarketListing,
} from '../../src/kernel/types/marketplace';
import { marketProjection, marketWrites } from '../database/marketRepository';
import { getLocalD1Proxy } from './localD1Proxy';

const actor = 'me';
function listing(
  id: string,
  sellerId: string,
  createdAt: number,
  status: MarketListing['status'] = 'open',
): MarketListing {
  return {
    id,
    sellerId,
    sellerName: sellerId,
    itemId: 'gift-iced-milk-coffee',
    itemName: 'Cà phê sữa đá',
    quantity: 1,
    price: 20,
    feePercent: MARKET_FEE_PERCENT,
    status,
    createdAt,
    expiresAt: createdAt + MARKET_LIFETIME_MS,
    settledAt: status === 'open' ? null : createdAt + 1,
  };
}

const mine = {
  ...listing('mine', actor, 1),
  itemId: 'decor-cactus-pink',
  itemName: 'Xương rồng hồng',
  heldAsset: {
    assetId: 'private-cactus-instance',
    itemId: 'decor-cactus-pink',
    quantity: 1,
    acquiredAt: 1,
    kind: 'instance',
    source: 'starter',
    definitionVersion: 1,
    enhancement: 1,
  },
} satisfies MarketListing;
const myClosed = listing('my-closed', actor, 500, 'cancelled');
const foreignClosed = listing('other-closed', 'seller-0', 501, 'cancelled');
const foreign = Array.from({ length: MARKET_RESULT_LIMIT }, (_, index) =>
  listing(
    `other-${String(index).padStart(3, '0')}`,
    `seller-${Math.floor(index / MARKET_MAX_OPEN_PER_SELLER)}`,
    index === MARKET_RESULT_LIMIT - 2 ? MARKET_RESULT_LIMIT + 1 : index + 2,
  ),
);
const newestTie = [foreign.at(-1)!, foreign.at(-2)!];
const sparse = [mine, myClosed, foreignClosed, ...newestTie];

function assertSparse(projected: MarketListing[]) {
  assert.deepEqual(
    projected.map(({ id }) => id).sort(),
    [...newestTie.map(({ id }) => id), mine.id, myClosed.id].sort(),
  );
  assert.equal(projected.at(-1)?.id, myClosed.id, 'own closed records remain available only after open records');
  const ownOpen = projected.find(({ id }) => id === mine.id);
  assert.equal(ownOpen?.heldAsset ?? null, null, 'projection must not disclose the held inventory instance');
  assert.equal(ownOpen?.enhancement, 1, 'display enhancement must remain available without the held instance');
}

function assertFull(projected: MarketListing[]) {
  assert.equal(projected.length, MARKET_RESULT_LIMIT, 'projection keeps the existing result cap');
  assert.ok(
    projected.some(({ id, status }) => id === mine.id && status === 'open'),
    'the older own open listing must remain visible and cancellable at the result cap',
  );
  assert.deepEqual(
    projected.filter(({ sellerId }) => sellerId !== actor).map(({ id }) => id),
    foreign
      .slice(1)
      .reverse()
      .map(({ id }) => id),
    'foreign open rows keep timestamp and ID ordering; only the oldest is displaced',
  );
  assert.ok(projected.every(({ status }) => status === 'open'));
}

test('local market projection retains an older own open listing at the result cap', () => {
  assertSparse(projectMarket(sparse, actor));
  assertFull(projectMarket([mine, myClosed, foreignClosed, ...foreign], actor));
});

test('D1 market projection retains an older own open listing at the result cap', { timeout: 120_000 }, async (t) => {
  const scratch = await mkdtemp(join(tmpdir(), 'xbrain-market-projection-'));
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
  const {
    env: { DB: db },
    dispose,
  } = await getLocalD1Proxy(scratch);
  try {
    const sellers = [...new Set([actor, ...foreign.map(({ sellerId }) => sellerId)])];
    await db.batch(
      sellers.map((seller) =>
        db
          .prepare(
            `INSERT INTO employee_accounts
         (id, username, display_name, password_hash, avatar_preset_id, clothing_color_id, created_at)
         VALUES (?, ?, ?, 'local-qa-fixture', 'minh', 'sky', 1)`,
          )
          .bind(seller, seller, seller),
      ),
    );
    const insert = async (rows: MarketListing[]) => {
      for (let offset = 0; offset < rows.length; offset += 25) {
        await db.batch(rows.slice(offset, offset + 25).flatMap((row) => marketWrites(db, null, row)));
      }
    };
    const project = async (): Promise<MarketListing[]> => {
      const raw = await db
        .prepare(`SELECT ${marketProjection} FROM (SELECT ? AS player_id) p`)
        .bind(actor)
        .first<string>('market_listings');
      assert.ok(raw);
      return JSON.parse(raw);
    };

    await insert(sparse);
    assertSparse(await project());
    await insert(foreign.slice(0, -2));
    assertFull(await project());
  } finally {
    await dispose();
  }
});
