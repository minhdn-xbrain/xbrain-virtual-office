import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCommandIntent } from '../../worker/services/commandIntent';
import { applyOfficeCommand } from '../../shared/office/officeCommands';
import { createDefaultOfficeWorldState, createDefaultPlayerProfile } from '../../shared/world/persistenceDefaults';
import { createEmptyDeskSlots, isClaimableA02Desk } from '../modules/customization';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';

const now = Date.UTC(2026, 11, 4);
const playerId = 'desk-editor-test';
const desk = OFFICE_MAP_DATA.desks.find(isClaimableA02Desk)!;
const itemId = 'decor-cactus-mini';

test('a stale desk save cannot erase another edit, and a retry does not apply twice', () => {
  const profile = {
    ...createDefaultPlayerProfile(playerId, now),
    inventory: [{ itemId, quantity: 1, acquiredAt: now }],
  };
  const claimed = applyOfficeCommand(
    profile,
    createDefaultOfficeWorldState(false, now),
    {
      type: 'CLAIM_DESK',
      playerId,
      idempotencyKey: 'claim',
      clientTimestamp: now,
      payload: { deskId: desk.id, playerName: 'Desk editor' },
    },
    now,
  );
  assert.equal(claimed.ok, true);
  const version = claimed.world.deskLayouts[desk.id].version;
  const first = {
    type: 'SAVE_DESK_LAYOUT' as const,
    playerId,
    idempotencyKey: 'first-edit',
    clientTimestamp: now,
    payload: { deskId: desk.id, expectedVersion: version, slots: { ...createEmptyDeskSlots(), slot_01: itemId } },
  };
  const saved = applyOfficeCommand(claimed.profile, claimed.world, first, now);
  assert.equal(saved.ok, true, saved.errorVi);
  const replay = applyOfficeCommand(saved.profile, saved.world, first, now);
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.world.deskLayouts[desk.id].version, version + 1);
  const stale = applyOfficeCommand(
    saved.profile,
    saved.world,
    {
      ...first,
      idempotencyKey: 'second-tab',
      payload: { ...first.payload, slots: createEmptyDeskSlots() },
    },
    now,
  );
  assert.equal(stale.ok, false, 'stale layout must be rejected');
  assert.deepEqual(stale.world.deskLayouts[desk.id], saved.world.deskLayouts[desk.id]);
  assert.deepEqual(stale.profile.deskPlacementAssetIds, saved.profile.deskPlacementAssetIds);
  const retried = applyOfficeCommand(
    stale.profile,
    stale.world,
    {
      ...first,
      idempotencyKey: 'second-tab-rebased',
      payload: { ...first.payload, expectedVersion: version + 1, slots: createEmptyDeskSlots() },
    },
    now,
  );
  assert.equal(retried.ok, true);
  assert.equal(retried.world.deskLayouts[desk.id].slots.slot_01, null);
});

test('the Worker preserves a valid optional desk version and rejects invalid versions', () => {
  const payload = { deskId: desk.id, slots: createEmptyDeskSlots() };
  const parse = (input: object) =>
    parseCommandIntent(
      {
        command: { type: 'SAVE_DESK_LAYOUT', idempotencyKey: 'test-layout', payload: input },
      },
      playerId,
    );
  const current = parse({ ...payload, expectedVersion: 2 });
  assert.equal(current.type, 'SAVE_DESK_LAYOUT');
  assert.equal((current.payload as { expectedVersion?: number }).expectedVersion, 2);
  assert.throws(() => parse({ ...payload, expectedVersion: -1 }));
  assert.throws(() => parse({ ...payload, expectedVersion: 1.5 }));
  assert.equal(parse(payload).type, 'SAVE_DESK_LAYOUT');
});
