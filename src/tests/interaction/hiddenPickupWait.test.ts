import assert from 'node:assert/strict';
import test from 'node:test';
import type { SessionUser } from '../../kernel/types/identity';
import {
  handleWorldTargetClick,
  interactionCoordinator,
  triggerUnifiedContextualInteraction,
} from '../../world/engine/interaction/officeInteractionRuntime';
import { configureInteractionPolicy } from '../../world/engine/interaction/interactionPolicy';
import { inputManager } from '../../world/engine/input/InputManager';
import { playerRuntime } from '../../world/engine/playerRuntime';
import { useWorldStore } from '../../world/store/useWorldStore';
import { configureWorldBindings } from '../../world/store/worldBindings';

test('hidden pickups wake when both movement gates clear and never outlive the scene', async () => {
  const id = 'hidden-local-wait-test';
  const actor: SessionUser = {
    id: 'employee:local-fixture',
    username: 'local-fixture',
    displayName: 'Local fixture',
    accountType: 'employee',
    roles: ['employee'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 0,
  };
  let now = 0;
  let nextTimer = 0;
  const timers = new Map<number, { time: number; run: () => void }>();
  let authorityMoving = true;
  let submits: number[] = [];
  const originalPerformance = Object.getOwnPropertyDescriptor(globalThis, 'performance')!;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;

  configureInteractionPolicy({
    permissionEvaluator: {
      canPerformWorldAction: () => true,
      hasPermission: () => true,
      getEffectivePermissions: () => new Set(),
      canAccessChatChannel: () => true,
    },
    getPermissionDeniedReason: () => 'Local rejection',
    getWorldActionPermission: () => null,
    getDeskDisplayLabelVi: (deskId) => deskId,
    isClaimableA02Desk: () => false,
  });
  configureWorldBindings(
    {
      identity: { currentActor: () => null, getSession: () => actor, hasPermission: () => true },
      getRemainingDailyHiddenObjects: () => [
        {
          id,
          x: 90,
          z: 90,
          nameVi: 'Vật phẩm thử',
          zoneId: 'A01',
          rewardOc: 15,
          color: '#123456',
          accentColor: '#abcdef',
        },
      ],
      collectHiddenObject: async () => {
        submits.push(now);
        return { ok: false, notified: true };
      },
      notify: () => {},
      officeTime: () => ({ now, timeZone: 'UTC' }),
      cancelInteraction: () => {},
      triggerContextualInteraction: () => {},
      changeZone: () => {},
      recordActivityEvent: () => {},
      selectGame: () => {},
      inspectDesk: () => {},
      triggerEmote: () => {},
    },
    {
      mode: 'multiplayer',
      localPlayerId: actor.id,
      getLocalPose: () => ({ isMoving: authorityMoving }),
    } as Parameters<typeof configureWorldBindings>[1],
  );

  const start = () => {
    interactionCoordinator.reset();
    timers.clear();
    now = 0;
    submits = [];
    authorityMoving = true;
    Object.assign(playerRuntime, { x: 90, z: 90, isMoving: true });
    useWorldStore.setState({
      screen: 'playing',
      activityStatus: 'walking',
      sittingChairId: null,
      heldItem: null,
      nearbyChairId: null,
    });
    inputManager.contextManager.updateSnapshot({
      screen: 'playing',
      hasEditableFocus: false,
      hasActiveModal: false,
      chatOpen: false,
    });
  };
  const advance = async (time: number) => {
    for (;;) {
      const next = [...timers.entries()].sort((a, b) => a[1].time - b[1].time)[0];
      if (!next || next[1].time > time) break;
      timers.delete(next[0]);
      now = next[1].time;
      next[1].run();
      await Promise.resolve();
    }
    now = time;
    await Promise.resolve();
  };

  try {
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } });
    globalThis.setTimeout = ((run: () => void, delay: number) => {
      const token = ++nextTimer;
      timers.set(token, { time: now + delay, run });
      return token;
    }) as unknown as typeof setTimeout;
    globalThis.clearTimeout = ((token: number) => timers.delete(token)) as unknown as typeof clearTimeout;

    start();
    const pending = triggerUnifiedContextualInteraction();
    assert.equal(pending.phase, 'pending');
    assert.equal(handleWorldTargetClick(id).interactionId, pending.interactionId);
    await advance(41);
    assert.deepEqual(submits, []);
    authorityMoving = false;
    playerRuntime.isMoving = false;
    useWorldStore.getState().setActivityStatus('idle');
    await advance(41);
    assert.deepEqual(submits, [41], 'dispatch immediately on real local idle, not on the next 40 ms poll');
    assert.equal((await pending.completion)?.phase, 'failed');
    assert.equal(timers.size, 0);

    start();
    const stillMovingOnServer = triggerUnifiedContextualInteraction();
    await advance(41);
    playerRuntime.isMoving = false;
    useWorldStore.getState().setActivityStatus('idle');
    await advance(79);
    assert.deepEqual(submits, [], 'local idle does not bypass mirrored movement');
    authorityMoving = false;
    await advance(80);
    assert.deepEqual(submits, [80]);
    await stillMovingOnServer.completion;

    start();
    const transientIdle = triggerUnifiedContextualInteraction();
    await advance(41);
    authorityMoving = false;
    playerRuntime.isMoving = false;
    useWorldStore.getState().setActivityStatus('idle');
    authorityMoving = true;
    playerRuntime.isMoving = true;
    useWorldStore.getState().setActivityStatus('walking');
    await advance(47);
    assert.deepEqual(submits, [], 'a transient in-frame idle notification does not send');
    assert.equal(timers.size, 1, 'an event does not create a second poll timer');
    authorityMoving = false;
    playerRuntime.isMoving = false;
    useWorldStore.getState().setActivityStatus('idle');
    await advance(47);
    assert.deepEqual(submits, [47]);
    await transientIdle.completion;

    start();
    const exitAndReenter = triggerUnifiedContextualInteraction();
    await advance(41);
    useWorldStore.setState({ screen: 'title' });
    useWorldStore.setState({ screen: 'playing' });
    authorityMoving = false;
    playerRuntime.isMoving = false;
    await advance(1200);
    assert.deepEqual(submits, [], 'leave/re-enter must not revive the prior scene intent');
    await exitAndReenter.completion;

    start();
    const stillMovingAtDeadline = triggerUnifiedContextualInteraction();
    await advance(1199);
    assert.deepEqual(submits, []);
    await advance(1200);
    assert.deepEqual(submits, [1200], 'unchanged deadline behavior delegates to authority');
    assert.equal((await stillMovingAtDeadline.completion)?.phase, 'failed');
    assert.equal(timers.size, 0);
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
    Object.defineProperty(globalThis, 'performance', originalPerformance);
    interactionCoordinator.reset();
    useWorldStore.setState({ screen: 'title' });
  }
});
