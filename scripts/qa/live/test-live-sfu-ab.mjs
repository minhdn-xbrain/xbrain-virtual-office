import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, mkdtemp, open, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beginLiveArtifacts } from './live-artifacts.mjs';

// One bounded arm per execution. Use the same fixture accounts, movement, rate,
// playback buffer, browser flags and endpoint in each arm; counterbalance order.
// For an impaired lab compare both arms under the same isolated, externally
// controlled link. This script never requests route-level impairment on Preview.
// --self-test does not import Playwright or make any browser/network request.
const preview = 'https://develop-xbrain-virtual-office.dangnhatminh09032002.workers.dev/';
const origin = new URL(preview).origin;
const hostname = new URL(preview).hostname;
const guestId = /^guest:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const cookieName = '__Host-xbrain_session';
const roomPath = '/api/rooms/office/ws';
const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const now = () => performance.timeOrigin + performance.now();
const why = (message) => Object.assign(new Error(message), { safeReport: true });
const number = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : null);

function readConfig(env) {
  if (env.RUN_LIVE !== '1' || env.XBRAIN_LIVE_SFU_AB !== '1' || env.XBRAIN_LIVE_URL !== preview)
    throw why('Exact develop Preview and explicit SFU A/B opt-in required.');
  if (
    !/^[\da-f]{40}$/.test(env.XBRAIN_LIVE_SHA ?? '') ||
    !/^\/assets\/index-[\w-]+\.js$/.test(env.XBRAIN_LIVE_ASSET ?? '') ||
    !/^[\da-f]{64}$/.test(env.XBRAIN_SFU_AB_ASSET_SHA256 ?? '')
  )
    throw why('Confirmed release SHA, exact served JS path and SHA-256 required.');
  const mode = env.XBRAIN_SFU_AB_ARM;
  if (mode !== 'ws-only' && mode !== 'hybrid') throw why('Specify one arm: ws-only or hybrid.');
  const bufferMs = env.XBRAIN_SFU_AB_BUFFER_MS;
  if (!/^\d{1,3}$/.test(bufferMs ?? '') || Number(bufferMs) > 500)
    throw why('Specify the common playback buffer (0–500 ms) for both arms.');
  const fault = env.XBRAIN_SFU_AB_FAULT;
  if (fault != null && (fault !== 'close-observer-rtc' || mode !== 'hybrid'))
    throw why('SFU-only close is available only on the hybrid arm.');
  const manifest = env.XBRAIN_SFU_AB_GUEST_MANIFEST;
  if (!manifest || !isAbsolute(manifest))
    throw why('Supply the absolute path to the private 4–5 Guest cohort manifest.');
  if (env.XBRAIN_SFU_AB_FIXTURES != null) throw why('Username/password fixtures are not allowed in this runner.');
  return {
    mode,
    bufferMs: Number(bufferMs),
    fault: Boolean(fault),
    manifest,
    release: env.XBRAIN_LIVE_SHA,
    asset: env.XBRAIN_LIVE_ASSET,
    digest: env.XBRAIN_SFU_AB_ASSET_SHA256,
  };
}

