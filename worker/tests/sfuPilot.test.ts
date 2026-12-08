import assert from 'node:assert/strict';
import test from 'node:test';
import type { Env } from '../env';
import { messageText, serverMessage } from '../../shared/multiplayer/protocol/messages';
import { ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';
import { SfuPilotQuotaController } from '../realtime/sfu/SfuPilotQuotaController';
import {
  hasSfuPilotConfig,
  sfuPilotCohort,
  sfuPilotDelivery,
  sfuPilotLeaseFields,
  sfuPilotPolicy,
} from '../realtime/sfu/PilotPolicy';

const now = Date.UTC(2040, 1, 1, 12);
const origin = 'https://develop-office.fixture.workers.dev';
const actorA = 'guest:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actorB = 'guest:bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
const ordinaryActor = 'guest:cccccccc-cccc-4ccc-accc-cccccccccccc';
const offPilotEmployee = 'employee:dddddddd-dddd-4ddd-bddd-dddddddddddd';
const env = {
  REALTIME_SFU_ENABLED: 'true',
  REALTIME_SFU_PILOT_ENABLED: 'true',
  REALTIME_SFU_APP_ID: 'app',
  REALTIME_SFU_APP_SECRET: 'fixture',
  REALTIME_SFU_DAILY_BYTES: '50000000',
  REALTIME_SFU_PILOT_ORIGIN: origin,
  REALTIME_SFU_PILOT_EXPIRES_AT: new Date(now + 600_000).toISOString(),
  REALTIME_SFU_PILOT_ACTOR_IDS: `${actorA},${actorB}`,
} as Env;

test('pilot disabled by default; either switch, strict Preview origin, authorization and lease all fail closed', () => {
  for (const override of [
    { REALTIME_SFU_ENABLED: undefined },
    { REALTIME_SFU_PILOT_ENABLED: 'false' },
    { REALTIME_SFU_APP_ID: ' ' },
    { REALTIME_SFU_APP_SECRET: undefined },
    { REALTIME_SFU_DAILY_BYTES: '0' },
    { REALTIME_SFU_DAILY_BYTES: 'NaN' },
    { REALTIME_SFU_PILOT_ORIGIN: 'https://office.fixture.workers.dev' },
    { REALTIME_SFU_PILOT_ORIGIN: origin + '/' },
    { REALTIME_SFU_PILOT_ORIGIN: undefined },
    { REALTIME_SFU_PILOT_EXPIRES_AT: '2040-02-31T12:10:00Z' },
    { REALTIME_SFU_PILOT_EXPIRES_AT: '2040-02-01T12:10:00+00:00' },
    { REALTIME_SFU_PILOT_EXPIRES_AT: new Date(now).toISOString() },
    { REALTIME_SFU_PILOT_EXPIRES_AT: new Date(now + 1_800_001).toISOString() },
    { REALTIME_SFU_PILOT_ACTOR_IDS: `${actorA},${actorA}` },
    { REALTIME_SFU_PILOT_ACTOR_IDS: `${actorA},${offPilotEmployee}` },
    { REALTIME_SFU_PILOT_ACTOR_IDS: 'duplicate-display-name,another-nickname' },
    { REALTIME_SFU_PILOT_ACTOR_IDS: 'a,b,c,d,e,f' },
    { REALTIME_SFU_PILOT_ACTOR_IDS: 'a,' },
    { REALTIME_SFU_PILOT_MAX_HZ: '500' },
  ]) {
    assert.equal(sfuPilotPolicy({ ...env, ...override }, now), null);
  }
  assert.equal(sfuPilotPolicy({} as Env, now), null);
  assert.equal(sfuPilotPolicy(env, now)?.capHz, 20);
  assert.equal(sfuPilotPolicy({ ...env, REALTIME_SFU_PILOT_MAX_HZ: '40' }, now)?.capHz, 40);
  assert.equal(sfuPilotPolicy(env, now + 600_000), null);
});

test('cohort ignores ordinary users and wrong origins, disables duplicate or solo sessions, and withdraws privately', () => {
  const a = { actor: actorA, origin };
  const b = { actor: actorB, origin };
  const ordinary = { actor: ordinaryActor, origin };
  const wrong = { actor: b.actor, origin: 'https://office.fixture.workers.dev' };
  const cohort = (members: (typeof a)[], at = now) =>
    sfuPilotCohort(
      sfuPilotPolicy(env, at),
      members,
      (m) => m.actor,
      (m) => m.origin,
    );
  assert.deepEqual(cohort([ordinary, a, wrong]), []);
  assert.deepEqual(cohort([ordinary, a, { ...a }, b]), []);
  assert.deepEqual(cohort([ordinary, a, b], now + 600_000), []);
  assert.deepEqual(cohort([ordinary, a, b, wrong]), [a, b]);
  assert.equal(sfuPilotDelivery(a, [a, b], 20, false), 'private');
  assert.equal(sfuPilotDelivery(ordinary, [a, b], 20, false), 'none');
  assert.equal(sfuPilotDelivery(wrong, [a, b], 20, false), 'none');
  assert.equal(sfuPilotDelivery(a, [a, b], 0, true), 'revoke');
  assert.equal(sfuPilotDelivery(ordinary, [a, b], 0, false), 'none');
});

test('minute reservation uses maximum five-admitted-actor fanout and handles daily limits, caps, and reload', () => {
  const table = new Map<number, { day: number; bytes: number; hz: number }>();
  const sql = {
    exec(query: string, ...args: number[]) {
      assert.match(query, /sfu_pilot_budget/);
      let rows: unknown[] = [];
      if (query.startsWith('DELETE')) {
        for (const [key, entry] of table) if (entry.day < args[0]) table.delete(key);
      } else if (query.startsWith('INSERT')) {
        table.set(args[0], { day: args[1], bytes: args[2], hz: args[3] });
      } else if (query.startsWith('SELECT COALESCE')) {
        rows = [{ used: [...table.values()].filter(({ day }) => day === args[0]).reduce((n, x) => n + x.bytes, 0) }];
      } else if (query.startsWith('SELECT hz') && table.has(args[0])) {
        rows = [table.get(args[0])];
      }
      return { toArray: () => rows };
    },
  } as unknown as SqlStorage;
  const budget = 12_288_000;
  const quota = new SfuPilotQuotaController(sql, String(budget));
  assert.equal(quota.rate(1, 20, now), 0);
  assert.equal(quota.rate(6, 20, now), 0);
  assert.equal(table.size, 0);
  assert.equal(quota.rate(2, 20, now), 20);
  assert.equal(quota.rate(5, 40, now), 20);
  assert.equal(table.get(Math.floor(now / 60_000))?.bytes, budget);
  assert.equal(new SfuPilotQuotaController(sql, String(budget)).rate(2, 20, now), 20);
  assert.equal(new SfuPilotQuotaController(sql, String(budget - 1)).rate(2, 20, now), 0);
  assert.equal(quota.rate(2, 20, now + 60_000), 0);
  assert.equal(quota.rate(2, 20, now + 86_400_000), 20);
  assert.equal(table.size, 1);

  const roomy = new SfuPilotQuotaController(sql, '100000000');
  assert.equal(roomy.rate(2, 40, now + 86_460_000), 40);
  assert.equal(roomy.rate(2, 20, now + 86_460_000), 20);
});

test('only admitted pilot events advertise a bounded optional lease; ordinary wire remains compatible', () => {
  const normal = {
    type: 'ROOM_SNAPSHOT' as const,
    roomId: 'office' as const,
    playerId: 'a',
    epoch: 'epoch',
    visibilityRadius: 14,
    sfuHz: 0,
  };
  assert.deepEqual(sfuPilotLeaseFields(0, now + 60_000, now), {});
  assert.deepEqual(sfuPilotLeaseFields(20, now, now), {});
  assert.deepEqual(sfuPilotLeaseFields(20, now + 60_001, now), {});
  const ordinary = serverMessage.parse(JSON.parse(messageText(normal)));
  assert.equal('sfuExpiresAt' in ordinary, false);
  assert.equal('sfuLeaseMs' in ordinary, false);
  const lease = sfuPilotLeaseFields(20, now + 45_000, now);
  assert.deepEqual(lease, { sfuExpiresAt: now + 45_000, sfuLeaseMs: 45_000 });
  const live = serverMessage.parse(JSON.parse(messageText({ ...normal, sfuHz: 20, ...lease })));
  assert.equal(live.type === 'ROOM_SNAPSHOT' && live.sfuLeaseMs, 45_000);
  const peers = serverMessage.parse(JSON.parse(messageText({ type: 'SFU_PEERS', hz: 20, peers: [], ...lease })));
  assert.equal(peers.type === 'SFU_PEERS' && peers.sfuExpiresAt, now + 45_000);
});

test('any pilot marker retains fail-closed pilot mode; no marker preserves legacy mode selection', () => {
  const legacy = {
    REALTIME_SFU_ENABLED: 'true',
    REALTIME_SFU_APP_ID: 'app',
    REALTIME_SFU_APP_SECRET: 'fixture',
    REALTIME_SFU_DAILY_BYTES: '1000000000',
  } as Env;
  assert.equal(hasSfuPilotConfig(legacy), false);
  assert.equal(hasSfuPilotConfig({} as Env), false);
  assert.equal(hasSfuPilotConfig({ ...legacy, REALTIME_SFU_PILOT_ENABLED: 'false' }), true);
  assert.equal(hasSfuPilotConfig({ ...legacy, REALTIME_SFU_PILOT_ORIGIN: '' }), true);
  assert.equal(hasSfuPilotConfig({ ...legacy, REALTIME_SFU_PILOT_EXPIRES_AT: '' }), true);
  assert.equal(sfuPilotPolicy({ ...legacy, REALTIME_SFU_PILOT_ENABLED: 'false' }, now), null);
  const peers = serverMessage.parse(
    JSON.parse(messageText({ type: 'SFU_PEERS', hz: 40, sfuMode: 'legacy', peers: [] })),
  );
  assert.equal(peers.type === 'SFU_PEERS' && peers.sfuMode, 'legacy');
  assert.equal('sfuExpiresAt' in peers, false);
});

test('snapshot and peer messages accept the same optional SFU lease fields and bounds', () => {
  const packets = [
    { type: 'ROOM_SNAPSHOT', roomId: 'office', playerId: 'a', epoch: 'e', visibilityRadius: 14, sfuHz: 20 },
    { type: 'SFU_PEERS', hz: 20, peers: [] },
  ];
  for (const fields of packets) {
    const packet = { v: ROOM_PROTOCOL_VERSION, ...fields };
    assert.deepEqual(serverMessage.parse(packet), packet);
    for (const sfuLeaseMs of [1, 60_000]) {
      const lease = { sfuMode: 'legacy', sfuExpiresAt: 0, sfuLeaseMs };
      assert.deepEqual(serverMessage.parse({ ...packet, ...lease }), { ...packet, ...lease });
    }
    for (const lease of [{ sfuLeaseMs: 0 }, { sfuLeaseMs: 60_001 }, { sfuExpiresAt: -1 }, { sfuMode: 'pilot' }]) {
      assert.equal(serverMessage.safeParse({ ...packet, ...lease }).success, false);
    }
  }
});
