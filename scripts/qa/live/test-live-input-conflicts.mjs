import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beginLiveArtifacts } from './live-artifacts.mjs';

// Optional Preview smoke; install Playwright separately as described in README.md.
// Set XBRAIN_LIVE_INPUT_ASSET to the confirmed deployed entry path, /assets/index-<hash>.js.
// XBRAIN_LIVE_INPUT_CASE may be all (default), chair, composer, or click.
const preview = 'https://develop-xbrain-virtual-office.dangnhatminh09032002.workers.dev/';
if (process.env.RUN_LIVE !== '1' || process.env.XBRAIN_LIVE_URL !== preview) {
  throw new Error('Opt in explicitly with RUN_LIVE=1 and XBRAIN_LIVE_URL=' + preview);
}
const entryAssetPattern = /^\/assets\/index-[\w-]+\.js$/;
const expectedAsset = process.env.XBRAIN_LIVE_INPUT_ASSET;
assert.ok(
  typeof expectedAsset === 'string' && entryAssetPattern.test(expectedAsset),
  'Set XBRAIN_LIVE_INPUT_ASSET to the exact deployed /assets/index-<hash>.js path.',
);
const cases = ['chair', 'composer', 'click'];
const selection = process.env.XBRAIN_LIVE_INPUT_CASE ?? 'all';
assert.ok(['all', ...cases].includes(selection), 'XBRAIN_LIVE_INPUT_CASE must be all, chair, composer, or click.');

const origin = new URL(preview).origin;
const wsOrigin = origin.replace(/^https:/, 'wss:');
const timeout = 15_000;
const anchors = { A01: [12, 9.5], A03: [-7, 6.5], A05: [-7.5, -7.5] };
const chair = 'chair-meeting-east-1';
const now = () => performance.timeOrigin + performance.now();
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const meters = (value) => Number(value.toFixed(3));
const summary = {
  smoke: 'input-conflicts',
  preview,
  expectedAsset,
  asset: null,
  guests: {},
  cases: Object.fromEntries(cases.map((name) => [name, { status: 'NOT RUN' }])),
  excluded: { focusedNavigationEnter: 'NOT RUN', games: 'NOT RUN' },
};
const artifacts = await beginLiveArtifacts(fileURLToPath(new URL('../../../', import.meta.url)));
let browser;
let clients = [];
let stage = 'launch';

class NotVerified extends Error {}
class QuietFixtureUnavailable extends Error {}
function errorSummary(error) {
  // Never serialize Playwright call logs, URLs from errors, state, user IDs, or request IDs.
  if (
    error instanceof QuietFixtureUnavailable ||
    error instanceof NotVerified ||
    error instanceof assert.AssertionError
  ) {
    return error.message;
  }
  if (error?.name === 'TimeoutError') return 'Browser action timed out.';
  return 'Browser, toolchain, or network error.';
}

async function until(check, reason, ms = timeout) {
  const deadline = now() + ms;
  do {
    const value = await check();
    if (value) return value;
    await delay(100);
  } while (now() < deadline);
  throw new NotVerified(reason);
}

function frameIs(payload, type) {
  // The root type is near the start of these compact frames. Do not decode unrelated data.
  return typeof payload === 'string' && payload.slice(0, 100).includes(`"type":"${type}"`);
}

function installInputTelemetry() {
  window.__xbrainInputSmoke = { e: [] };
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key.toLowerCase() === 'e') {
        window.__xbrainInputSmoke.e.push({
          trusted: event.isTrusted,
          at: performance.timeOrigin + performance.now(),
        });
      }
    },
    true,
  );
}

function isOfficeSocket(rawUrl) {
  const url = new URL(rawUrl);
  return url.origin === wsOrigin && url.pathname === '/api/rooms/office/ws';
}

function guestSocketTrace(source) {
  const start = now();
  const events = [];
  let attempts = 0;
  return {
    attempt() {
      const attempt = ++attempts;
      const seen = new Set();
      return (kind, code) => {
        if (seen.has(kind) || events.length >= 80) return;
        seen.add(kind);
        events.push({
          kind,
          attempt,
          atMs: Math.round(now() - start),
          ...(kind === 'close-frame' && Number.isInteger(code) && code >= 1000 && code <= 4999 ? { code } : {}),
        });
      };
    },
    summary() {
      return attempts ? { status: 'observed', source, attempts, events: events.slice() } : null;
    },
  };
}

