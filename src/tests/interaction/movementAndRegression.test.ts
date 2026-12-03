import { bootstrapOffice } from '../../app/bootstrap';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PointerGestureManager,
  shouldAllowCanvasWheelZoom,
} from '../../world/engine/camera/pointerGesture';
import {
  getChannelForZone,
  shouldDeliverChatMessage,
} from '../../modules/social';
import { createInitialSnakeState, stepSnakeState, createInitialTetrisState } from '../../modules/activities/minigames';

import { MovementCoordinator } from '../../world/engine/movement/MovementCoordinator';
import { OFFICE_MAP_DATA } from '../../world/map/officeMapData';

bootstrapOffice();

test('13.5.1 MovementCoordinator plans Click-to-Walk paths, handles blocked fallback, replaces routes, and cancels cleanly', () => {
  const mv = new MovementCoordinator();
  const start = OFFICE_MAP_DATA.spawnPoint;
  const a04Anchor = OFFICE_MAP_DATA.zoneAnchors.find((z) => z.zoneId === 'A04')!;

  // Walk to open floor point
  const res1 = mv.walkToFloorPoint(start.x, start.z, a04Anchor.x, a04Anchor.z, OFFICE_MAP_DATA);
  assert.equal(res1.ok, true);
  assert.ok(res1.destination !== null);
  assert.equal(mv.getState().mode, 'walk-to-point');
  assert.equal(mv.isActive(), true);

  // Stepping produces normalized movement vector
  const step1 = mv.step(start.x, start.z);
  assert.equal(step1.moving, true);
  assert.ok(Math.abs(Math.hypot(step1.dirX, step1.dirZ) - 1) < 1e-5);

  // Replacing route with a new Click-to-Walk point fires cancel('new-route') and switches cleanly
  const cancelReasons: string[] = [];
  mv.onCancel((r) => cancelReasons.push(r));
  const a06Anchor = OFFICE_MAP_DATA.zoneAnchors.find((z) => z.zoneId === 'A06')!;
  const res2 = mv.walkToFloorPoint(start.x, start.z, a06Anchor.x, a06Anchor.z, OFFICE_MAP_DATA);
  assert.equal(res2.ok, true);
  assert.deepEqual(cancelReasons, ['new-route']);

  // Clicking a blocked desk center falls back to nearest safe walkable point
  const blockedDesk = OFFICE_MAP_DATA.desks[0];
  const fallbackRes = mv.walkToFloorPoint(
    start.x,
    start.z,
    blockedDesk.x,
    blockedDesk.z,
    OFFICE_MAP_DATA,
  );
  assert.equal(fallbackRes.ok, true);
  assert.equal(fallbackRes.usedFallback, true);

  // Manual WASD cancellation clears active route
  mv.cancel('manual-input');
  assert.equal(mv.isActive(), false);
  assert.equal(mv.getState().mode, 'idle');
});