async function privateJson(path) {
  let file;
  try {
    if (typeof constants.O_NOFOLLOW !== 'number') throw new Error();
    file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await file.stat();
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      (info.mode & 0o777) !== 0o600 ||
      typeof process.getuid !== 'function' ||
      info.uid !== process.getuid() ||
      info.size < 2 ||
      info.size > 65_536
    )
      throw new Error();
    // A short bounded read avoids loading an unexpectedly enlarged file after fstat.
    const bytes = Buffer.alloc(65_537);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== info.size) throw new Error();
    return JSON.parse(bytes.subarray(0, bytesRead).toString('utf8'));
  } catch {
    throw why('Guest cohort and storage state must be small, owner-only mode-0600 regular JSON files.');
  } finally {
    await file?.close();
  }
}
function fixtureManifest(items) {
  if (
    !Array.isArray(items) ||
    items.length < 4 ||
    items.length > 5 ||
    !items.every(
      (item) =>
        item &&
        Object.keys(item).length === 3 &&
        guestId.test(item.id ?? '') &&
        /^qa_sfu_[a-z0-9_]{1,17}$/.test(item.alias ?? '') &&
        /^[a-zA-Z0-9_-]{1,48}\.json$/.test(item.storageFile ?? ''),
    ) ||
    ['id', 'alias', 'storageFile'].some((key) => new Set(items.map((i) => i[key])).size !== items.length)
  )
    throw why('Expected 4–5 distinct exact Guest IDs, synthetic aliases and same-directory storage filenames.');
  return items;
}
function cookieOnly(state, nowSeconds = Date.now() / 1000) {
  const c = state?.cookies?.[0];
  if (
    !Array.isArray(state?.cookies) ||
    state.cookies.length !== 1 ||
    !Array.isArray(state.origins) ||
    state.origins.some((item) => item?.origin !== origin) ||
    c?.name !== cookieName ||
    c.domain !== hostname ||
    c.path !== '/' ||
    c.httpOnly !== true ||
    c.secure !== true ||
    c.sameSite !== 'Strict' ||
    !/^[a-f0-9]{64}$/.test(c.value ?? '') ||
    !Number.isFinite(c.expires) ||
    c.expires <= nowSeconds + 180 ||
    c.partitionKey != null
  )
    throw why('Expected one unexpired, host-only Preview Guest session cookie and no other credential.');
  // Never apply retained localStorage, IndexedDB, unrelated origins or extra cookie attributes.
  return {
    cookies: [
      {
        name: cookieName,
        value: c.value,
        domain: hostname,
        path: '/',
        expires: c.expires,
        httpOnly: true,
        secure: true,
        sameSite: 'Strict',
      },
    ],
    origins: [],
  };
}
function isExpectedGuest(user, fixture) {
  return (
    user?.id === fixture.id &&
    user.displayName === fixture.alias &&
    user.accountType === 'guest' &&
    user.username == null &&
    Array.isArray(user.roles) &&
    user.roles.length === 1 &&
    user.roles[0] === 'guest'
  );
}
async function loadGuestFixtures(manifest) {
  const rows = fixtureManifest(await privateJson(manifest));
  const fixtures = [];
  for (const row of rows)
    fixtures.push({
      id: row.id,
      alias: row.alias,
      state: cookieOnly(await privateJson(join(dirname(manifest), row.storageFile))),
    });
  if (new Set(fixtures.map((fixture) => fixture.state.cookies[0].value)).size !== fixtures.length)
    throw why('Guest sessions must have distinct private cookies.');
  return fixtures;
}

async function until(check, message, ms = 9500) {
  const deadline = performance.now() + ms;
  do {
    const result = await check();
    if (result) return result;
    await sleep(100);
  } while (performance.now() < deadline);
  throw why(message);
}

