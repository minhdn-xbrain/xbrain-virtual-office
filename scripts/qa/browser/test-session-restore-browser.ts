import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS, roomWebSocketPath } from '../../../shared/http/officeEndpoints';
import { serverMessage } from '../../../shared/multiplayer/protocol/messages';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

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
