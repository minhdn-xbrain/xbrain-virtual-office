import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beginLiveArtifacts } from './live-artifacts.mjs';

const liveHost = 'develop-xbrain-virtual-office.dangnhatminh09032002.workers.dev';
if (process.env.RUN_LIVE !== '1' || !process.env.XBRAIN_LIVE_URL) {
  throw new Error('Opt in explicitly with RUN_LIVE=1 and XBRAIN_LIVE_URL.');
}
const url = new URL(process.env.XBRAIN_LIVE_URL);
if (
  url.protocol !== 'https:' ||
  url.host !== liveHost ||
  url.pathname !== '/' ||
  url.username ||
  url.password ||
  url.search ||
  url.hash
) {
  throw new Error('Only the approved XBrain develop Preview root is allowed.');
}
const scenario = process.env.XBRAIN_LIVE_CASE ?? 'chat';
assert.ok(['chat', 'hud', 'dialog'].includes(scenario), 'XBRAIN_LIVE_CASE must be chat, hud, or dialog.');
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const artifacts = await beginLiveArtifacts(repo);
const origin = url.origin;
const sessions = [];
let browser;
let stage = 'health';
let ok = false;
let reason;

const softwareWebGL = process.env.XBRAIN_SOFTWARE_WEBGL === '1';
const pageTimeout = softwareWebGL ? 35_000 : 12_000;
const loadTimeout = softwareWebGL ? 45_000 : 15_000;

async function openPage(label, viewport, touch) {
  const context = await browser.newContext({
    viewport,
    screen: viewport,
    isMobile: touch,
    hasTouch: touch,
    serviceWorkers: 'block',
  });
  if (softwareWebGL) {
    await context.addInitScript(() => {
      localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
    });
  }
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  await context.routeWebSocket('**/*', (route) =>
    new URL(route.url()).origin === origin.replace(/^https:/, 'wss:') ? route.connectToServer() : route.close(),
  );
  const page = await context.newPage();
  sessions.push({ label, page });
  page.setDefaultTimeout(pageTimeout);
  stage = `navigate-${label}`;
  const response = await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: loadTimeout });
  assert.equal(response?.status(), 200);
  assert.equal(new URL(page.url()).origin, origin);
  return page;
}

async function openGuest(label, token, viewport = { width: 1280, height: 720 }, touch = false) {
  const page = await openPage(label, viewport, touch);
  stage = `guest-ui-${label}`;
  const name = page.locator('#guest-display-name');
  await name.waitFor();
  await name.fill(`QA ${label} ${token}`);
  stage = `join-${label}`;
  await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
  await page.waitForFunction(
    () => Boolean(document.body?.dataset.cameraYaw !== undefined && window.__VOXEL_QA_STATS__?.().calls > 0),
    undefined,
    { timeout: loadTimeout },
  );
  return page;
}

async function checkHud(page, label) {
  stage = `bounds-${label}`;
  const ids = [
    'human-presence-count',
    'zone-nav-trigger',
    'camera-rotate-left-btn',
    'camera-mode-button',
    'camera-rotate-right-btn',
    'settings-popover-trigger',
    'profile-popover-trigger',
  ];
  for (const id of ids) {
    const locator = page.getByTestId(id);
    await locator.waitFor({ state: 'visible' });
    const bounds = await locator.evaluate((element) => {
      const { left, right } = element.getBoundingClientRect();
      return { left, right, viewport: window.innerWidth };
    });
    assert.ok(
      bounds.left >= -1 && bounds.right <= bounds.viewport + 1,
      `${id} at ${label} spans ${bounds.left.toFixed(1)}–${bounds.right.toFixed(1)}px in a ${bounds.viewport}px viewport`,
    );
  }
  if (process.env.XBRAIN_LIVE_IMAGES === '1') {
    await page.screenshot({ path: join(artifacts.dir, `hud-${label}.png`), timeout: 3000 });
  }
  stage = `menus-${label}`;
  for (const [triggerId, panelId] of [
    ['profile-popover-trigger', 'profile-popover'],
    ['settings-popover-trigger', 'settings-popover'],
    ['zone-nav-trigger', 'zone-nav-menu'],
  ]) {
    const trigger = page.getByTestId(triggerId);
    await trigger.click();
    const panel = page.getByTestId(panelId);
    await panel.waitFor({ state: 'visible' });
    const fits = await panel.evaluate((element) => {
      const { left, right } = element.getBoundingClientRect();
      return left >= -1 && right <= window.innerWidth + 1;
    });
    assert.ok(fits, `${panelId} extends outside the ${label} viewport`);
    await trigger.click();
    await panel.waitFor({ state: 'hidden' });
  }
}

