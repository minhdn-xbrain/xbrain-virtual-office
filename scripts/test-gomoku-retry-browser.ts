import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;
const admin = {
  username: 'browser-gomoku-admin',
  displayName: 'Browser Gomoku Admin',
  password: 'browser-gomoku-password-2026',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
};

type PlayRequest = { id: string; sequence: number; input: { type: 'cell'; row: number; col: number } };
type PlayRoute = {
  request(): { postDataJSON(): PlayRequest };
  fetch(): Promise<{ status(): number; json(): Promise<{ game: { state: { board: number[][] } } }> }>;
  abort(): Promise<void>;
  continue(): Promise<void>;
};

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

test(
  'Gomoku preserves a queued move when a committed earlier move loses its response',
  { timeout: 90_000 },
  async (t) => {
    assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
    const modulePath = process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright';
    const { chromium } = await import(modulePath);
    const seed = await fetch(origin + '/api/auth/bootstrap-admin', {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.FIRST_ADMIN_SECRET ?? 'xbrain-local-browser-test-secret'}`,
      },
      body: JSON.stringify(admin),
    });
    assert.equal(seed.status, 201, 'use fresh disposable local D1 for this test');
    const browser = await chromium.launch({
      executablePath: process.env.XBRAIN_CHROME,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(25_000);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(admin.username);
    await page.locator('#employee-password').fill(admin.password);
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-gamecenter-btn').click();
    await page.getByTestId('gamecenter-tab-gomoku').click();

    const moves: PlayRequest[] = [];
    let firstResponse: { status: number; board: number[][] } | undefined;
    const committed = signal();
    const release = signal();
    await page.route('**/api/minigames/play', async (route: PlayRoute) => {
      moves.push(route.request().postDataJSON());
      if (moves.length !== 1) return route.continue();
      const response = await route.fetch();
      firstResponse = { status: response.status(), board: (await response.json()).game.state.board };
      committed.resolve();
      await release.promise;
      await route.abort();
    });
    const first = page.getByTestId('gomoku-cell-0-0');
    const next = page.getByTestId('gomoku-cell-8-8');
    try {
      await first.click();
      await committed.promise;
      assert.equal(firstResponse?.status, 200);
      assert.equal(
        firstResponse?.board[0][0],
        1,
        'the Worker must really commit the first move before dropping its response',
      );
      assert.equal(firstResponse?.board[8][8], 0, 'the queued target must still be empty after the opponent move');
      await delay(240); // The server requires 220 ms between Gomoku moves.
      await next.click();
      assert.equal(moves.length, 1, 'the second click is queued while the first response is held');
      release.resolve();
      await first.getByText('X', { exact: true }).waitFor({ state: 'visible' });
      assert.deepEqual(moves.slice(0, 2), [
        { id: moves[0].id, sequence: 0, input: { type: 'cell', row: 0, col: 0 } },
        { id: moves[0].id, sequence: 0, input: { type: 'cell', row: 0, col: 0 } },
      ]);
      await assert.doesNotReject(
        next.getByText('X', { exact: true }).waitFor({ state: 'visible', timeout: 5_000 }),
        'the second clicked cell must be played after recovering the first committed move',
      );
      assert.deepEqual(moves.slice(2), [{ id: moves[0].id, sequence: 1, input: { type: 'cell', row: 8, col: 8 } }]);
    } finally {
      release.resolve();
    }
  },
);
