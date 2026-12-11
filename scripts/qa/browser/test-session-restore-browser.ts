import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS, roomWebSocketPath } from '../../../shared/http/officeEndpoints';
import { serverMessage } from '../../../shared/multiplayer/protocol/messages';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { createOfficeAccountFixtures } from './officeAccountFixtures';

const origin = readBrowserOrigin();

type Browser = Awaited<ReturnType<Awaited<ReturnType<typeof loadBrowserLauncher>>>>;
type Page = Awaited<ReturnType<Browser['newPage']>>;

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('manual office login waits for the existing browser session check', { timeout: 90_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launchChromium = await loadBrowserLauncher();
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(25_000);
  const requested = deferred();
  const release = deferred();
  await page.route('**/api/auth/session', async (route: { continue(): Promise<void> }) => {
    requested.resolve();
    await release.promise;
    await route.continue();
  });
  try {
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await requested.promise;
    const guestName = page.locator('#guest-display-name');
    const submit = page.locator('button[type="submit"]');
    assert.equal(
      (await submit.count()) > 0 && (await submit.first().isEnabled()),
      false,
      'manual login submit must not be interactive before the session response',
    );
    release.resolve();
    await guestName.fill('Browser QA Guest');
    await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
    await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
  } finally {
    release.resolve();
  }
});

test('a guest reload recovers from interrupted HTTP 200 session bodies', { timeout: 120_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launchChromium = await loadBrowserLauncher();
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(25_000);
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.locator('#guest-display-name').fill('Interrupted QA Guest');
  await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
  const presence = page.getByTestId('human-presence-count');
  await presence.waitFor();

  let sessionReads = 0;
  let signIns = 0;
  page.on('request', (request: { url(): string }) => {
    const path = new URL(request.url()).pathname;
    if (path === CLOUDFLARE_REST_ENDPOINTS.session) sessionReads += 1;
    if (path === CLOUDFLARE_REST_ENDPOINTS.guest) signIns += 1;
  });
  await page.addInitScript((sessionPath: string) => {
    const fetchResponse = window.fetch.bind(window);
    let remaining = Number(sessionStorage.getItem('qa-session-interruptions') ?? 1);
    window.fetch = async (input, init) => {
      const response = await fetchResponse(input, init);
      if (remaining <= 0 || input !== sessionPath || response.status !== 200) return response;
      remaining -= 1;
      await response.body?.cancel();
      return new Response(
        new ReadableStream({
          pull(controller) {
            controller.error(new TypeError('Synthetic interrupted session body'));
          },
        }),
        { status: response.status, headers: { 'Content-Type': 'application/json' } },
      );
    };
  }, CLOUDFLARE_REST_ENDPOINTS.session);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await presence.waitFor();
  assert.equal(await page.getByTestId('hud-player-nickname').textContent(), 'Interrupted QA Guest');
  assert.equal(sessionReads, 2);
  assert.equal(signIns, 0, 'recovery must keep the existing session');

  await page.evaluate(() => sessionStorage.setItem('qa-session-interruptions', '2'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const retry = page.getByRole('button', { name: 'Thử khôi phục phiên', exact: true });
  await retry.waitFor();
  assert.equal(sessionReads, 4, 'the interrupted restore must stop after its automatic retry');
  await retry.press('Enter');
  await presence.waitFor();
  assert.equal(await page.getByTestId('hud-player-nickname').textContent(), 'Interrupted QA Guest');
  assert.equal(sessionReads, 5, 'the manual retry should read the original session once');
  assert.equal(signIns, 0, 'the manual retry must not sign in a replacement guest');
});

async function assertOfficeSnapshotRecovery(page: Page, displayName: string, roles: readonly string[]) {
  const readUser = async () => {
    const response = await page.request.get(origin + CLOUDFLARE_REST_ENDPOINTS.session);
    assert.equal(response.status(), 200);
    const { user } = await response.json();
    return user;
  };
  const presence = page.getByTestId('human-presence-count');
  await presence.waitFor();
  await page.getByTestId('office-canvas-container').locator('canvas').waitFor();
  const before = await readUser();
  assert.equal(before.displayName, displayName);
  assert.deepEqual([...before.roles].sort(), roles);

  const startupUrl = origin + '/?autostart=1';
  let interrupted = false;
  let signIns = 0;
  page.on('request', (request: { url(): string }) => {
    const path = new URL(request.url()).pathname;
    if (path === CLOUDFLARE_REST_ENDPOINTS.login || path === CLOUDFLARE_REST_ENDPOINTS.guest) signIns += 1;
  });
  await page.route(
    origin + CLOUDFLARE_REST_ENDPOINTS.snapshot,
    async (route: {
      request(): { headers(): Record<string, string> };
      abort(): Promise<void>;
      continue(): Promise<void>;
    }) => {
      if (interrupted || route.request().headers().referer !== startupUrl) return route.continue();
      interrupted = true;
      await route.abort();
    },
  );
  await page.evaluate((url: string) => history.replaceState(null, '', url), startupUrl);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const restoreError = page.getByText('Không thể khôi phục phiên văn phòng. Bạn có thể thử lại phiên hiện tại.', {
    exact: true,
  });
  await restoreError.or(presence).first().waitFor();
  assert.equal(interrupted, true, 'the restored session must reach its office snapshot');
  assert.equal(signIns, 0, 'an office load failure must not sign in a replacement account');
  assert.equal(await restoreError.isVisible(), true);
  assert.deepEqual(await readUser(), before, 'the failed load must leave the saved account session intact');

  const retry = page.getByRole('button', { name: 'Thử khôi phục phiên', exact: true });
  await retry.click();
  await presence.waitFor();
  assert.equal(await page.getByTestId('hud-player-nickname').textContent(), displayName);
  assert.deepEqual(await readUser(), before);
  assert.equal(signIns, 0, 'the reload and retry must keep the existing account');
}

test('a failed office load can retry without replacing the existing guest session', { timeout: 90_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launchChromium = await loadBrowserLauncher();
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1024, height: 700 } });
  page.setDefaultTimeout(25_000);
  const displayName = 'Existing Session Guest';
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.locator('#guest-display-name').fill(displayName);
  await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
  await assertOfficeSnapshotRecovery(page, displayName, ['guest']);
});