function markRoomFrame(mark, opcode, data, outgoing = false) {
  if (outgoing) {
    if (opcode === 1 && frameIs(data, 'JOIN_ROOM')) mark('join-sent');
  } else if (opcode === 1) {
    mark('first-text');
    if (frameIs(data, 'ROOM_SNAPSHOT')) mark('text-snapshot');
  } else if (opcode === 2) {
    mark('first-binary');
    // Office world frames carry FULL=1 as the first byte of a five-byte header.
    if (data.length >= 5 && data[0] === 1) mark('binary-full');
  }
  if (opcode === 8 && data.length >= 2) mark('close-frame', data.readUInt16BE(0));
}

async function observeGuestTransport(context, page, diagnostics) {
  const native = guestSocketTrace('chromium-cdp');
  const fallback = guestSocketTrace('playwright-websocket');
  const unobserved = { status: 'unobserved', source: null, attempts: null, events: [] };
  diagnostics.transport = unobserved;
  page.on('websocket', (socket) => {
    if (!isOfficeSocket(socket.url())) return;
    const mark = fallback.attempt();
    mark('attempt');
    socket.on('close', () => mark('close'));
    socket.on('socketerror', () => mark('error'));
    socket.on('framesent', ({ payload }) => markRoomFrame(mark, typeof payload === 'string' ? 1 : 2, payload, true));
    socket.on('framereceived', ({ payload }) => markRoomFrame(mark, typeof payload === 'string' ? 1 : 2, payload));
  });
  try {
    // Passive native events are not overwritten by Playwright's WebSocket routing shim.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    const sockets = new Map();
    cdp.on('Network.webSocketCreated', ({ requestId, url }) => {
      if (!isOfficeSocket(url)) return;
      const mark = native.attempt();
      sockets.set(requestId, mark);
      mark('attempt');
    });
    cdp.on('Network.webSocketHandshakeResponseReceived', ({ requestId, response }) => {
      sockets.get(requestId)?.(response.status === 101 ? 'open' : 'handshake-rejected');
    });
    cdp.on('Network.webSocketClosed', ({ requestId }) => {
      sockets.get(requestId)?.('close');
      sockets.delete(requestId);
    });
    cdp.on('Network.webSocketFrameError', ({ requestId }) => sockets.get(requestId)?.('error'));
    const onFrame =
      (outgoing) =>
      ({ requestId, response }) => {
        const mark = sockets.get(requestId);
        if (!mark) return;
        const { opcode, payloadData } = response;
        const data = opcode === 1 ? payloadData : Buffer.from(payloadData.slice(0, 8), 'base64');
        markRoomFrame(mark, opcode, data, outgoing);
      };
    cdp.on('Network.webSocketFrameSent', onFrame(true));
    cdp.on('Network.webSocketFrameReceived', onFrame(false));
  } catch {
    // Ready checks do not depend on CDP or Playwright's network observations.
  }
  return () => {
    diagnostics.transport = native.summary() ?? fallback.summary() ?? unobserved;
  };
}

