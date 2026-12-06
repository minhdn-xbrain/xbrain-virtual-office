import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beginLiveArtifacts } from './lib/live-artifacts.mjs';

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
const repo = fileURLToPath(new URL('../', import.meta.url));
const artifacts = await beginLiveArtifacts(repo);
const origin = url.origin;
const sessions = [];
let browser;
let stage = 'health';
let ok = false;
let reason;

async function openGuest(label, token) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  await context.routeWebSocket('**/*', (route) =>
    new URL(route.url()).origin === origin.replace(/^https:/, 'wss:') ? route.connectToServer() : route.close(),
  );
  const page = await context.newPage();
  sessions.push({ label, page });
  page.setDefaultTimeout(12_000);
  stage = `navigate-${label}`;
  const response = await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 15_000 });
  assert.equal(response?.status(), 200);
  assert.equal(new URL(page.url()).origin, origin);
  stage = `guest-ui-${label}`;
  const name = page.locator('#guest-display-name');
  await name.waitFor();
  await name.fill(`QA ${label} ${token}`);
  stage = `join-${label}`;
  await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
  await page.waitForFunction(
    () => Boolean(document.body?.dataset.cameraYaw !== undefined && window.__VOXEL_QA_STATS__?.().calls > 0),
    undefined,
    { timeout: 15_000 },
  );
  return page;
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
    args:
      process.env.XBRAIN_SOFTWARE_WEBGL === '1'
        ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : [],
  });
  const token = randomUUID().slice(0, 8);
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
  ok = true;
} catch (error) {
  // Don't save screenshots of blocked/cross-origin pages, or attach cookies, trace or raw browser logs.
  for (const { label, page } of sessions) {
    if (new URL(page.url()).origin === origin) {
      await page.screenshot({ path: join(artifacts.dir, `failure-${label}.png`), timeout: 3000 }).catch(() => {});
    }
  }
  reason = error.message?.match(/\b(?:net::)?ERR_[A-Z_]+\b/)?.[0] ?? error.name;
  console.error(`Live smoke failed at ${stage}: ${reason}`);
  process.exitCode = 1;
} finally {
  try {
    await browser?.close();
  } finally {
    await artifacts.finish({ ok, stage: ok ? 'complete' : stage, reason });
  }
  console.log(`Live smoke ${ok ? 'passed' : 'failed'}; artifacts: ${artifacts.dir}`);
}