function installProbe({ safeOrigin, officePath, mode, bufferMs, expectedId }) {
  if (location.origin !== safeOrigin) return;
  sessionStorage.setItem('xbrain:qa:hybrid-v1', JSON.stringify({ capture: true, mode, bufferMs }));
  let room;
  let roomGeneration = 0;
  let ownId;
  let advertisedHz;
  let advertisedPeak = 0;
  let armedKey;
  let keyAt;
  let canvasState;
  let targetId;
  let frames = [];
  const pcs = new Set();
  let holdRtcClosed = false;
  const NativeSocket = WebSocket;
  globalThis.WebSocket = class extends NativeSocket {
    constructor(rawUrl, protocols) {
      const url = new URL(rawUrl, location.href);
      if (url.origin !== safeOrigin.replace(/^https:/, 'wss:') || url.pathname !== officePath)
        throw new Error('Harness prevented an unexpected socket.');
      super(rawUrl, protocols);
      room = this;
      roomGeneration++;
      this.addEventListener('message', ({ data }) => {
        if (typeof data !== 'string' || !['"ROOM_SNAPSHOT"', '"SFU_PEERS"'].some((t) => data.slice(0, 130).includes(t)))
          return;
        try {
          const item = JSON.parse(data);
          if (
            item.type === 'ROOM_SNAPSHOT' &&
            item.roomId === 'office' &&
            item.playerId === expectedId &&
            Number.isInteger(item.sfuHz) &&
            item.sfuHz >= 0 &&
            item.sfuHz <= 40
          ) {
            ownId = item.playerId;
            advertisedHz = item.sfuHz;
            advertisedPeak = Math.max(advertisedPeak, advertisedHz);
          } else if (item.type === 'SFU_PEERS' && Number.isInteger(item.hz) && item.hz >= 0) {
            advertisedHz = item.hz;
            advertisedPeak = Math.max(advertisedPeak, advertisedHz);
          }
        } catch {}
      });
    }
    send(data) {
      let type;
      try {
        type = JSON.parse(data).type;
      } catch {}
      if (['JOIN_ROOM', 'PING', 'MOVEMENT'].includes(type) || (mode === 'hybrid' && type === 'SFU_REQUEST'))
        return super.send(data);
    }
  };
  const NativeRtc = globalThis.RTCPeerConnection;
  if (NativeRtc) {
    globalThis.RTCPeerConnection = class extends NativeRtc {
      constructor(...args) {
        if (holdRtcClosed) throw new Error('Harness intentionally isolated this observer’s SFU transport.');
        super(...args);
        pcs.add(this);
        this.addEventListener('connectionstatechange', () => {
          if (this.connectionState === 'closed') pcs.delete(this);
        });
      }
    };
  }
  function sceneState() {
    const canvas = document.querySelector('[data-testid="office-canvas-container"] canvas');
    if (!canvas) return;
    if (canvasState?.gl?.domElement === canvas) return canvasState;
    for (
      let fiber = canvas[Object.keys(canvas).find((k) => k.startsWith('__reactFiber$'))], depth = 0;
      fiber && depth < 20;
      fiber = fiber.return, depth++
    ) {
      for (let hook = fiber.memoizedState, i = 0; hook && i < 45; hook = hook.next, i++) {
        const state = hook.memoizedState?.current;
        if (state?.gl?.domElement === canvas && typeof state.scene?.getObjectByName === 'function')
          return (canvasState = state);
      }
    }
  }
  let lastFrame;
  function sample() {
    if (targetId && frames.length < 512) {
      const state = sceneState();
      const frame = state?.gl?.info?.render?.frame;
      const actor = state?.scene?.getObjectByName('remote-player-' + targetId);
      if (actor?.parent && actor.visible && Number.isInteger(frame) && frame !== lastFrame) {
        lastFrame = frame;
        frames.push({ at: performance.now(), frame, pose: [actor.position.x, actor.position.z] });
      }
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.isTrusted && !e.repeat && e.key === armedKey) keyAt = performance.now();
    },
    true,
  );
  window.__XBRAIN_SFU_HARNESS__ = {
    identity: () => ownId,
    socketReady: () => room?.readyState === NativeSocket.OPEN,
    roomGeneration: () => roomGeneration,
    advertisedHz: () => advertisedHz,
    advertisedPeak: () => advertisedPeak,
    watch: (id) => {
      const state = sceneState();
      const actor = state?.scene?.getObjectByName('remote-player-' + id);
      if (!actor?.parent) return false;
      lastFrame = state.gl.info.render.frame;
      targetId = id;
      frames = [];
      return true;
    },
    arm: (key) => {
      armedKey = key;
      keyAt = undefined;
    },
    keyAt: () => keyAt,
    drawn: () => frames.slice(),
    fault: () => {
      const open = [...pcs].filter((pc) => pc.connectionState === 'connected');
      if (!open.length) return null;
      const tMs = performance.now();
      holdRtcClosed = true;
      for (const pc of open) pc.close();
      return tMs;
    },
  };
}

// Node and each tab use their own monotonic epoch. Estimate each browser→runner offset
// from several bracketing calls. Only publish cross-page values with their uncertainty.
async function calibrate(page) {
  const brackets = [];
  for (let i = 0; i < 5; i++) {
    const before = now();
    const instant = await page.evaluate(() => performance.timeOrigin + performance.now());
    const after = now();
    brackets.push({ offset: (before + after) / 2 - instant, uncertainty: (after - before) / 2 });
  }
  return chooseClock(brackets);
}
function chooseClock(brackets) {
  return brackets.toSorted((a, b) => a.uncertainty - b.uncertainty)[0];
}
function elapsed(start, end, uncertainty) {
  return uncertainty <= 20 && end >= start ? number(end - start) : null;
}
function percentile(values, quantile) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return number(sorted[Math.ceil(quantile * sorted.length) - 1]);
}
function motionDraw(frames, base) {
  return frames.find((s) => Math.hypot(s.pose[0] - base[0], s.pose[1] - base[1]) >= 0.18);
}
const dbg = (page) => page.evaluate(() => window.__XBRAIN_HYBRID_QA__?.() ?? null);
async function findDraw(observer, peerSlot, after, source) {
  const snap = await dbg(observer);
  return snap?.events.find(
    (event) =>
      event.kind === 'remote-draw' &&
      event.peer === peerSlot &&
      event.tMs >= after &&
      event.source === source &&
      event.deltaMeters > 0.005,
  );
}