async function renderedWorldReady() {
  function frameReady() {
    const body = document.body;
    const pose = body?.dataset.playerPos?.split(',').map(Number);
    const yaw = Number(body?.dataset.cameraYaw);
    const canvas = document.querySelector('[data-testid="office-canvas-container"] canvas');
    const presence = document.querySelector('[data-testid="human-presence-count"]');
    const stats = window.__VOXEL_QA_STATS__?.();
    return (
      pose?.length === 2 &&
      pose.every(Number.isFinite) &&
      Number.isFinite(yaw) &&
      canvas?.offsetWidth > 0 &&
      canvas.offsetHeight > 0 &&
      presence?.offsetWidth > 0 &&
      (stats === undefined || stats.calls > 0)
    );
  }
  for (let frame = 0; frame < 3; frame++) {
    if (!frameReady()) return false;
    if (frame < 2) await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  return true;
}

async function openGuest(label) {
  stage = `open-guest-${label}`;
  const context = await browser.newContext({ viewport: { width: 960, height: 640 }, serviceWorkers: 'block' });
  const client = { context, label, requests: [], results: [], releases: [], chatSends: 0, pageErrors: 0 };
  const diagnostics = { authHttp: 'not-observed', renderedReady: false };
  summary.guests[label] = diagnostics;
  clients.push(client);
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  await context.routeWebSocket('**/*', (route) =>
    new URL(route.url()).origin === wsOrigin ? route.connectToServer() : route.close(),
  );
  await context.addInitScript(installInputTelemetry);
  const page = await context.newPage();
  client.page = page;
  page.setDefaultTimeout(timeout);
  client.recordTransport = await observeGuestTransport(context, page, diagnostics);
  const assets = new Set();
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && /^\/assets\/index-[\w-]+\.js$/.test(url.pathname) && response.status() === 200) {
      assets.add(url.pathname);
    }
    if (url.origin === origin && url.pathname === '/api/auth/guest' && response.request().method() === 'POST') {
      const status = response.status();
      diagnostics.authHttp = { status, accepted: status >= 200 && status < 300 };
    }
  });
  page.on('pageerror', () => client.pageErrors++);
  page.on('websocket', (socket) => {
    const url = new URL(socket.url());
    if (url.origin !== wsOrigin || url.pathname !== '/api/rooms/office/ws') return;
    socket.on('framesent', ({ payload }) => {
      if (frameIs(payload, 'CHAT_MESSAGE')) client.chatSends++;
      else if (frameIs(payload, 'REQUEST_SIT')) {
        const { chairId, requestId } = JSON.parse(payload);
        client.requests.push({ chairId, requestId, at: now() });
      } else if (frameIs(payload, 'RELEASE_CHAIR')) {
        client.releases.push(JSON.parse(payload).chairId);
      }
    });
    socket.on('framereceived', ({ payload }) => {
      if (frameIs(payload, 'CHAIR_RESULT')) {
        const { chairId, requestId, accepted } = JSON.parse(payload);
        client.results.push({ chairId, requestId, accepted, at: now() });
      }
    });
  });

  const response = await page.goto(preview, { waitUntil: 'domcontentloaded', timeout });
  assert.ok(response?.status() === 200 && page.url() === preview, 'Expected HTTP 200 at the exact Preview root.');
  const entry = await page
    .locator('script[type="module"][src]')
    .evaluateAll((elements) =>
      elements
        .map((element) => new URL(element.src).pathname)
        .find((path) => /^\/assets\/index-[\w-]+\.js$/.test(path)),
    );
  assert.ok(entry && assets.has(entry), 'No HTTP 200 for the Preview entry asset.');
  assert.ok(
    entry === expectedAsset,
    'Preview entry asset differs from the supplied pin. Guest join was not attempted.',
  );
  summary.asset = entry;

  stage = `join-guest-${label}`;
  await page.locator('#guest-display-name').fill(`QA ${label} ${randomUUID().slice(0, 8)}`);
  const joinDeadline = now() + timeout;
  await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách', exact: true }).click({ timeout });
  stage = `render-guest-${label}`;
  const left = Math.floor(joinDeadline - now());
  if (left <= 0) throw new NotVerified('Guest join exceeded the absolute rendered-ready budget.');
  try {
    await page.waitForFunction(renderedWorldReady, undefined, { timeout: left });
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw new NotVerified('Guest world did not reach stable rendered readiness within the join budget.');
    }
    throw error;
  }
  diagnostics.renderedReady = true;
  client.recordTransport();
  return client;
}

const state = ({ page }) =>
  page.evaluate(() => ({
    pos: document.body.dataset.playerPos?.split(',').map(Number),
    yaw: Number(document.body.dataset.cameraYaw),
    sitting: document.body.dataset.sitting,
    zone: document.body.dataset.zone,
  }));
const sit = ({ page }) => page.getByTestId('contextual-interact-hint').filter({ hasText: /Ngồi/i });
const stand = ({ page }) => page.getByTestId('contextual-interact-hint').filter({ hasText: /Đứng dậy/i });

function atAnchor(value, zone) {
  return value.zone === zone && value.sitting === 'false' && dist(value.pos, anchors[zone]) < 0.05;
}

async function nav(client, zone) {
  const { page } = client;
  await page.bringToFront();
  await page.getByTestId('zone-nav-trigger').click();
  await page.getByTestId(`zone-nav-item-${zone}`).click();
  await page.getByTestId('zone-nav-menu').waitFor({ state: 'hidden' });
  await until(
    async () => atAnchor(await state(client), zone),
    `Zone navigation did not reach the standing ${zone} anchor.`,
  );
}

async function hold({ page }, key, during) {
  await page.keyboard.down(key);
  try {
    await during();
  } finally {
    await page.keyboard.up(key);
  }
}

