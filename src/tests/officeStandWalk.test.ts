import assert from 'node:assert/strict';
import test from 'node:test';
import { bootstrapOffice } from '../app/bootstrap';
import { loginGuest, logout } from '../app/sessionLifecycle';
import type { NetworkEvents, NetworkPort } from '../kernel/ports/NetworkPort';
import { inputManager } from '../world/engine/input/InputManager';
import { computeSafeStandPosition } from '../world/engine/interaction';
import { handleFloorWalkClick } from '../world/engine/interaction/officeInteractionRuntime';
import { movementCoordinator } from '../world/engine/movement/MovementCoordinator';
import { officeNavigationAdapter } from '../world/engine/movement/navigationAdapter';
import { playerRuntime } from '../world/engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import { useWorldStore } from '../world/store/useWorldStore';

test('a single floor click while seated survives the room’s authoritative stand update', async (t) => {
  let events: NetworkEvents = {};
  const released: string[] = [];
  const network: NetworkPort = {
    mode: 'multiplayer',
    localPlayerId: 'stand-walk-guest',
    async connect(_payload, listeners) {
      events = listeners ?? {};
    },
    disconnect() {},
    getOnlineCount: () => 1,
    getOccupiedChairs: () => ({}),
    releaseChair(chairId) {
      released.push(chairId);
    },
    requestSitChair: () => true,
    updateLocalTransform() {},
    sendChatMessage: () => null,
    triggerEmote() {},
  };

  bootstrapOffice(network);
  assert.deepEqual(await loginGuest('Stand Walk QA'), { ok: true });
  inputManager.updateContext({ screen: 'playing' });
  t.after(async () => {
    await logout();
    inputManager.updateContext({ screen: 'title' });
  });
  assert.ok(events.onLocalChairChange);
  assert.ok(events.onPositionReset);
  const chair = OFFICE_MAP_DATA.chairs.find(({ id }) => id === 'chair-p1-n-0');
  const target = OFFICE_MAP_DATA.zoneAnchors.find(({ zoneId }) => zoneId === 'A01');
  assert.ok(chair);
  assert.ok(target);
  const stand = computeSafeStandPosition(chair, OFFICE_MAP_DATA);
  const expected = officeNavigationAdapter.planFloorWalk(stand.x, stand.z, target.x, target.z, OFFICE_MAP_DATA);
  assert.ok(expected.ok && !expected.usedFallback);

  events.onLocalChairChange(chair.id, { x: chair.x, y: 0, z: chair.z, rotationY: chair.facingYaw });
  assert.equal(useWorldStore.getState().sittingChairId, chair.id);
  handleFloorWalkClick(target.x, target.z);
  assert.deepEqual(released, [chair.id], 'one click must release the occupied chair once');
  assert.equal(useWorldStore.getState().sittingChairId, chair.id, 'wait for the room to authorize standing');

  events.onLocalChairChange(null, { ...stand, y: 0, rotationY: chair.facingYaw });
  assert.equal(useWorldStore.getState().sittingChairId, null);
  assert.equal(playerRuntime.sitting, false);
  assert.equal(playerRuntime.x, stand.x);
  assert.equal(playerRuntime.z, stand.z);
  const route = movementCoordinator.getState();
  assert.equal(
    route.mode,
    'walk-to-point',
    'the clicked route must survive committing the authoritative stand position',
  );
  assert.equal(route.active, true);
  assert.deepEqual(route.destination, expected.destination);
  assert.deepEqual(route.path, expected.path);

  const spawn = OFFICE_MAP_DATA.spawnPoint;
  events.onPositionReset({ x: spawn.x, y: 0, z: spawn.z, rotationY: spawn.rotationY });
  assert.equal(movementCoordinator.getState().mode, 'idle', 'an actual authoritative position reset must still cancel');
  assert.equal(playerRuntime.autoApproachActive, false);
});