async function verifyBuild(browser, cfg) {
  const unauthenticated = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const html = await unauthenticated.request.get(preview, { maxRedirects: 0, timeout: 11_000 });
    const entry = await unauthenticated.request.get(origin + cfg.asset, { maxRedirects: 0, timeout: 11_000 });
    if (
      !html.ok() ||
      !(await html.text()).includes('src="' + cfg.asset + '"') ||
      !entry.ok() ||
      sha(await entry.body()) !== cfg.digest
    )
      throw why('Uncredentialed exact-build verification failed; no Guest contexts opened.');
  } finally {
    await unauthenticated.close();
  }
}

async function prepareGuest(browser, fixture) {
  const context = await browser.newContext({
    viewport: { width: 960, height: 640 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    storageState: fixture.state,
  });
  try {
    const response = await context.request.get(origin + '/api/auth/session', { maxRedirects: 0, timeout: 11_000 });
    if (!response.ok() || !isExpectedGuest((await response.json()).user, fixture))
      throw why('A retained session did not authenticate as the exact expected synthetic Guest.');
    return { context, id: fixture.id };
  } catch (err) {
    await context.close().catch(() => {});
    throw err;
  }
}

async function joinGuest(prepared, cfg) {
  const { context, id } = prepared;
  try {
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin || !['GET', 'HEAD'].includes(request.method())) return route.abort();
      if (request.resourceType() !== 'script') return route.continue();
      if (url.pathname !== cfg.asset) {
        // Never run alternative hashed entry JS with a retained session.
        if (/^\/assets\/index-[\w-]+\.js$/.test(url.pathname)) return route.abort();
        return route.continue();
      }
      try {
        // Verify the actual entry bytes before they execute or trigger session restore.
        const response = await route.fetch({ maxRedirects: 0, timeout: 11_000 });
        const bytes = await response.body();
        if (!response.ok() || sha(bytes) !== cfg.digest) return route.abort();
        return route.fulfill({ response, body: bytes });
      } catch {
        return route.abort();
      }
    });
    await context.addInitScript(installProbe, {
      safeOrigin: origin,
      officePath: roomPath,
      mode: cfg.mode,
      bufferMs: cfg.bufferMs,
      expectedId: id,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(13_000);
    // Do not route WebSocket through Playwright: it substitutes the native constructor.
    const [entry] = await Promise.all([
      page.waitForResponse((response) => response.url() === origin + cfg.asset && response.ok()),
      page.goto(preview, { waitUntil: 'domcontentloaded' }),
    ]);
    if ((await page.locator('script[src="' + cfg.asset + '"]').count()) !== 1 || sha(await entry.body()) !== cfg.digest)
      throw why('Preview version/digest mismatch before accepting any sign-in.');
    // AppShell restores retained Guests with GET /api/auth/session. Never sign in
    // as a new Guest; creation changes the actor ID and invalidates the A/B cohort.
    await until(
      () =>
        page.evaluate(() => {
          const hook = window.__XBRAIN_SFU_HARNESS__;
          return (
            document.body.dataset.zone === 'A01' &&
            hook?.socketReady() &&
            window.__VOXEL_QA_STATS__?.().calls > 0 &&
            hook.identity()
          );
        }),
      'Retained Guest did not restore to rendered A01 with the same room actor ID.',
      17_000,
    );
    const check = await dbg(page);
    if (!check || check.mode !== cfg.mode || check.bufferMs !== cfg.bufferMs)
      throw why('Requested arm/common buffer not confirmed by the exact Preview debug hook.');
    const settings = page.getByTestId('settings-popover-trigger');
    await settings.click();
    const low = page.getByTestId('graphics-preset-low');
    await low.click();
    if ((await low.getAttribute('aria-pressed')) !== 'true')
      throw why('Fixed graphics preset could not be applied to both arms.');
    await settings.click();
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    return {
      context,
      page,
      ...(await page.evaluate(() => {
        const probe = window.__XBRAIN_SFU_HARNESS__;
        return { id: probe.identity(), advertisedHz: probe.advertisedHz() };
      })),
    };
  } catch (err) {
    await context.close().catch(() => {});
    throw err;
  }
}