async function moveOnFoot(client, keys, ms) {
  const before = (await state(client)).pos;
  for (const key of keys) {
    await hold(client, key, () => delay(ms));
    await delay(350);
    const after = await state(client);
    assert.ok(after.sitting === 'false', 'Keyboard movement unexpectedly sat the guest.');
    const moved = dist(before, after.pos);
    if (moved >= 0.15) return moved;
  }
  throw new NotVerified('Standing keyboard control did not move at least 0.15 m.');
}

function ack(client, request) {
  return client.results.find((item) => item.requestId === request.requestId && item.chairId === chair);
}

async function release(client) {
  const previous = client.releases.length;
  await client.page.bringToFront();
  await stand(client).click();
  await until(async () => {
    return client.releases[previous] === chair && (await state(client)).sitting === 'false';
  }, 'No matching chair release and standing UI.');
}

function quietPresence(text) {
  const count = text?.trim().match(/^(\d+) người trực tuyến$/)?.[1];
  return count === '1' || count === '2';
}

async function verifyQuietChair(presenceClients, contenders, attempted = false) {
  const counts = await Promise.all(
    presenceClients.map(({ page }) =>
      page
        .getByTestId('human-presence-count')
        .textContent({ timeout: 3000 })
        .catch(() => null),
    ),
  );
  // This uses an intentionally conservative HUD signal, not a proof of room-wide occupancy.
  // The pinned A03 anchor is within radius of exactly one chair on this fixture map.
  const prompts = await Promise.all(
    contenders.map(async (client) => {
      const prompt = sit(client);
      if (!(await prompt.isVisible()) || !(await prompt.isEnabled())) return false;
      return atAnchor(await state(client), 'A03');
    }),
  );
  if (!counts.every(quietPresence) || !prompts.every(Boolean)) {
    const reason = 'Quiet chair fixture not confirmed from both guest HUDs and the standing A03 sit prompt(s).';
    throw attempted ? new NotVerified(reason) : new QuietFixtureUnavailable(reason);
  }
}

async function chairRace() {
  const a = await openGuest('A');
  const b = await openGuest('B');
  stage = 'chair-anchor';
  await nav(a, 'A03');
  await nav(b, 'A03');
  const pair = [a, b];
  await verifyQuietChair(pair, pair);
  stage = 'chair-race';
  await Promise.all(pair.map(({ page }) => page.keyboard.press('e')));
  await until(
    () => pair.every((client) => client.requests[0] && ack(client, client.requests[0])),
    'No matching chair send/result for both native E presses.',
  );
  const events = await Promise.all(pair.map(({ page }) => page.evaluate(() => window.__xbrainInputSmoke.e)));
  assert.ok(
    events.every((list) => list.length === 1 && list[0].trusted),
    'Both native E keydowns must land.',
  );
  const skew = Math.abs(events[0][0].at - events[1][0].at);
  const requests = pair.map((client) => client.requests[0]);
  assert.ok(
    pair.every((client) => client.requests.length === 1) &&
      requests.every((item) => item.chairId === chair) &&
      requests[0].requestId !== requests[1].requestId,
    'Expected exactly one independent request per client for the same chair.',
  );
  const results = pair.map((client, index) => ack(client, requests[index]));
  const overlap = Math.min(...results.map(({ at }) => at)) - Math.max(...requests.map(({ at }) => at));
  if (skew > 100 || overlap < 0) {
    throw new NotVerified('Dispatch skew exceeded 100 ms or both sends were not observed before the first result.');
  }
  assert.ok(
    results.filter((item) => item.accepted === true).length === 1 &&
      results.filter((item) => item.accepted === false).length === 1,
    'Expected one accepted and one rejected chair request.',
  );
  const winner = results[0].accepted ? a : b;
  const loser = winner === a ? b : a;
  await until(async () => {
    const [won, lost] = await Promise.all([state(winner), state(loser)]);
    return won.sitting === 'true' && lost.sitting === 'false' && (await stand(winner).isVisible());
  }, 'Authoritative chair results did not match the seated/standing UI.');

  stage = 'chair-loser-moves';
  await loser.page.bringToFront();
  const moved = await moveOnFoot(loser, ['w', 'd', 's', 'a'], 950);
  assert.ok((await state(winner)).sitting === 'true', 'Loser input displaced the seated winner.');

  stage = 'chair-release-reacquire';
  await release(winner);
  await nav(loser, 'A01');
  // Let the zone-navigation transition settle before the next choice.
  await delay(1900);
  await nav(loser, 'A03');
  await verifyQuietChair(pair, [loser], true);
  const previous = loser.requests.length;
  await loser.page.keyboard.press('e');
  await until(async () => {
    const request = loser.requests[previous];
    return (
      request?.chairId === chair && ack(loser, request)?.accepted === true && (await state(loser)).sitting === 'true'
    );
  }, 'Losing guest could not reserve the same released chair.');
  await release(loser);
  assert.ok(
    (await Promise.all(pair.map(state))).every((value) => value.sitting === 'false'),
    'Both guests must finish standing.',
  );
  return {
    nativeDispatchSkewMs: Number(skew.toFixed(3)),
    observedInFlightOverlapMs: Number(overlap.toFixed(3)),
    accepted: 1,
    rejected: 1,
    loserMovementM: meters(moved),
    reacquiredSameChair: true,
    bothStanding: true,
  };
}