test('13.6.1 PointerGestureManager separates Shift+Left Drag, Right Drag, and clean Left Click without world-click leakage', () => {
  const pg = new PointerGestureManager(5);

  // 1. Clean left click (movement < 5px) allows world click
  assert.equal(pg.onPointerDown({ button: 0, clientX: 100, clientY: 100, pointerId: 1 }), 'primary-press');
  assert.equal(pg.onPointerMove({ clientX: 102, clientY: 101, pointerId: 1 }).isCameraDrag, false);
  assert.deepEqual(pg.onPointerUp(1), { wasCameraDrag: false, wasCleanPrimaryClick: true });
  assert.equal(pg.shouldIgnoreWorldClick(), false);

  // 2. Shift + Left Drag rotates camera and suppresses subsequent world click
  assert.equal(
    pg.onPointerDown({ button: 0, shiftKey: true, clientX: 200, clientY: 200, pointerId: 2 }),
    'camera-rotate',
  );
  const shiftMove = pg.onPointerMove({ clientX: 240, clientY: 210, pointerId: 2 });
  assert.deepEqual(shiftMove, { isCameraDrag: true, dx: 40, dy: 10 });
  assert.deepEqual(pg.onPointerUp(2), { wasCameraDrag: true, wasCleanPrimaryClick: false });
  assert.equal(pg.shouldIgnoreWorldClick(), true);
  // Suppress flag resets cleanly after consuming that single post-drag click
  assert.equal(pg.shouldIgnoreWorldClick(), false);

  // 3. Legacy Right Drag rotates camera
  assert.equal(pg.onPointerDown({ button: 2, clientX: 300, clientY: 300, pointerId: 3 }), 'camera-rotate');
  const rightMove = pg.onPointerMove({ clientX: 285, clientY: 305, pointerId: 3 });
  assert.deepEqual(rightMove, { isCameraDrag: true, dx: -15, dy: 5 });
  pg.cancel();
  assert.equal(pg.isCameraRotating, false);

  // 4. Left press dragged > 5px suppresses accidental world click
  pg.onPointerDown({ button: 0, clientX: 50, clientY: 50, pointerId: 4 });
  pg.onPointerMove({ clientX: 62, clientY: 50, pointerId: 4 });
  assert.deepEqual(pg.onPointerUp(4), { wasCameraDrag: false, wasCleanPrimaryClick: false });
  assert.equal(pg.shouldIgnoreWorldClick(), true);
});


test('13.6.2 Wheel zoom gate blocks zoom when chat, modal, popover, editable input, or non-canvas target is active', () => {
  const base = {
    screen: 'playing' as const,
    activeModalOpen: false,
    chatOpen: false,
    popoverOpen: false,
    editableFocused: false,
    pointerOverCanvas: true,
  };

  assert.equal(shouldAllowCanvasWheelZoom(base), true);
  assert.equal(shouldAllowCanvasWheelZoom({ ...base, screen: 'title' }), false);
  assert.equal(shouldAllowCanvasWheelZoom({ ...base, chatOpen: true }), false);
  assert.equal(shouldAllowCanvasWheelZoom({ ...base, activeModalOpen: true }), false);
  assert.equal(shouldAllowCanvasWheelZoom({ ...base, popoverOpen: true }), false);
  assert.equal(shouldAllowCanvasWheelZoom({ ...base, editableFocused: true }), false);
  assert.equal(shouldAllowCanvasWheelZoom({ ...base, pointerOverCanvas: false }), false);
});


test('13.7.1 Mini-game regression & Vietnamese chat sanitization integrity', () => {
  // Snake Game Over stays strictly terminated when stepping without explicit reset
  const snake = createInitialSnakeState();
  const endedSnake = { ...snake, gameOver: true };
  const afterStep = stepSnakeState(endedSnake);
  assert.equal(afterStep.gameOver, true);
  assert.equal(afterStep.score, endedSnake.score);

  // Tetris initial state starts valid and non-game-over
  const tetris = createInitialTetrisState();
  assert.equal(tetris.gameOver, false);
  assert.equal(tetris.score, 0);

  // Channel isolation: A03 private meeting room vs proximity
  assert.equal(getChannelForZone('A03'), 'meeting:A03');
  assert.equal(getChannelForZone('A02'), 'proximity');
  assert.equal(
    shouldDeliverChatMessage(
      {
        id: 'm1',
        senderId: 'npc-1',
        senderName: 'Minh Anh',
        text: 'Họp sprint ở A03',
        timestamp: Date.now(),
        channel: 'meeting:A03',
      },
      { playerId: 'local', x: 0, z: 0, zoneId: 'A02', activeChannel: 'proximity' },
    ),
    false,
  );
  assert.equal(
    shouldDeliverChatMessage(
      {
        id: 'm2',
        senderId: 'npc-1',
        senderName: 'Minh Anh',
        text: 'Xin chào ở A03!',
        timestamp: Date.now(),
        channel: 'meeting:A03',
      },
      { playerId: 'local', x: 0, z: 0, zoneId: 'A03', activeChannel: 'meeting:A03' },
    ),
    true,
  );
});