async function leg(publisher, receiver, slot, key, source) {
  const both = [publisher.page, receiver.page];
  const generations = await Promise.all(
    both.map((page) => page.evaluate(() => window.__XBRAIN_SFU_HARNESS__.roomGeneration())),
  );
  const [sender, receiverClock] = await Promise.all([calibrate(publisher.page), calibrate(receiver.page)]);
  const clockUncertainty = sender.uncertainty + receiverClock.uncertainty;
  const baseline = await until(
    () =>
      receiver.page.evaluate((id) => {
        const actor = window.__VOXEL_QA_STATS__?.().remoteActors.find((a) => a.id === id);
        if (!actor?.nameplate?.visible || !window.__XBRAIN_SFU_HARNESS__.watch(id)) return null;
        return [actor.position[0], actor.position[2]];
      }, publisher.id),
    'No independently visible fixture baseline.',
  );
  const receiverZero = await receiver.page.evaluate(() => ({
    timeOrigin: performance.timeOrigin,
    now: performance.now(),
  }));
  const senderOrigin = await publisher.page.evaluate(() => performance.timeOrigin);
  await publisher.page.evaluate((k) => window.__XBRAIN_SFU_HARNESS__.arm(k), key);
  await publisher.page.keyboard.down(key);
  try {
    await sleep(900);
  } finally {
    await publisher.page.keyboard.up(key);
  }
  const input = await publisher.page.evaluate(() => window.__XBRAIN_SFU_HARNESS__.keyAt());
  if (!Number.isFinite(input)) throw why('Trusted fixture input was not observed.');
  const inputRunner = senderOrigin + input + sender.offset;
  const inputOnReceiver = inputRunner - receiverZero.timeOrigin - receiverClock.offset;
  const independentlyDrawn = await until(async () => {
    const draws = await receiver.page.evaluate(() => window.__XBRAIN_SFU_HARNESS__.drawn());
    return motionDraw(
      draws.filter((s) => s.at >= receiverZero.now),
      baseline,
    );
  }, 'Requested motion was not visibly rendered on the independent observer.');
  // A position threshold from one sampler is not enough to assign a transport.
  // Require matching real scene/motion plus diagnostic onAfterRender for this peer.
  const draw = await until(async () => {
    const snap = await dbg(receiver.page);
    return snap?.events
      .filter(
        (e) =>
          e.kind === 'remote-draw' &&
          e.peer === slot &&
          e.source === source &&
          e.tMs >= inputOnReceiver - clockUncertainty &&
          Math.abs(e.tMs - independentlyDrawn.at) <= 150 &&
          e.deltaMeters >= 0.005,
      )
      .toSorted((a, b) => Math.abs(a.tMs - independentlyDrawn.at) - Math.abs(b.tMs - independentlyDrawn.at))[0];
  }, 'No matching source-tagged native draw for this motion.');
  if (
    !(
      await Promise.all(
        both.map((page, index) =>
          page.evaluate((generation) => {
            const probe = window.__XBRAIN_SFU_HARNESS__;
            return probe.socketReady() && probe.roomGeneration() === generation && probe.advertisedPeak() <= 20;
          }, generations[index]),
        ),
      )
    ).every(Boolean)
  )
    throw why('Room reconnection or an unexpected SFU rate invalidated the trial.');
  const snapshot = await dbg(receiver.page);
  const arrival = snapshot?.events
    .toReversed()
    .find(
      (e) =>
        e.kind === 'pose-accepted' &&
        e.source === source &&
        e.peer === slot &&
        e.seq === draw.seq &&
        e.tMs >= inputOnReceiver - clockUncertainty &&
        e.tMs <= draw.tMs,
    );
  return {
    source,
    inputToVisibleMs: elapsed(
      inputRunner,
      receiverZero.timeOrigin + independentlyDrawn.at + receiverClock.offset,
      clockUncertainty,
    ),
    clockUncertaintyMs: number(clockUncertainty),
    drawnDisplacementM: number(
      Math.hypot(independentlyDrawn.pose[0] - baseline[0], independentlyDrawn.pose[1] - baseline[1]),
    ),
    selectedSourceDraw: 'observed',
    selectedBracketArrival: arrival ? 'observed' : 'unobserved',
    arrivalToSourceTaggedDrawMs: arrival ? number(draw.tMs - arrival.tMs) : null,
    acceptedSamplesToSourceTaggedDraw:
      snapshot?.events.filter(
        (e) =>
          e.kind === 'pose-accepted' &&
          e.source === source &&
          e.peer === slot &&
          e.tMs >= inputOnReceiver - clockUncertainty &&
          e.tMs <= draw.tMs,
      ).length ?? null,
  };
}

