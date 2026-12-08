import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeModelFraming,
  isEditableEventTarget,
  resolveSelectedKey,
  stepGridSelection,
} from '../ui/shared/catalogPreviewNavigation';
import { getItemPreviewParts } from '../world/engine/enhancedVoxelAssets';
import { officeCatalog } from '../modules/inventory/domain/itemCatalog';

test('computeModelFraming normalizes tiny desk items and larger pets into consistent turntable proportions', () => {
  const catalog = officeCatalog();
  const cactus = catalog.find((item) => item.id === 'decor-cactus-mini')!;
  const shiba = catalog.find((item) => item.category === 'pets')!;
  assert.ok(cactus && shiba);

  const cactusFraming = computeModelFraming(getItemPreviewParts(cactus, 0).body);
  const shibaFraming = computeModelFraming(getItemPreviewParts(shiba, 0).body);

  assert.ok(cactusFraming.fitScale > 1.5, 'small desk prop scales up cleanly');
  assert.ok(shibaFraming.fitScale > 0.5 && shibaFraming.fitScale < cactusFraming.fitScale);
  assert.ok(cactusFraming.pedestalRadius >= 0.68 && cactusFraming.pedestalRadius <= 1.08);
  assert.ok(shibaFraming.pedestalRadius >= 0.68 && shibaFraming.pedestalRadius <= 1.08);
  assert.ok(cactusFraming.targetY > 0.2 && shibaFraming.targetY > 0.2);

  const emptyFraming = computeModelFraming([]);
  assert.equal(emptyFraming.minY, 0);
  assert.ok(emptyFraming.fitScale > 0);
});

test('resolveSelectedKey auto-selects first visible item and falls back cleanly when filters shrink list', () => {
  const items = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
  assert.equal(resolveSelectedKey(items, undefined), 'a');
  assert.equal(resolveSelectedKey(items, null), 'a');
  assert.equal(resolveSelectedKey(items, 'b'), 'b');
  assert.equal(resolveSelectedKey(items, 'missing'), 'a');
  assert.equal(resolveSelectedKey([], 'a'), null);
});

test('stepGridSelection supports prev/next wrapping and 2D row up/down stepping', () => {
  const keys = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6'];
  assert.equal(stepGridSelection(keys, 'k0', 'next', 3), 'k1');
  assert.equal(stepGridSelection(keys, 'k6', 'next', 3), 'k0');
  assert.equal(stepGridSelection(keys, 'k0', 'prev', 3), 'k6');
  assert.equal(stepGridSelection(keys, 'k1', 'down', 3), 'k4');
  assert.equal(stepGridSelection(keys, 'k4', 'up', 3), 'k1');
  assert.equal(stepGridSelection(keys, 'k1', 'up', 3), 'k1');
  assert.equal(stepGridSelection(keys, 'k5', 'down', 3), 'k6');
  assert.equal(stepGridSelection(keys, null, 'next', 3), 'k0');
  assert.equal(stepGridSelection(keys, null, 'prev', 3), 'k6');
  assert.equal(stepGridSelection([], 'k0', 'next', 3), null);
});

test('isEditableEventTarget protects search inputs, selects, and textareas from arrow hijacking', () => {
  assert.equal(isEditableEventTarget({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(isEditableEventTarget({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isEditableEventTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableEventTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableEventTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isEditableEventTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isEditableEventTarget(null), false);
});
