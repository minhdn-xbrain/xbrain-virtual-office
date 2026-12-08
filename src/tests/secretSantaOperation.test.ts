import assert from 'node:assert/strict';
import test from 'node:test';
import {
  prepareSantaAction,
  prepareSantaGift,
  projectSantaGift,
  type SantaRecord,
} from '../../shared/office/secretSantaOperation';
import type { AssetGift } from '../kernel/types/assetGift';

test('Secret Santa transaction preparation requires live permissions, pinned price and private views', async () => {
  let row: SantaRecord | null = null;
  const repo = {
    async find() {
      return row;
    },
    async eligible(ids: readonly string[]) {
      return new Set(ids.filter((id) => id !== 'inactive'));
    },
  };
  const owner = { id: 'owner', activeEmployee: true, canManageCampaigns: true };
  const employee = (id: string) => ({ id, activeEmployee: true, canManageCampaigns: false });
  const id = 'office-santa';
  const create = {
    type: 'create' as const,
    options: {
      id,
      title: 'Office Santa',
      enrollmentDeadline: 10,
      giftDeadline: 20,
      maxBudget: 100,
      revealPolicy: 'at-completion' as const,
    },
  };
  assert.equal((await prepareSantaAction(employee('a'), create, 1, repo)).ok, false);
  const created = await prepareSantaAction(owner, create, 1, repo);
  assert.ok(created.ok && created.write);
  assert.equal(created.write.expectedRevision, null);
  row = created.write.next;
  for (const person of ['a', 'b', 'inactive']) {
    const joined = await prepareSantaAction(employee(person), { type: 'join', id }, 1, repo);
    assert.ok(joined.ok && joined.write);
    assert.equal(joined.write.expectedRevision, row.revision);
    row = joined.write.next;
  }
  assert.equal(
    (await prepareSantaAction({ ...owner, canManageCampaigns: false }, { type: 'assign', id }, 10, repo)).ok,
    false,
  );
  const assigned = await prepareSantaAction(owner, { type: 'assign', id }, 10, repo);
  assert.ok(assigned.ok && assigned.write);
  assert.deepEqual(assigned.write.next.state.participants, ['a', 'b']);
  assert.equal('assignedRecipient' in assigned.view, false);
  row = assigned.write.next;
  const gift: AssetGift = {
    id: 'gift-1',
    sender: { id: 'a', displayName: 'A' },
    recipient: { id: 'b', displayName: 'B' },
    source: 'shop',
    status: 'pending',
    wrapping: 'classic',
    message: '',
    totalPaid: 100,
    expiresAt: 90,
    settledAt: null,
    createdAt: 12,
    lines: [
      { itemId: 'k', quantity: 1, unitPrice: 100, nameVi: 'Quà', instance: { assetId: 'only-a', expectedLevel: 0 } },
    ],
  };
  assert.equal(prepareSantaGift(row, employee('a'), { ...gift, totalPaid: 101 }, true, 12).ok, false);
  assert.equal(prepareSantaGift(row, employee('a'), gift, false, 12).ok, false);
  assert.equal(
    prepareSantaGift(row, employee('a'), { ...gift, recipient: { id: 'outsider', displayName: 'Other' } }, true, 12).ok,
    false,
  );
  const ready = prepareSantaGift(row, employee('a'), gift, true, 12);
  assert.ok(ready.ok && ready.write);
  assert.equal(ready.write.expectedRevision, row.revision);
  assert.equal(ready.write.binding?.giftId, gift.id);
  row = ready.write.next;
  assert.equal(prepareSantaGift(row, employee('a'), { ...gift, id: 'another' }, true, 12).ok, false);
  const masked = projectSantaGift(gift, 'b', row.state);
  assert.equal(masked?.sender.displayName, 'Secret Santa');
  assert.equal(masked?.lines[0].instance, undefined);
  assert.equal(projectSantaGift(gift, 'owner', row.state), null);
  const finished = await prepareSantaAction(owner, { type: 'complete', id }, 20, repo);
  assert.ok(finished.ok && finished.write);
  assert.equal(projectSantaGift(gift, 'b', finished.write.next.state)?.sender.id, 'a');
  assert.equal(
    projectSantaGift(gift, 'b', { ...finished.write.next.state, revealPolicy: 'never' })?.sender.id,
    'anonymous:secret-santa',
  );
});