async function run(cfg, fixtures) {
  const result = {
    test: 'ws-sfu-pilot',
    expectedRelease: cfg.release,
    verifiedAsset: cfg.asset,
    arm: cfg.mode,
    bufferMs: cfg.bufferMs,
    networkCondition: 'unshaped by this harness',
    graphicsPreset: 'low',
    renderedMotionThresholdM: 0.18,
    platform: 'Chromium SwiftShader',
    budgetClients: fixtures.length,
    cohort: 'retained synthetic Guest sessions (no login or recreation)',
    joined: 0,
    legs: [],
    fault: { status: 'NOT RUN' },
    status: 'NOT RUN',
  };
  let browser;
  let artifacts;
  let timer;
  let stage = 'setup';
  let closed = false;
  const sessions = [];
  async function perform() {
    const module = process.env.XBRAIN_PLAYWRIGHT_MODULE;
    if (!module) throw why('Set XBRAIN_PLAYWRIGHT_MODULE to an installed Playwright ESM module.');
    const { chromium } = await import(pathToFileURL(module).href);
    const proxyUrl = process.env.HTTPS_PROXY ?? process.env.https_proxy;
    let proxy;
    if (proxyUrl) {
      const parsed = new URL(proxyUrl);
      proxy = {
        server: parsed.origin,
        ...(parsed.username
          ? {
              username: decodeURIComponent(parsed.username),
              password: decodeURIComponent(parsed.password),
            }
          : {}),
      };
    }
    browser = await chromium.launch({
      executablePath: process.env.XBRAIN_CHROME || undefined,
      proxy,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    });
    if (closed) {
      await browser.close();
      return;
    }
    stage = 'public-build-preflight';
    await verifyBuild(browser, cfg);
    stage = 'retained-session-verification';
    const authenticated = [];
    for (const fixture of fixtures) authenticated.push(await prepareGuest(browser, fixture));
    stage = 'restore';
    for (const prepared of authenticated) {
      sessions.push(await joinGuest(prepared, cfg));
      result.joined = sessions.length;
    }
    if (new Set(sessions.map((f) => f.id)).size !== fixtures.length)
      throw why('Expected distinct stable synthetic Guest identities.');
    const [publisher, receiver] = sessions;
    stage = 'selected-source-setup';
    // This count is a conservative local signal, not a global room inventory.
    // In addition, require each measuring observer to see the other fixture.
    const counts = await Promise.all(
      [publisher, receiver].map((f) => f.page.getByTestId('human-presence-count').textContent()),
    );
    if (
      counts.some((count) => Number(count?.match(/^\d+/)?.[0]) !== fixtures.length) ||
      !(await publisher.page.getByTestId('remote-tag-' + receiver.id).count()) ||
      !(await receiver.page.getByTestId('remote-tag-' + publisher.id).count())
    )
      throw why('Fixture-only local presence could not be confirmed; no intentional motion sent.');
    result.advertisedSfuHz = [...new Set(sessions.map((f) => f.advertisedHz))].sort((a, b) => a - b);
    if (cfg.mode === 'hybrid' && result.advertisedSfuHz.some((hz) => hz > 20))
      throw why('Pilot did not prove its advertised SFU cap of 20 Hz; motion withheld.');
    const slot = await until(
      () =>
        receiver.page.evaluate((id) => {
          const slot = window.__XBRAIN_HYBRID_QA_PEER_SLOT__?.(id);
          return Number.isInteger(slot) ? { slot } : null;
        }, publisher.id),
      'No synthetic peer slot in the exact deployed QA contract.',
    );
    const expected = cfg.mode === 'hybrid' ? 'sfu' : 'websocket';
    if (cfg.mode === 'hybrid') {
      // No offered/open channel is counted. Brief trusted motion primes this pair;
      // require an actual SFU arrival before starting the measured sequence.
      await publisher.page.keyboard.down('a');
      try {
        await sleep(650);
      } finally {
        await publisher.page.keyboard.up('a');
      }
      await until(
        async () => (await dbg(receiver.page))?.events.some((e) => e.kind === 'first-accepted' && e.peer === slot.slot),
        'SFU did not deliver any accepted sample from the synthetic publisher.',
      );
      await sleep(cfg.bufferMs + 400);
    }
    stage = 'motion';
    for (const key of ['d', 'a', 'd', 'a']) {
      result.legs.push(await leg(publisher, receiver, slot.slot, key, expected));
      await sleep(cfg.bufferMs + 350);
    }
    if (cfg.fault) {
      stage = 'observer-sfu-close';
      const baseline = await receiver.page.evaluate(() => {
        const probe = window.__XBRAIN_SFU_HARNESS__;
        return { now: performance.now(), generation: probe.roomGeneration() };
      });
      await publisher.page.keyboard.down('d');
      try {
        await until(
          () => findDraw(receiver.page, slot.slot, baseline.now, 'sfu'),
          'Could not establish active SFU motion immediately before the dedicated fault.',
          2500,
        );
        const at = await receiver.page.evaluate((peer) => {
          const events = window.__XBRAIN_HYBRID_QA__?.().events ?? [];
          const active = events.findLast((e) => e.kind === 'remote-draw' && e.peer === peer);
          if (active?.source !== 'sfu' || performance.now() - active.tMs > 150) return null;
          return window.__XBRAIN_SFU_HARNESS__.fault();
        }, slot.slot);
        if (!Number.isFinite(at))
          throw why('SFU continuity just before the dedicated fault was not established; close not induced.');
        const next = await until(
          () => findDraw(receiver.page, slot.slot, at, 'websocket'),
          'No source-tagged fallback motion observed after closing observer SFU.',
          1200,
        );
        const after = await receiver.page.evaluate((g) => {
          const probe = window.__XBRAIN_SFU_HARNESS__;
          return probe.socketReady() && probe.roomGeneration() === g && probe.advertisedPeak() <= 20;
        }, baseline.generation);
        if (!after)
          throw why('The existing authenticated WebSocket did not remain open across the observer SFU fault.');
        result.fault = {
          status: 'observed',
          sfuOnlyCloseToMotionDrawMs: number(next.tMs - at),
          authenticatedWebSocketOpenAfter: true,
          transition: next.transition ?? null,
          firstFallbackFrameDeltaM: number(next.deltaMeters),
        };
      } finally {
        await publisher.page.keyboard.up('d');
      }
    }
    const valid = result.legs.map((l) => l.inputToVisibleMs).filter((v) => v !== null);
    result.inputToVisibleMs = {
      validSamples: valid.length,
      p50: percentile(valid, 0.5),
      p95: percentile(valid, 0.95),
      status: valid.length === result.legs.length ? 'observed' : 'clock-limited',
    };
    result.status = 'PASS (scoped arm observation; not A/B acceptance or Windows performance)';
  }
  try {
    artifacts = await beginLiveArtifacts(workspace);
    await Promise.race([
      perform(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(why('Bounded benchmark duration elapsed.')), 150_000);
      }),
    ]);
  } catch (error) {
    result.status = 'NOT RUN / NOT VERIFIED';
    result.limit = { stage, reason: error?.safeReport ? error.message : 'Browser, toolkit, or network action failed.' };
    process.exitCode = 1;
  } finally {
    closed = true;
    clearTimeout(timer);
    await browser?.close().catch(() => {});
    await artifacts?.finish(result);
    console.log(JSON.stringify(result));
  }
}

