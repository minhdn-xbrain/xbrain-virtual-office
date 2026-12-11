import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildControlsHelpRows,
  DEFAULT_KEY_BINDINGS,
  MOUSE_CONTROL_DOCS,
} from '../../world/engine/input/inputBindings';
import {
  InputContextManager,
  isEditableEventTarget,
  isImeComposingEvent,
  resolveInputContext,
} from '../../world/engine/input/InputContextManager';
import { InputManager } from '../../world/engine/input/InputManager';
import type { KeyboardEventLike } from '../../world/engine/input/inputTypes';

function keyEvent(key: string, extra: Partial<KeyboardEventLike> = {}): KeyboardEventLike & { prevented: boolean } {
  const ev: KeyboardEventLike & { prevented: boolean } = {
    key,
    repeat: false,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    prevented: false,
    preventDefault() {
      ev.prevented = true;
    },
    ...extra,
  };
  return ev;
}

test('Default keymap includes the office controls and hotbar 1-4 while excluding F5 and Space world jump', () => {
  const commands = new Set(DEFAULT_KEY_BINDINGS.map((b) => b.command));
  assert.ok(commands.has('move-forward'));
  assert.ok(commands.has('move-backward'));
  assert.ok(commands.has('move-left'));
  assert.ok(commands.has('move-right'));
  assert.ok(commands.has('interact-context'));
  assert.ok(commands.has('camera-cycle'));
  assert.ok(commands.has('camera-rotate-left'));
  assert.ok(commands.has('camera-rotate-right'));
  assert.ok(commands.has('open-chat'));
  assert.ok(commands.has('open-inventory'));
  assert.ok(commands.has('open-controls-help'));
  assert.ok(commands.has('escape'));
  assert.ok(commands.has('hotbar-1'));
  assert.ok(commands.has('hotbar-4'));

  // No F5 or Space world bindings
  for (const b of DEFAULT_KEY_BINDINGS) {
    assert.ok(!b.keys.includes('f5'), 'F5 must never be bound');
    assert.ok(!b.keys.includes(' '), 'Space must not be bound to world jump');
    assert.ok(!b.keys.includes('space'), 'Space must not be bound to world jump');
  }

  // Controls Help auto-generated rows cover Arrow Keys, 1-4 emotes, camera zoom, Shift+Left Drag, and Gift interaction
  const help = buildControlsHelpRows(DEFAULT_KEY_BINDINGS, MOUSE_CONTROL_DOCS);
  const allText = Object.values(help)
    .flat()
    .map((r) => `${r.inputVi} ${r.labelVi} ${r.descriptionVi}`)
    .join(' | ');
  assert.match(allText, /Mũi tên/);
  assert.match(allText, /bố cục bàn phím khác QWERTY, dùng các phím mũi tên/);
  assert.match(allText, /1 – 4/);
  assert.match(allText, /Thu phóng/);
  assert.match(allText, /Shift \+ Kéo chuột trái/);
  assert.match(allText, /Tặng quà/);
});

test('Movement (WASD + Arrows), Q/R camera rotation, hold tracking, and keyup release work cleanly', () => {
  const mgr = new InputManager();
  mgr.updateContext({ screen: 'playing' });

  mgr.handleKeyDown(keyEvent('w'));
  mgr.handleKeyDown(keyEvent('ArrowUp'));
  assert.equal(mgr.getHeldMovement().forward, true);

  // Releasing only W keeps forward held because ArrowUp is still down
  mgr.handleKeyUp(keyEvent('w'));
  assert.equal(mgr.getHeldMovement().forward, true);
  mgr.handleKeyUp(keyEvent('ArrowUp'));
  assert.equal(mgr.getHeldMovement().forward, false);

  // Q / R camera rotation holdable state
  mgr.handleKeyDown(keyEvent('q'));
  mgr.handleKeyDown(keyEvent('r'));
  assert.deepEqual(mgr.getHeldCameraRotation(), { rotateLeft: true, rotateRight: true });
  mgr.handleKeyUp(keyEvent('q'));
  assert.deepEqual(mgr.getHeldCameraRotation(), { rotateLeft: false, rotateRight: true });
  mgr.handleKeyUp(keyEvent('r'));
  assert.deepEqual(mgr.getHeldCameraRotation(), { rotateLeft: false, rotateRight: false });
});

