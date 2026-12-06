import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignSanta,
  closeSanta,
  confirmSantaGift,
  createSantaCampaign,
  enrollSanta,
  summarizeSanta,
} from '../modules/social/domain/secretSanta';

test('Secret Santa requires opted-in eligible participants and preserves private non-self assignments', () => {
  const created = createSantaCampaign(
    'admin',
    {
      id: 'sample-santa',
      title: 'Quà cuối năm',
      enrollmentDeadline: 100,
      giftDeadline: 200,
      maxBudget: 25,
      revealPolicy: 'at-completion',
    },
    0,
  );
  assert.ok(created.ok);
  let state = created.state;
  for (const id of ['a', 'b', 'c', 'disabled']) {
    const result = enrollSanta(state, id, true, 50);
    assert.ok(result.ok);
    state = result.state;
  }
  assert.equal(enrollSanta(state, 'late', true, 100).ok, false);
  assert.equal(enrollSanta(state, 'guest:invalid', true, 50).ok, false);
  const active = new Set(['a', 'b', 'c']);
  assert.equal(assignSanta(state, 'b', active, 100).ok, false);
  assert.equal(assignSanta(state, 'admin', active, 99).ok, false);
  const assigned = assignSanta(state, 'admin', active, 100, (max) => max - 1);
  assert.ok(assigned.ok);
  const saved = JSON.parse(JSON.stringify(assigned.state)) as typeof state;
  assert.equal(assignSanta(saved, 'admin', active, 100).ok, false);
  assert.ok(saved.assignments.every((row) => row.senderId !== row.recipientId));
  assert.equal(new Set(saved.assignments.map((row) => row.recipientId)).size, 3);
  assert.equal(summarizeSanta(saved, 'outsider').assignedRecipient, undefined);
  assert.equal(summarizeSanta(saved, 'disabled').enrolled, false);
  assert.equal(summarizeSanta(saved, 'b').senderAfterReveal, undefined);
  assert.equal(confirmSantaGift(saved, 'a', 'c', 'gift-1', 10, 110).ok, false);
  assert.equal(confirmSantaGift(saved, 'a', 'b', 'gift-1', 26, 110).ok, false);
  const delivered = confirmSantaGift(saved, 'a', 'b', 'gift-1', 25, 110);
  assert.ok(delivered.ok);
  assert.equal(confirmSantaGift(delivered.state, 'a', 'b', 'gift-2', 5, 110).ok, false);
  assert.equal(closeSanta(delivered.state, 'admin', 150).ok, false);
  const ended = closeSanta(delivered.state, 'admin', 201);
  assert.ok(ended.ok);
  assert.equal(summarizeSanta(ended.state, 'b').senderAfterReveal, 'a');
  assert.equal(summarizeSanta({ ...ended.state, revealPolicy: 'never' }, 'b').senderAfterReveal, undefined);
});
