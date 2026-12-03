import assert from 'node:assert/strict';
import test from 'node:test';
import { OverlayManager } from '../../ui/overlay/OverlayManager';

test('13.2.1 OverlayManager enforces mutual exclusion between popovers and modal dominance over popovers', () => {
  const om = new OverlayManager();
  const closedLog: string[] = [];

  om.open({
    id: 'popover:profile',
    kind: 'popover',
    dismissPolicy: 'escape-and-outside-click',
    onClose: () => closedLog.push('popover:profile'),
  });
  assert.equal(om.isOpen('popover:profile'), true);

  // Opening Settings popover automatically closes Profile popover
  om.open({
    id: 'popover:settings',
    kind: 'popover',
    dismissPolicy: 'escape-and-outside-click',
    onClose: () => closedLog.push('popover:settings'),
  });
  assert.equal(om.isOpen('popover:profile'), false);
  assert.equal(om.isOpen('popover:settings'), true);
  assert.deepEqual(closedLog, ['popover:profile']);

  // Opening a modal closes active popovers and blocks world input
  om.open({
    id: 'modal:shop',
    kind: 'modal',
    dismissPolicy: 'escape-and-backdrop',
    onClose: () => closedLog.push('modal:shop'),
  });
  assert.equal(om.isOpen('popover:settings'), false);
  assert.equal(om.hasActiveModal(), true);
  assert.equal(om.isWorldInputBlocked(), true);
  assert.deepEqual(closedLog, ['popover:profile', 'popover:settings']);
});

test('13.2.2 Single-layer Escape closes ONLY the topmost overlay (Escape from chat does NOT close underlying CharacterCard)', () => {
  const om = new OverlayManager();
  const closedLog: string[] = [];

  // Open CharacterProfileCard first, then open Chat on top
  om.open({
    id: 'card:character',
    kind: 'character-card',
    dismissPolicy: 'escape-and-outside-click',
    onClose: () => closedLog.push('card:character'),
  });
  om.open({
    id: 'chat',
    kind: 'chat',
    dismissPolicy: 'escape',
    blocksWorldInput: true,
    onClose: () => closedLog.push('chat'),
  });

  assert.equal(om.getStack().length, 2);
  assert.equal(om.getTopmostOverlay()?.id, 'chat');

  // First Escape closes ONLY chat
  const firstClosed = om.closeTopmostByEscape();
  assert.equal(firstClosed, 'chat');
  assert.equal(om.isOpen('chat'), false);
  assert.equal(om.isOpen('card:character'), true);
  assert.deepEqual(closedLog, ['chat']);

  // Second Escape closes CharacterProfileCard
  const secondClosed = om.closeTopmostByEscape();
  assert.equal(secondClosed, 'card:character');
  assert.equal(om.getStack().length, 0);
  assert.deepEqual(closedLog, ['chat', 'card:character']);

  // Third Escape is a safe no-op
  assert.equal(om.closeTopmostByEscape(), null);
});

test('13.2.3 Outside-click, backdrop-click, explicit-only policies, idempotent close, and safe focus restoration', () => {
  const om = new OverlayManager();
  let focusRestoredCount = 0;
  const triggerBtn = {
    isConnected: true,
    focus() {
      focusRestoredCount += 1;
    },
  };

  // CharacterCard outside-click dismissal (fixes baseline audit defect)
  om.open({
    id: 'card:character',
    kind: 'character-card',
    dismissPolicy: 'escape-and-outside-click',
    previousFocus: triggerBtn,
  });

  // Clicking inside the card must NOT dismiss it
  assert.equal(om.handleOutsideClick(new Set(['card:character'])), null);
  assert.equal(om.isOpen('card:character'), true);

  // Clicking outside dismisses it cleanly
  assert.equal(om.handleOutsideClick(new Set()), 'card:character');
  assert.equal(om.isOpen('card:character'), false);

  // Explicit-only policy refuses Escape and outside click
  om.open({
    id: 'modal:deskEditor',
    kind: 'modal',
    dismissPolicy: 'explicit-only',
    previousFocus: triggerBtn,
  });
  assert.equal(om.closeTopmostByEscape(), null);
  assert.equal(om.handleBackdropClick('modal:deskEditor'), false);
  assert.equal(om.isOpen('modal:deskEditor'), true);

  // Explicit close restores focus safely and is idempotent
  assert.equal(om.close('modal:deskEditor'), true);
  assert.equal(focusRestoredCount, 1);
  assert.equal(om.close('modal:deskEditor'), false);

  // Detached previousFocus does not throw or focus
  let detachedFocused = false;
  om.open({
    id: 'modal:controlsHelp',
    kind: 'modal',
    dismissPolicy: 'escape-and-backdrop',
    previousFocus: {
      isConnected: false,
      focus() {
        detachedFocused = true;
      },
    },
  });
  assert.equal(om.handleBackdropClick('modal:controlsHelp'), true);
  assert.equal(detachedFocused, false);
});