test('One-shot commands (E, V, I, ?, Enter, 1-4) dispatch once and suppress key auto-repeat', () => {
  const mgr = new InputManager();
  mgr.updateContext({ screen: 'playing' });

  const fired: string[] = [];
  const cmds = [
    'interact-context',
    'camera-cycle',
    'open-inventory',
    'open-controls-help',
    'open-chat',
    'hotbar-1',
    'hotbar-2',
    'hotbar-3',
    'hotbar-4',
  ] as const;

  const unsubs = cmds.map((c) =>
    mgr.onCommand(c, () => {
      fired.push(c);
      return true;
    }),
  );

  mgr.handleKeyDown(keyEvent('e'));
  mgr.handleKeyDown(keyEvent('e', { repeat: true })); // suppressed!
  mgr.handleKeyDown(keyEvent('V'));
  mgr.handleKeyDown(keyEvent('i'));
  mgr.handleKeyDown(keyEvent('?', { shiftKey: true }));
  mgr.handleKeyDown(keyEvent('Enter'));
  mgr.handleKeyDown(keyEvent('1'));
  mgr.handleKeyDown(keyEvent('4'));

  assert.deepEqual(fired, [
    'interact-context',
    'camera-cycle',
    'open-inventory',
    'open-controls-help',
    'open-chat',
    'hotbar-1',
    'hotbar-4',
  ]);

  // Verify unsubscribe cleanup prevents further firing
  for (const unsub of unsubs) unsub();
  mgr.handleKeyDown(keyEvent('e'));
  assert.equal(fired.length, 7);
});

test('Native button and link activation takes priority over world shortcuts', () => {
  const mgr = new InputManager();
  mgr.updateContext({ screen: 'playing' });
  let chatOpens = 0;
  mgr.onCommand('open-chat', () => {
    chatOpens += 1;
    return true;
  });

  const button = { tagName: 'BUTTON' };
  const link = { tagName: 'A', hasAttribute: (name: string) => name === 'href' };
  for (const [key, target] of [
    ['Enter', button],
    [' ', button],
    ['Enter', link],
  ] as const) {
    const event = keyEvent(key, { target });
    assert.equal(mgr.handleKeyDown(event), false);
    assert.equal(event.prevented, false);
  }
  assert.equal(chatOpens, 0);

  const event = keyEvent('Enter', { target: { tagName: 'CANVAS' } });
  assert.equal(mgr.handleKeyDown(event), true);
  assert.equal(event.prevented, true);
  assert.equal(chatOpens, 1);
});

test('Native button Space activation is preserved even when Space is bound in the world', () => {
  const enterBinding = DEFAULT_KEY_BINDINGS.find((binding) => binding.command === 'open-chat');
  assert.ok(enterBinding);
  const mgr = new InputManager([{ ...enterBinding, keys: [' '], codes: undefined }]);
  mgr.updateContext({ screen: 'playing' });
  let chatOpens = 0;
  mgr.onCommand('open-chat', () => {
    chatOpens += 1;
    return true;
  });

  const spaceOnButton = keyEvent(' ', { target: { tagName: 'BUTTON' } });
  assert.equal(mgr.handleKeyDown(spaceOnButton), false);
  assert.equal(spaceOnButton.prevented, false);
  assert.equal(chatOpens, 0);
  assert.equal(mgr.handleKeyDown(keyEvent(' ', { target: { tagName: 'CANVAS' } })), true);
  assert.equal(chatOpens, 1);
});