try {
  const response = await fetch(`${origin}/api/health`, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
  stage = 'launch-playwright';
  const entry = process.env.XBRAIN_PLAYWRIGHT_MODULE;
  const { chromium } = await import(entry ? pathToFileURL(entry).href : 'playwright');
  browser = await chromium.launch({
    executablePath: process.env.XBRAIN_CHROME,
    args: softwareWebGL ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
  });
  const token = randomUUID().slice(0, 8);
  if (scenario === 'hud') {
    const phone = await openPage('phone', { width: 390, height: 844 }, true);
    stage = 'phone-entry';
    await phone.getByRole('heading', { name: 'tạm thời chưa hỗ trợ' }).waitFor();
    await phone.context().close();

    for (const width of [320, 390, 768, 1280]) {
      const label = String(width);
      const page = await openGuest(label, token, { width, height: 844 }, width === 768);
      await checkHud(page, label);
      await page.context().close();
    }
  } else if (scenario === 'dialog') {
    const page = await openGuest('dialog', token);
    const trigger = page.getByTestId('controls-help-trigger');
    const dialog = page.getByTestId('controls-help-modal');
    const close = dialog.getByTestId('controls-help-close-btn');
    stage = 'dialog-keyboard-open';
    await trigger.focus();
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'visible' });
    if (process.env.XBRAIN_LIVE_IMAGES === '1') {
      await page.screenshot({ path: join(artifacts.dir, 'help-open.png'), timeout: 3000 });
    }
    stage = 'dialog-initial-focus';
    assert.ok(await close.evaluate((element) => document.activeElement === element), 'Help dialog did not take focus.');
    stage = 'dialog-focus-trap';
    for (const chord of ['Tab', 'Shift+Tab']) {
      await page.keyboard.press(chord);
      assert.ok(
        await dialog.evaluate((element) => element.contains(document.activeElement)),
        `Focus escaped on ${chord}.`,
      );
    }
    stage = 'dialog-escape-restore';
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((element) => document.activeElement === element), 'Escape did not restore focus.');
    stage = 'dialog-button-restore';
    await trigger.click();
    await close.click();
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate((element) => document.activeElement === element), 'Close did not restore focus.');
  } else {
    const a = await openGuest('A', token);
    const b = await openGuest('B', token);
    stage = 'chat';
    const sender = a.getByTestId('office-chat-panel');
    const receiver = b.getByTestId('office-chat-panel');
    const prompt = b.getByTestId('human-presence-count');
    // A public Preview can include other people. Do not assume the total online count is exactly two.
    await prompt.waitFor();
    const field = sender.getByRole('textbox', { name: 'Nhập tin nhắn trò chuyện' });
    if (!(await field.isVisible())) await sender.getByRole('button', { name: /Nhấn Enter để nhắn tin/i }).click();
    const message = `Synthetic QA ${token}`;
    await field.fill(message);
    await sender.getByRole('button', { name: 'Gửi tin nhắn' }).click();
    const row = receiver.getByTestId('chat-message-list').getByText(message, { exact: true });
    await row.waitFor({ state: 'visible' });
    assert.equal(await row.count(), 1);
  }
  ok = true;
} catch (error) {
  // Don't save screenshots of blocked/cross-origin pages, or attach cookies, trace or raw browser logs.
  for (const { label, page } of sessions) {
    if (!page.isClosed() && new URL(page.url()).origin === origin) {
      await page.screenshot({ path: join(artifacts.dir, `failure-${label}.png`), timeout: 3000 }).catch(() => {});
    }
  }
  reason = error.message?.match(/\b(?:net::)?ERR_[A-Z_]+\b/)?.[0] ?? error.name;
  if (
    (stage.startsWith('bounds-') || stage.startsWith('menus-') || stage.startsWith('dialog-')) &&
    error.name === 'AssertionError'
  ) {
    reason = error.message;
  }
  console.error(`Live smoke failed at ${stage}: ${reason}`);
  process.exitCode = 1;
} finally {
  try {
    await browser?.close();
  } finally {
    await artifacts.finish({ scenario, ok, stage: ok ? 'complete' : stage, reason });
  }
  console.log(`Live smoke ${ok ? 'passed' : 'failed'}; artifacts: ${artifacts.dir}`);
}
