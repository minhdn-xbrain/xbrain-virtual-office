import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { unstable_splitSqlQuery } from 'wrangler';
import { ApiError } from '../middleware/http';
import { throttleAuth } from '../services/auth';
import { getLocalD1Proxy } from './localD1Proxy';

test('D1 authentication buckets expire independently and enforce the new window under concurrency', async (t) => {
  const scratch = await mkdtemp(join(tmpdir(), 'xbrain-auth-throttle-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const proxy = await getLocalD1Proxy(scratch);
  try {
    const db = proxy.env.DB;
    const migrations = await Promise.all(
      ['0001_identity.sql', '0002_sessions.sql'].map((file) =>
        readFile(new URL(`../../migrations/${file}`, import.meta.url), 'utf8'),
      ),
    );
    await db.batch(migrations.flatMap(unstable_splitSqlQuery).map((sql) => db.prepare(sql)));
    const now = Date.now();
    const account = 'qa-employee';
    const keyFor = (scope: string) => createHash('sha256').update(`employee:${scope}`).digest('hex');
    const ipKey = keyFor('ip:local');
    const accountKey = keyFor(`account:${account}`);
    const request = new Request('http://localhost');
    await db.batch([
      db
        .prepare(
          `WITH RECURSIVE backlog(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM backlog WHERE n < 40)
           INSERT INTO auth_rate_limits (key, expires_at, attempts) SELECT 'backlog-' || n, ?, 1 FROM backlog`,
        )
        .bind(now - 2_000),
      db
        .prepare('INSERT INTO auth_rate_limits (key, expires_at, attempts) VALUES (?, ?, 91), (?, ?, 9)')
        .bind(ipKey, now - 1_000, accountKey, now - 1_000),
    ]);

    await throttleAuth(request, db, 'employee', 90, account);
    const loadBucket = (key: string) =>
      db.prepare('SELECT attempts, expires_at FROM auth_rate_limits WHERE key = ?').bind(key).first<{
        attempts: number;
        expires_at: number;
      }>();
    const ipBucket = await loadBucket(ipKey);
    const accountBucket = await loadBucket(accountKey);
    assert.equal(ipBucket?.attempts, 1);
    assert.equal(accountBucket?.attempts, 1);
    assert.ok(accountBucket.expires_at >= now + 60_000);
    assert.equal(ipBucket.expires_at, accountBucket.expires_at);
    assert.equal(
      await db.prepare('SELECT count(*) AS total FROM auth_rate_limits WHERE expires_at <= ?').bind(now).first('total'),
      8,
    );

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => throttleAuth(request, db, 'employee', 90, account)),
    );
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 7);
    const denied = results.find((result) => result.status === 'rejected');
    assert.ok(denied?.reason instanceof ApiError);
    assert.equal(denied.reason.status, 429);
    assert.equal(denied.reason.code, 'AUTH_RATE_LIMIT');
    assert.deepEqual(await loadBucket(accountKey), { attempts: 9, expires_at: accountBucket.expires_at });
    assert.deepEqual(await loadBucket(ipKey), { attempts: 9, expires_at: ipBucket.expires_at });
  } finally {
    await proxy.dispose();
  }
});
