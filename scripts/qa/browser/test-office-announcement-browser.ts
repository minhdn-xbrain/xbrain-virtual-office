import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;
const admin = {
  username: 'browser-announcement-admin',
  displayName: 'Announcement QA Admin',
  password: 'browser-announcement-password-2026',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
};

type SnapshotRoute = {
  fetch(): Promise<{ json(): Promise<{ world: { announcementMessage: string } }>; status(): number }>;
  fulfill(options: { response: Awaited<ReturnType<SnapshotRoute['fetch']>> }): Promise<void>;
  continue(): Promise<void>;
};

type ObservedSocket = {
  url(): string;
  on(event: 'close', listener: () => void): void;
  on(event: 'framereceived', listener: (frame: { payload: string | Buffer }) => void): void;
};

test('A01 announcement delivery, initial-room catch-up, and native board focus', { timeout: 180_000 }, async (t) => {
  assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const oldNotice = 'Synthetic QA notice: before publication';
  const newNotice = 'Synthetic QA notice: after publication';
  const joinGapNotice = 'Synthetic QA notice: published before guest joined';
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  const seed = await fetch(origin + '/api/auth/bootstrap-admin', {
    method: 'POST',
    headers: {
      ...headers,
      Authorization: `Bearer ${process.env.FIRST_ADMIN_SECRET ?? 'xbrain-local-browser-test-secret'}`,
    },
    body: JSON.stringify(admin),
  });
  assert.equal(seed.status, 201, 'use fresh disposable local D1 for this test');
  const login = await fetch(origin + '/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify({ username: admin.username, password: admin.password }),
  });
  assert.equal(login.status, 200, 'administrator must have a real authenticated session');
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie, 'login must return the administrator session cookie');

  async function publish(announcementMessage: string, guestAccessEnabled?: boolean) {
    const response = await fetch(origin + '/api/office/world', {
      method: 'PATCH',
      headers: { ...headers, Cookie: cookie! },
      body: JSON.stringify({ announcementMessage, guestAccessEnabled }),
    });
    assert.equal(response.status, 200, 'the authenticated administrator PATCH must succeed');
    assert.equal((await response.json()).world.announcementMessage, announcementMessage);
  }

  await publish(oldNotice, true);
  const modulePath = process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright';
  const { chromium } = await import(modulePath);
  const browser = await chromium.launch({
    executablePath: process.env.XBRAIN_CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());
  async function guestPage(options?: { narrow: boolean; touch: boolean }) {
    const page = await browser.newPage({
      viewport: options?.narrow ? { width: 320, height: 568 } : { width: 1024, height: 700 },
      hasTouch: options?.touch ?? false,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(25_000);
    await page.addInitScript(() => {
      // The bootstrap office-day poll also refreshes once on entry. Defer its 5 s interval
      // so it cannot hide a missed live event or a missed initial-room catch-up.
      window.setInterval = new Proxy(window.setInterval, {
        apply(target, receiver, args) {
          if (args[1] === 5_000) args[1] = 120_000;
          return Reflect.apply(target, receiver, args);
        },
      });
    });
    let openedSockets = 0;
    let closedSockets = 0;
    const notices: number[] = [];
    page.on('websocket', (socket: ObservedSocket) => {
      if (new URL(socket.url()).pathname !== '/api/rooms/office/ws') return;
      openedSockets += 1;
      socket.on('close', () => (closedSockets += 1));
      socket.on('framereceived', ({ payload }) => {
        if (typeof payload !== 'string') return;
        const event: { type: string; revision?: number } = JSON.parse(payload);
        if (event.type === 'OFFICE_ANNOUNCEMENT_UPDATED' && Number.isInteger(event.revision)) {
          notices.push(event.revision!);
        }
      });
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    let navigations = 0;
    page.on('framenavigated', () => (navigations += 1));
    return {
      page,
      notices,
      openedSockets: () => openedSockets,
      assertStable: () =>
        assert.deepEqual(
          [openedSockets, closedSockets, navigations],
          [1, 0, 0],
          'the guest must stay on the original page and room connection',
        ),
    };
  }

  type BoardInput = 'pointer' | 'world-key' | 'context-key' | 'touch';
  async function openBoard(page: Awaited<ReturnType<typeof guestPage>>['page'], mode: BoardInput = 'pointer') {
    await page.locator('#guest-display-name').fill('Announcement QA Guest');
    await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
    await page
      .getByTestId('human-presence-count')
      .filter({ hasText: /^1 người trực tuyến$/ })
      .waitFor();

    // The guest spawns in A01. Use the board's real in-world action. NPC traffic
    // can obstruct an approach, so return to the A01 anchor and try another angle.
    await page.waitForFunction(() => document.body.dataset.cameraYaw !== undefined);
    const action = page.getByTestId('contextual-interact-hint').filter({ hasText: 'Xem thông báo' });
    const approaches = [['w', 'd'], ['d'], ['w', 'd']];
    for (const [index, keys] of approaches.entries()) {
      if (index) {
        await page.getByTestId('zone-nav-trigger').click();
        await page.getByTestId('zone-nav-item-A01').click();
        await page.getByTestId('zone-nav-menu').waitFor({ state: 'hidden' });
      }
      for (const key of keys) await page.keyboard.down(key);
      try {
        await action.waitFor({ state: 'visible', timeout: 6_000 });
      } catch (error) {
        if (index === approaches.length - 1) throw error;
        continue;
      } finally {
        for (const key of keys) await page.keyboard.up(key);
      }
      const contextualOpener = await action.elementHandle();
      assert.ok(contextualOpener, 'the actual board prompt must be mounted before activation');
      if (mode === 'world-key') await page.keyboard.press('e');
      else if (mode === 'context-key') {
        for (let attempt = 0; attempt < 70; attempt++) {
          if (await contextualOpener.evaluate((el: HTMLElement) => el.ownerDocument.activeElement === el)) break;
          await page.keyboard.press('Tab');
        }
        assert.equal(await contextualOpener.evaluate((el: HTMLElement) => el.ownerDocument.activeElement === el), true);
        await page.keyboard.press('Enter');
      } else if (mode === 'touch') await action.tap();
      else await action.click();
      return { board: page.getByTestId('shared-office-announcement'), contextualOpener };
    }
    throw Error('Board approach did not yield a mounted contextual prompt');
  }

  async function noticeAppears(board: Awaited<ReturnType<typeof openBoard>>['board'], notice: string) {
    return board
      .getByText(notice, { exact: true })
      .waitFor({ state: 'visible', timeout: 8_000 })
      .then(
        () => true,
        () => false,
      );
  }

  await t.test('the already open board updates in the same connected guest session', async (sub) => {
    const guest = await guestPage();
    sub.after(() => guest.page.close());
    const { board } = await openBoard(guest.page);
    await board.getByText(oldNotice, { exact: true }).waitFor({ state: 'visible' });
    const originalBoard = await board.elementHandle();
    guest.assertStable();

    const previousNotices = guest.notices.length;
    await publish(newNotice);

    const updated = await noticeAppears(board, newNotice);
    guest.assertStable();
    assert.equal(
      await originalBoard.evaluate((element: HTMLElement) => element.isConnected),
      true,
      'the same board must remain open',
    );
    assert.equal(
      updated,
      true,
      `Open A01 board did not show the published notice; rendered: ${await board.innerText()}`,
    );
    assert.equal(guest.notices.length, previousNotices + 1, 'the live room must deliver the publication invalidation');
    assert.equal(await board.getByText(oldNotice, { exact: true }).count(), 0);
  });

  await t.test('first room join catches a publication after the initial snapshot', async (sub) => {
    await publish(oldNotice);
    const guest = await guestPage();
    sub.after(() => guest.page.close());

    let fixtureError: unknown;
    let deliveredStaleSnapshot = false;
    await guest.page.route('**/api/office/snapshot', async (route: SnapshotRoute) => {
      if (deliveredStaleSnapshot) return route.continue();
      const staleSnapshot = await route.fetch();
      try {
        assert.equal(staleSnapshot.status(), 200);
        assert.equal((await staleSnapshot.json()).world.announcementMessage, oldNotice);
        assert.equal(guest.openedSockets(), 0, 'the browser must not yet be in the room');
        await publish(joinGapNotice);
        assert.equal(guest.openedSockets(), 0, 'publication must finish before first room membership');
        deliveredStaleSnapshot = true;
      } catch (error) {
        fixtureError = error;
      }
      await route.fulfill({ response: staleSnapshot });
    });

    const { board } = await openBoard(guest.page);
    assert.ifError(fixtureError);
    assert.equal(deliveredStaleSnapshot, true, 'the browser must enter using the real pre-publication snapshot');

    const caughtUp = await noticeAppears(board, joinGapNotice);
    guest.assertStable();
    assert.equal(caughtUp, true, `First room join missed the published notice; rendered: ${await board.innerText()}`);
    assert.equal(await board.getByText(oldNotice, { exact: true }).count(), 0);
  });

  for (const mode of ['world-key', 'context-key', 'pointer', 'touch'] as const) {
    await t.test(`A01 announcement focus at 320px via ${mode}`, async (sub) => {
      const guest = await guestPage({ narrow: true, touch: mode === 'touch' });
      const { page } = guest;
      sub.after(() => page.close());
      const { board, contextualOpener } = await openBoard(page, mode);
      await board.waitFor({ state: 'visible' });
      const dialog = page.getByRole('dialog', { name: 'Bảng thông báo công ty' });
      const close = dialog.getByRole('button', { name: 'Đóng bảng thông báo' });
      const content = dialog.getByRole('region', { name: 'Nội dung bảng thông báo' });
      const footer = dialog.getByRole('button', { name: 'Đóng', exact: true });
      const focused = (locator: typeof close) =>
        locator.evaluate((el: HTMLElement) => el.ownerDocument.activeElement === el);
      assert.equal(await focused(close), true, 'the labeled announcement close starts focused');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await focused(footer), true, 'Shift+Tab wraps to the footer close');
      await page.keyboard.press('Tab');
      assert.equal(await focused(close), true, 'Tab wraps to the header close');
      await page.keyboard.press('Tab');
      assert.equal(await focused(content), true, 'keyboard reaches the native announcement scroll region');
      await page.keyboard.press('Tab');
      assert.equal(await focused(footer), true);
      if (mode === 'pointer') await close.click();
      else if (mode === 'touch') await footer.tap();
      else await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      const restored = await contextualOpener.evaluate((el: HTMLButtonElement) => {
        const marker = el.hasAttribute('data-announcement-trigger');
        const available =
          el.isConnected &&
          marker &&
          !el.disabled &&
          !el.closest('[hidden], [inert]') &&
          Boolean(el.getClientRects().length);
        const active = el.ownerDocument.activeElement;
        return active === el || (!available && active?.matches('[data-testid="dock-office-menu-btn"]'));
      });
      assert.equal(restored, true, 'intentional close restores the exact board trigger or the named neutral control');
      guest.assertStable();
    });
  }

  await t.test('A01 unavailable original opener uses the actual neutral Office control', async (sub) => {
    const guest = await guestPage({ narrow: true, touch: false });
    const { page } = guest;
    sub.after(() => page.close());
    const { board, contextualOpener } = await openBoard(page, 'world-key');
    await board.waitFor({ state: 'visible' });
    const dialog = page.getByRole('dialog', { name: 'Bảng thông báo công ty' });
    // A controlled unavailable-trigger fixture, not a synthetic focus operation.
    await contextualOpener.evaluate((el: HTMLElement) => {
      el.hidden = true;
    });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    const safeControl = page.getByTestId('dock-office-menu-btn');
    assert.equal(await safeControl.evaluate((el: HTMLElement) => el.ownerDocument.activeElement === el), true);
    guest.assertStable();
  });
});