async function composerInput() {
  const client = await openGuest('composer');
  const { page } = client;
  stage = 'composer-focus';
  await nav(client, 'A03');
  const editor = page.getByRole('textbox', { name: 'Nhập tin nhắn trò chuyện', exact: true });
  await page.getByRole('button', { name: /Nhấn Enter (để nhắn tin|nhắn phòng họp A03)/i }).click();
  await editor.click();
  assert.ok(await editor.evaluate((element) => element === document.activeElement), 'Composer did not focus.');

  stage = 'composer-typed-held';
  const before = (await state(client)).pos;
  await page.keyboard.type('wasd');
  let excursion = dist(before, (await state(client)).pos);
  await hold(client, 'w', async () => {
    const deadline = now() + 450;
    do {
      excursion = Math.max(excursion, dist(before, (await state(client)).pos));
      await delay(75);
    } while (now() < deadline);
  });
  await delay(150);
  excursion = Math.max(excursion, dist(before, (await state(client)).pos));
  assert.ok((await editor.inputValue()) === 'wasdw', 'Composer draft did not receive all typed and held input.');
  assert.ok(excursion <= 0.03, 'World movement leaked while the composer had focus.');
  // Only the draft is populated. Clear it via native keys and never press Enter.
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  assert.ok((await editor.inputValue()) === '', 'Composer draft did not clear.');
  await page.keyboard.press('Escape');
  await editor.waitFor({ state: 'hidden' });

  stage = 'composer-world-comparison';
  const moved = await moveOnFoot(client, ['w'], 1450);
  assert.ok(client.chatSends === 0, 'Observed an unexpected outgoing chat frame.');
  return { draftReceived: true, draftMotionM: meters(excursion), worldMotionM: meters(moved), chatSent: false };
}

