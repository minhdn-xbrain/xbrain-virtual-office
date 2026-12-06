import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cycleHotbarSlot,
  getWorldHeldItemLabelVi,
  HOTBAR_SLOT_COUNT,
  resolveHotbarDisplayLabel,
  resolveSlotItemId,
  shouldAcceptHotbarWheel,
  shouldAllowHotbarWheel,
  toggleHotbarSlot,
} from '../../ui/hud/hotbarLogic';
import { OverlayManager } from '../../ui/overlay/OverlayManager';

test('Hotbar has exactly 4 quick-item slots and toggles/stows on repeat press', () => {
  assert.equal(HOTBAR_SLOT_COUNT, 4);
  assert.equal(toggleHotbarSlot(null, 0), 0);
  assert.equal(toggleHotbarSlot(0, 2), 2);
  // Pressing the currently active slot unequips/stows it
  assert.equal(toggleHotbarSlot(2, 2), null);
  assert.equal(toggleHotbarSlot(3, 3), null);
});

test('Hotbar wheel cycling wraps cleanly across slots 0..3 and debounces rapid trackpad bursts', () => {
  assert.equal(cycleHotbarSlot(null, 100), 0);
  assert.equal(cycleHotbarSlot(0, 100), 1);
  assert.equal(cycleHotbarSlot(3, 100), 0);

  assert.equal(cycleHotbarSlot(null, -100), 3);
  assert.equal(cycleHotbarSlot(0, -100), 3);
  assert.equal(cycleHotbarSlot(2, -100), 1);
  assert.equal(cycleHotbarSlot(1, 0), 1);

  assert.equal(shouldAcceptHotbarWheel(1000, 0, 50), true);
  assert.equal(shouldAcceptHotbarWheel(1040, 1000, 50), false);
  assert.equal(shouldAcceptHotbarWheel(1120, 1000, 50), true);
  assert.equal(shouldAcceptHotbarWheel(2000, 1000, 0), false);
});

test('Hotbar wheel gate suppresses scroll switching outside 3D canvas or during chat/modal/popover/input', () => {
  const base = {
    screen: 'playing' as const,
    pointerOverCanvas: true,
    activeModalOpen: false,
    chatOpen: false,
    popoverOpen: false,
    editableFocused: false,
    modifierHeld: false,
  };

  assert.equal(shouldAllowHotbarWheel(base), true);
  assert.equal(shouldAllowHotbarWheel({ ...base, screen: 'title' }), false);
  assert.equal(shouldAllowHotbarWheel({ ...base, pointerOverCanvas: false }), false);
  assert.equal(shouldAllowHotbarWheel({ ...base, activeModalOpen: true }), false);
  assert.equal(shouldAllowHotbarWheel({ ...base, chatOpen: true }), false);
  assert.equal(shouldAllowHotbarWheel({ ...base, popoverOpen: true }), false);
  assert.equal(shouldAllowHotbarWheel({ ...base, editableFocused: true }), false);
  assert.equal(shouldAllowHotbarWheel({ ...base, modifierHeld: true }), false);
});

test('Auto-fade held item label returns only short item name, prioritizes hover, and hides when faded', () => {
  assert.equal(getWorldHeldItemLabelVi('coffee'), 'Ly cà phê nóng');
  assert.equal(getWorldHeldItemLabelVi('laptop'), 'Laptop');
  assert.equal(getWorldHeldItemLabelVi(null), null);

  // Hover on a populated slot always shows its name even when pulse has faded
  assert.equal(
    resolveHotbarDisplayLabel({
      hoveredSlotItemName: 'Cây xương rồng',
      activeSlotItemName: 'Đèn bàn ấm',
      heldItem: 'coffee',
      isPulseActive: false,
    }),
    'Cây xương rồng',
  );

  // Active pulse shows equipped hotbar item name
  assert.equal(
    resolveHotbarDisplayLabel({
      hoveredSlotItemName: null,
      activeSlotItemName: 'Đèn bàn ấm',
      heldItem: 'coffee',
      isPulseActive: true,
    }),
    'Đèn bàn ấm',
  );

  // Active pulse falls back to world held item short name (no "Đang cầm:" prefix)
  const coffeeLabel = resolveHotbarDisplayLabel({
    hoveredSlotItemName: null,
    activeSlotItemName: null,
    heldItem: 'coffee',
    isPulseActive: true,
  });
  assert.equal(coffeeLabel, 'Ly cà phê nóng');
  assert.ok(coffeeLabel && !coffeeLabel.includes('Đang cầm'));

  // Faded pulse with no hover hides label completely
  assert.equal(
    resolveHotbarDisplayLabel({
      hoveredSlotItemName: null,
      activeSlotItemName: 'Đèn bàn ấm',
      heldItem: 'coffee',
      isPulseActive: false,
    }),
    null,
  );
});

test('resolveSlotItemId maps quickbar items to slots 0..3 safely', () => {
  const quickbar = ['item-a', 'item-b', 'item-c', 'item-d', 'item-e'];
  assert.equal(resolveSlotItemId(quickbar, 0), 'item-a');
  assert.equal(resolveSlotItemId(quickbar, 3), 'item-d');
  assert.equal(resolveSlotItemId(['item-a'], 2), null);
  assert.equal(resolveSlotItemId(quickbar, null), null);
});

test('Office menu popover participates in OverlayManager mutual exclusion, Escape, and outside click', () => {
  const mgr = new OverlayManager();
  let closedCount = 0;

  mgr.open({
    id: 'popover:officeMenu',
    kind: 'popover',
    dismissPolicy: 'escape-and-outside-click',
    onClose: () => {
      closedCount += 1;
    },
  });

  assert.equal(mgr.isOpen('popover:officeMenu'), true);
  assert.equal(mgr.hasActivePopover(), true);

  // Clicking inside trigger or menu keeps it open
  assert.equal(mgr.handleOutsideClick(new Set(['popover:officeMenu'])), null);
  assert.equal(mgr.isOpen('popover:officeMenu'), true);

  // Clicking outside closes it
  assert.equal(mgr.handleOutsideClick(new Set()), 'popover:officeMenu');
  assert.equal(mgr.isOpen('popover:officeMenu'), false);
  assert.equal(closedCount, 1);

  // Opening a modal dismisses an open officeMenu automatically
  mgr.open({
    id: 'popover:officeMenu',
    kind: 'popover',
    dismissPolicy: 'escape-and-outside-click',
    onClose: () => {
      closedCount += 1;
    },
  });
  mgr.open({
    id: 'modal:shop',
    kind: 'modal',
    dismissPolicy: 'escape-and-backdrop',
  });
  assert.equal(mgr.isOpen('popover:officeMenu'), false);
  assert.equal(closedCount, 2);
});
