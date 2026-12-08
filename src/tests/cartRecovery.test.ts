import assert from 'node:assert/strict';
import test from 'node:test';
import { createCartRecovery } from '../modules/commerce/services/cartRecovery';

const cloud = { actorId: 'fixture-A', runtime: 'cloudflare' } as const;
const attempt = {
  key: 'cart:36ba8d16-9fed-44c9-9be5-505b948376bf',
  lines: [{ itemId: 'gift-iced-milk-coffee', quantity: 1, expectedUnitPrice: 35 }],
};

function fakeStorage() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
  return { storage, data };
}

test('pending cart recovery restores the exact original quote only in the same actor and runtime', () => {
  const { storage } = fakeStorage();
  const first = createCartRecovery(cloud, () => storage);
  assert.deepEqual(first.read(), { status: 'empty' });
  assert.equal(first.begin(attempt), true);
  const reloaded = createCartRecovery(cloud, () => storage);
  assert.deepEqual(reloaded.read(), { status: 'pending', attempt });
  const otherAttempt = { ...attempt, key: 'cart:fd8eac89-e853-4172-8cb8-40b58ff5ce8a' };
  assert.equal(reloaded.begin(otherAttempt), false);
  assert.deepEqual(reloaded.complete(otherAttempt.key), { status: 'pending', attempt });
  assert.deepEqual(createCartRecovery({ ...cloud, actorId: 'fixture-B' }, () => storage).read(), { status: 'empty' });
  assert.deepEqual(createCartRecovery({ ...cloud, runtime: 'local' }, () => storage).read(), { status: 'empty' });
  assert.deepEqual(reloaded.complete(attempt.key), { status: 'empty' });
  assert.deepEqual(first.read(), { status: 'empty' });
});

test('malformed recovery or unavailable storage must not start a new attempt', () => {
  const { storage, data } = fakeStorage();
  const recovery = createCartRecovery(cloud, () => storage);
  const inaccessible = createCartRecovery(cloud, () => {
    throw new Error('browser storage is unavailable');
  });
  assert.deepEqual(inaccessible.read(), { status: 'blocked' });
  assert.equal(inaccessible.begin(attempt), false);
  assert.equal(recovery.begin({ ...attempt, lines: [...attempt.lines, ...attempt.lines] }), false);
  assert.equal(recovery.begin(attempt), true);
  const key = [...data.keys()][0];
  storage.setItem(key, '{"key":"tampered","lines":[]}');
  assert.deepEqual(recovery.read(), { status: 'blocked' });
  assert.equal(recovery.begin(attempt), false);
  assert.deepEqual(recovery.complete(attempt.key), { status: 'blocked' });
  const cannotWrite = createCartRecovery(cloud, () => ({
    ...storage,
    getItem: () => null,
    setItem: () => {
      throw new Error('storage quota exceeded');
    },
  }));
  assert.equal(cannotWrite.begin(attempt), false);
});

test('failed cleanup keeps the existing operation key recoverable', () => {
  const { storage } = fakeStorage();
  const recovery = createCartRecovery(cloud, () => ({
    ...storage,
    removeItem: () => {
      throw new Error('storage disabled');
    },
  }));
  assert.equal(recovery.begin(attempt), true);
  assert.deepEqual(recovery.complete(attempt.key), { status: 'pending', attempt });
});