async function clickQueue() {
  const client = await openGuest('click');
  const { page } = client;
  const canvas = page.locator('[data-testid="office-canvas-container"] canvas');
  const point = { x: 413, y: 384 };
  async function clickFloor() {
    assert.ok(
      await canvas.evaluate((element, { x, y }) => document.elementFromPoint(x, y) === element, point),
      'The demonstrated floor point is not unobstructed canvas.',
    );
    await page.mouse.move(point.x, point.y);
    await delay(180);
    assert.ok(!(await page.getByTestId('world-hover-tooltip').isVisible()), 'Floor point has an interaction tooltip.');
    await page.mouse.click(point.x, point.y);
  }

  async function resetReception() {
    const current = await state(client);
    if (atAnchor(current, 'A01')) return;
    // A same-zone request does not reliably re-center.
    if (current.zone === 'A01') {
      await nav(client, 'A05');
      await delay(1900);
    }
    await nav(client, 'A01');
    await delay(500);
  }

  stage = 'click-baseline';
  await resetReception();
  const before = await state(client);
  await clickFloor();
  await delay(3700);
  const baseline = await state(client);
  const motion = dist(before.pos, baseline.pos);
  assert.ok(
    baseline.sitting === 'false' && motion >= 1.4,
    'Floor click did not establish a standing auto-walk baseline.',
  );

  stage = 'click-reset';
  await resetReception();
  const start = await state(client);
  assert.ok(
    dist(start.pos, before.pos) < 0.05 && Math.abs(start.yaw - before.yaw) <= 0.01,
    'Baseline and interruption did not start from the same position and camera yaw.',
  );
  const vec = baseline.pos.map((value, index) => value - start.pos[index]);
  const along = (p) => ((p[0] - start.pos[0]) * vec[0] + (p[1] - start.pos[1]) * vec[1]) / motion;
  const forward = vec[0] * -Math.sin(start.yaw) + vec[1] * -Math.cos(start.yaw);
  const right = vec[0] * Math.cos(start.yaw) + vec[1] * -Math.sin(start.yaw);
  const reverse = Math.abs(forward) > Math.abs(right) ? (forward > 0 ? 's' : 'w') : right > 0 ? 'a' : 'd';

  stage = 'click-interrupt';
  await clickFloor();
  const interrupted = await until(
    async () => {
      const { pos } = await state(client);
      return dist(start.pos, pos) >= 0.2 && pos;
    },
    'Second click did not start walking.',
    1400,
  );
  assert.ok(along(interrupted) < motion - 0.85, 'The second click had walked too far before it could be interrupted.');
  await hold(client, reverse, () => delay(530));
  await delay(300);
  const after = await state(client);
  const reversal = along(interrupted) - along(after.pos);
  assert.ok(
    after.sitting === 'false' && reversal >= 0.12,
    'Manual input did not reverse movement away from the click destination.',
  );
  let drift = 0;
  let settled;
  const deadline = now() + 1500;
  do {
    settled = await state(client);
    drift = Math.max(drift, dist(after.pos, settled.pos));
    assert.ok(
      settled.sitting === 'false' && drift <= 0.15 && dist(settled.pos, baseline.pos) >= 0.85,
      'Canceled auto-walk resumed or reached the original destination.',
    );
    await delay(100);
  } while (now() < deadline);

  stage = 'click-restart';
  await clickFloor();
  await until(
    async () => {
      const value = await state(client);
      return value.sitting === 'false' && dist(value.pos, settled.pos) >= 0.35;
    },
    'A fresh native click did not restart movement.',
    2600,
  );
  return {
    baselineMotionM: meters(motion),
    manualReversalM: meters(reversal),
    postKeyDriftM: meters(drift),
    newClickWorked: true,
  };
}

function proxyOptions() {
  if (!process.env.XBRAIN_LIVE_PROXY) return undefined;
  const url = new URL(process.env.XBRAIN_LIVE_PROXY);
  return {
    server: `${url.protocol}//${url.host}`,
    ...(url.username ? { username: decodeURIComponent(url.username), password: decodeURIComponent(url.password) } : {}),
  };
}

try {
  const entry = process.env.XBRAIN_PLAYWRIGHT_MODULE;
  const { chromium } = await import(entry ? pathToFileURL(entry).href : 'playwright');
  browser = await chromium.launch({
    executablePath: process.env.XBRAIN_CHROME,
    proxy: proxyOptions(),
    args: [
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      ...(process.env.XBRAIN_SOFTWARE_WEBGL === '1'
        ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : []),
    ],
  });
  const scenarios = { chair: chairRace, composer: composerInput, click: clickQueue };
  for (const name of cases) {
    if (selection !== 'all' && selection !== name) continue;
    try {
      const metrics = await scenarios[name]();
      assert.ok(
        clients.every((client) => client.chatSends === 0),
        'Observed an unexpected outgoing chat frame.',
      );
      assert.ok(
        clients.every((client) => client.pageErrors === 0),
        'Uncaught page error in a test context.',
      );
      summary.cases[name] = { status: 'PASS', ...metrics };
    } catch (error) {
      if (error instanceof QuietFixtureUnavailable) {
        summary.cases[name] = { status: 'NOT RUN', stage, reason: errorSummary(error) };
        if (selection === name) process.exitCode = 1;
      } else {
        summary.cases[name] = { status: 'FAIL / NOT VERIFIED', stage, reason: errorSummary(error) };
        process.exitCode = 1;
      }
    } finally {
      for (const client of clients) {
        if (!summary.guests[client.label].renderedReady) client.recordTransport?.();
      }
      await Promise.all(clients.map(({ context }) => context.close()));
      clients = [];
    }
  }
} catch (error) {
  summary.blocked = { stage, reason: errorSummary(error) };
  process.exitCode = 1;
} finally {
  try {
    await browser?.close();
  } finally {
    await artifacts.finish(summary);
    console.log(JSON.stringify(summary, null, 2));
    console.log(`Artifact: ${artifacts.dir}/summary.json`);
  }
}