test(
  'employee and administrator keep their identity and role after retrying a failed snapshot',
  { timeout: 120_000 },
  async (t) => {
    const launchChromium = await loadBrowserLauncher();
    const accounts = await createOfficeAccountFixtures(origin);
    const browser = await launchChromium();
    t.after(() => browser.close());

    for (const role of ['employee', 'admin'] as const) {
      await t.test(role, async (sub) => {
        const account = accounts[role];
        const page = await browser.newPage({ viewport: { width: 1024, height: 700 } });
        sub.after(() => page.close());
        page.setDefaultTimeout(25_000);
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
        await page.locator('#employee-username').fill(account.username);
        await page.locator('#employee-password').fill(account.password);
        await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
        await assertOfficeSnapshotRecovery(
          page,
          account.displayName,
          role === 'admin' ? ['admin', 'employee'] : ['employee'],
        );
      });
    }
  },
);

test('a reloading guest restores the room before initializing the 3D scene', { timeout: 120_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launchChromium = await loadBrowserLauncher();
  const browser = await launchChromium();
  t.after(() => browser.close());
  const observer = await browser.newPage();
  const guest = await browser.newPage();
  let identity: { playerId: string; epoch: string } | undefined;
  guest.on(
    'websocket',
    (socket: {
      url(): string;
      on(event: 'framereceived', listener: (frame: { payload: string | Buffer }) => void): void;
    }) => {
      if (new URL(socket.url()).pathname !== roomWebSocketPath()) return;
      socket.on('framereceived', ({ payload }) => {
        if (typeof payload !== 'string') return;
        const message = serverMessage.parse(JSON.parse(payload));
        if (message.type === 'ROOM_SNAPSHOT') identity = message;
      });
    },
  );

  for (const [page, name] of [
    [observer, 'Reload Observer'],
    [guest, 'Reload Guest'],
  ] as const) {
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('#guest-display-name').fill(name);
    await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
    await page.getByTestId('human-presence-count').waitFor();
  }
  const twoHumans = (page: typeof guest) =>
    page.getByTestId('human-presence-count').filter({ hasText: /^2 người trực tuyến$/ });
  await twoHumans(observer).waitFor();
  await twoHumans(guest).waitFor();
  const before = identity;
  assert.ok(before);

  const requested = deferred();
  const release = deferred();
  await guest.route(origin + CLOUDFLARE_REST_ENDPOINTS.snapshot, async (route: { continue(): Promise<void> }) => {
    requested.resolve();
    await release.promise;
    await route.continue();
  });
  try {
    await guest.reload({ waitUntil: 'domcontentloaded' });
    await requested.promise;
    await guest.locator('#guest-display-name').waitFor();
    assert.equal(
      await guest.getByTestId('office-canvas-container').count(),
      0,
      'session restore must finish before the scene mounts',
    );
    release.resolve();

    await twoHumans(guest).waitFor();
    await twoHumans(observer).waitFor();
    assert.equal(identity?.playerId, before.playerId, 'reload restores the existing guest');
    assert.notEqual(identity?.epoch, before.epoch, 'reload completes a fresh room handshake');
    await guest.getByTestId('office-canvas-container').locator('canvas').waitFor();
  } finally {
    release.resolve();
  }
});