async function selfTest() {
  const valid = {
    RUN_LIVE: '1',
    XBRAIN_LIVE_SFU_AB: '1',
    XBRAIN_LIVE_URL: preview,
    XBRAIN_LIVE_SHA: '1'.repeat(40),
    XBRAIN_LIVE_ASSET: '/assets/index-test.js',
    XBRAIN_SFU_AB_ASSET_SHA256: '2'.repeat(64),
    XBRAIN_SFU_AB_ARM: 'hybrid',
    XBRAIN_SFU_AB_BUFFER_MS: '120',
    XBRAIN_SFU_AB_GUEST_MANIFEST: '/mock-private/cohort.json',
  };
  assert.equal(readConfig(valid).bufferMs, 120);
  const rejections = [
    { RUN_LIVE: '0' },
    { XBRAIN_LIVE_SFU_AB: '' },
    { XBRAIN_LIVE_URL: 'https://example.test/' },
    { XBRAIN_SFU_AB_ASSET_SHA256: 'invalid' },
    { XBRAIN_LIVE_ASSET: '/assets/a.js?tag=bad' },
    { XBRAIN_SFU_AB_BUFFER_MS: 'NaN' },
    { XBRAIN_SFU_AB_BUFFER_MS: '501' },
    { XBRAIN_SFU_AB_ARM: 'ws-only', XBRAIN_SFU_AB_FAULT: 'close-observer-rtc' },
    { XBRAIN_SFU_AB_FIXTURES: '[]' },
    { XBRAIN_SFU_AB_GUEST_MANIFEST: 'relative/cohort.json' },
    { XBRAIN_SFU_AB_GUEST_MANIFEST: '' },
  ];
  for (const rejection of rejections) assert.throws(() => readConfig({ ...valid, ...rejection }));
  assert.equal(percentile([3, 9, 6, 1], 0.95), 9);
  assert.equal(chooseClock([{ uncertainty: 5 }, { uncertainty: 2 }]).uncertainty, 2);
  assert.equal(elapsed(100, 120, 21), null);
  assert.equal(elapsed(100, 120, 1), 20);
  assert.equal(motionDraw([{ pose: [0.05, 0] }, { pose: [0.22, 0], at: 20 }], [0, 0]).at, 20);
  const fixtures = Array.from({ length: 4 }, (_, i) => ({
    id: 'guest:00000000-0000-4000-8000-00000000000' + i,
    alias: 'qa_sfu_g' + i,
    storageFile: 'guest-' + i + '.json',
  }));
  const state = (index = 0) => ({
    cookies: [
      {
        name: cookieName,
        domain: hostname,
        path: '/',
        expires: Date.now() / 1000 + 600,
        httpOnly: true,
        secure: true,
        sameSite: 'Strict',
        value: String(index).repeat(64),
      },
    ],
    origins: [{ origin, localStorage: [{ name: 'ignore', value: 'fixture dummy' }] }],
  });
  const guestUser = { id: fixtures[0].id, displayName: fixtures[0].alias, accountType: 'guest', roles: ['guest'] };
  assert.equal(isExpectedGuest(guestUser, fixtures[0]), true);
  assert.equal(isExpectedGuest({ ...guestUser, displayName: 'some other Guest' }, fixtures[0]), false);
  assert.equal(isExpectedGuest({ ...guestUser, accountType: 'employee', roles: ['employee'] }, fixtures[0]), false);
  assert.equal(isExpectedGuest({ ...guestUser, roles: ['guest', 'admin'] }, fixtures[0]), false);
  assert.equal(isExpectedGuest({ ...guestUser, id: fixtures[1].id }, fixtures[0]), false);
  assert.deepEqual(cookieOnly(state()).origins, []);
  assert.throws(() => cookieOnly({ ...state(), origins: [{ origin: 'https://foreign.invalid' }] }));
  assert.throws(() => cookieOnly({ ...state(), cookies: [...state().cookies, ...state().cookies] }));
  assert.throws(() => cookieOnly({ ...state(), cookies: [{ ...state().cookies[0], domain: '.' + hostname }] }));
  assert.throws(() => cookieOnly({ ...state(), cookies: [{ ...state().cookies[0], httpOnly: false }] }));
  assert.throws(() =>
    cookieOnly({ ...state(), cookies: [{ ...state().cookies[0], expires: Date.now() / 1000 + 60 }] }),
  );
  assert.throws(() => fixtureManifest(fixtures.slice(0, 3)));
  assert.throws(() => fixtureManifest([...fixtures.slice(0, 3), fixtures[0]]));
  assert.throws(() => fixtureManifest([{ ...fixtures[0], id: 'employee:owner' }, ...fixtures.slice(1)]));
  assert.throws(() => fixtureManifest([{ ...fixtures[0], alias: 'nonfixture' }, ...fixtures.slice(1)]));
  assert.throws(() => fixtureManifest([{ ...fixtures[0], storageFile: '../secrets.json' }, ...fixtures.slice(1)]));
  const dir = await mkdtemp(join(tmpdir(), 'sfu-ab-offline-'));
  try {
    const manifest = join(dir, 'cohort.json');
    await writeFile(manifest, JSON.stringify(fixtures), { mode: 0o600 });
    for (const [i, row] of fixtures.entries())
      await writeFile(join(dir, row.storageFile), JSON.stringify(state(i)), { mode: 0o600 });
    assert.equal((await loadGuestFixtures(manifest)).length, 4);
    const linked = join(dir, 'link.json');
    await symlink(manifest, linked);
    await assert.rejects(loadGuestFixtures(linked));
    await chmod(join(dir, fixtures[0].storageFile), 0o644);
    await assert.rejects(loadGuestFixtures(manifest));
    await chmod(join(dir, fixtures[0].storageFile), 0o600);
    await writeFile(join(dir, fixtures[0].storageFile), JSON.stringify(state(1)));
    await assert.rejects(loadGuestFixtures(manifest));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  console.log('Offline SFU A/B retained Guest guards and synthetic timing calculations PASS.');
}

if (process.argv.includes('--self-test')) await selfTest();
else {
  try {
    const cfg = readConfig(process.env);
    await run(cfg, await loadGuestFixtures(cfg.manifest));
  } catch (error) {
    console.error(error?.safeReport ? error.message : 'SFU A/B harness could not start.');
    process.exitCode = 2;
  }
}
