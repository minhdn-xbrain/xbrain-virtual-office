import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

test('zone menu supports a single tab stop and keyboard dismissal', { timeout: 70_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launch = await loadBrowserLauncher();
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
  });
  await page.goto(origin + '/?autostart=1', { waitUntil: 'domcontentloaded' });

  const trigger = page.getByTestId('zone-nav-trigger');
  const menu = page.getByTestId('zone-nav-menu');
  const active = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
  await trigger.press('ArrowDown');
  await menu.waitFor({ timeout: 5_000 });
  assert.equal(await active(), 'zone-nav-item-A01');
  await page.keyboard.press('End');
  assert.equal(await active(), 'zone-nav-item-A06');
  await page.keyboard.press('ArrowDown');
  assert.equal(await active(), 'zone-nav-item-A01');
  await page.keyboard.press('ArrowUp');
  assert.equal(await active(), 'zone-nav-item-A06');
  await page.keyboard.press('Home');
  assert.equal(await active(), 'zone-nav-item-A01');
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await active(), 'zone-nav-trigger');

  await trigger.press('Space');
  await menu.waitFor();
  assert.equal(await active(), 'zone-nav-item-A01');
  await page.keyboard.press('Tab');
  await menu.waitFor({ state: 'hidden' });
  assert.notEqual(await active(), 'zone-nav-trigger');
});