test('IME composition, Ctrl/Meta/Alt modifiers, editable targets, blur, and visibilitychange guards hold strictly', () => {
  const mgr = new InputManager();
  mgr.updateContext({ screen: 'playing' });

  let eCount = 0;
  mgr.onCommand('interact-context', () => {
    eCount += 1;
    return true;
  });

  // IME composing must never dispatch
  assert.equal(isImeComposingEvent(keyEvent('e', { isComposing: true })), true);
  assert.equal(isImeComposingEvent(keyEvent('Process')), true);
  assert.equal(isImeComposingEvent(keyEvent('e', { keyCode: 229 })), true);
  assert.equal(mgr.handleKeyDown(keyEvent('e', { isComposing: true })), false);
  assert.equal(eCount, 0);

  // Browser modifiers (Ctrl/Meta/Alt) must never be hijacked
  assert.equal(mgr.handleKeyDown(keyEvent('e', { ctrlKey: true })), false);
  assert.equal(mgr.handleKeyDown(keyEvent('i', { metaKey: true })), false);
  assert.equal(mgr.handleKeyDown(keyEvent('v', { altKey: true })), false);
  assert.equal(eCount, 0);

  // Editable targets block world keys
  const inputTarget = { tagName: 'INPUT' };
  assert.equal(isEditableEventTarget(inputTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableEventTarget({ isContentEditable: true }), true);
  assert.equal(isEditableEventTarget({ tagName: 'DIV', getAttribute: () => 'textbox' }), true);
  assert.equal(isEditableEventTarget({ tagName: 'CANVAS' }), false);

  assert.equal(mgr.handleKeyDown(keyEvent('e', { target: inputTarget })), false);
  assert.equal(eCount, 0);

  // Held keys clear on blur & hidden tab
  mgr.handleKeyDown(keyEvent('w'));
  assert.equal(mgr.getHeldMovement().forward, true);
  mgr.handleBlur();
  assert.equal(mgr.getHeldMovement().forward, false);

  mgr.handleKeyDown(keyEvent('d'));
  assert.equal(mgr.getHeldMovement().right, true);
  mgr.handleVisibilityChange(true);
  assert.equal(mgr.getHeldMovement().right, false);
});

test('InputContext priority matrix isolates world keys across Welcome, Text-Input, Chat, Minigame, Modal, and Popover', () => {
  assert.equal(
    resolveInputContext({
      screen: 'title',
      hasActiveMinigame: true,
      hasActiveModal: true,
      chatOpen: true,
      hasEditableFocus: true,
      hasActivePopover: true,
    }),
    'welcome',
  );
  assert.equal(
    resolveInputContext({
      screen: 'playing',
      hasActiveMinigame: true,
      hasActiveModal: true,
      chatOpen: true,
      hasEditableFocus: true,
      hasActivePopover: true,
    }),
    'chat',
  );
  assert.equal(
    resolveInputContext({
      screen: 'playing',
      hasActiveMinigame: true,
      hasActiveModal: true,
      chatOpen: false,
      hasEditableFocus: true,
      hasActivePopover: false,
    }),
    'text-input',
  );
  assert.equal(
    resolveInputContext({
      screen: 'playing',
      hasActiveMinigame: true,
      hasActiveModal: true,
      chatOpen: false,
      hasEditableFocus: false,
      hasActivePopover: false,
    }),
    'minigame',
  );
  assert.equal(
    resolveInputContext({
      screen: 'playing',
      hasActiveMinigame: false,
      hasActiveModal: true,
      chatOpen: false,
      hasEditableFocus: false,
      hasActivePopover: true,
    }),
    'modal',
  );
  assert.equal(
    resolveInputContext({
      screen: 'playing',
      hasActiveMinigame: false,
      hasActiveModal: false,
      chatOpen: false,
      hasEditableFocus: false,
      hasActivePopover: true,
    }),
    'popover',
  );
  assert.equal(
    resolveInputContext({
      screen: 'playing',
      hasActiveMinigame: false,
      hasActiveModal: false,
      chatOpen: false,
      hasEditableFocus: false,
      hasActivePopover: false,
    }),
    'world',
  );

  // Scoped minigame handler receives WASD while world movement stays locked
  const ctxMgr = new InputContextManager();
  const mgr = new InputManager(DEFAULT_KEY_BINDINGS, ctxMgr);
  mgr.updateContext({ screen: 'playing', hasActiveModal: true, hasActiveMinigame: true });

  const minigameKeys: string[] = [];
  const unsubScope = mgr.registerScope('test-snake', 'minigame', (_e, key, phase) => {
    if (phase === 'keydown') {
      minigameKeys.push(key);
      return true;
    }
    return false;
  });

  mgr.handleKeyDown(keyEvent('w'));
  assert.deepEqual(minigameKeys, ['w']);
  assert.equal(mgr.getHeldMovement().forward, false, 'WASD must not leak to world movement in minigame');

  // Escape still dispatches globally even inside minigame
  let escFired = 0;
  mgr.onCommand('escape', () => {
    escFired += 1;
    return true;
  });
  mgr.handleKeyDown(keyEvent('Escape'));
  assert.equal(escFired, 1);

  unsubScope();
});
