import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;

test(
  'an office tab replaced by another tab returns to sign-in without revoking the shared session',
  { timeout: 90_000 },
  async (t) => {
    assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
    const modulePath = process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright';
    const { chromium } = await import(modulePath);
    const browser = await chromium.launch({
      executablePath: process.env.XBRAIN_CHROME,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    t.after(() => browser.close());
    const context = await browser.newContext();
    const first = await context.newPage();
    first.setDefaultTimeout(25_000);
    await first.addInitScript(() => {
      const BrowserSocket = window.WebSocket;
      window.WebSocket = class extends BrowserSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          if (new URL(url).pathname === '/api/rooms/office/ws') {
            this.addEventListener('close', (event) => {
              document.documentElement.dataset.qaOfficeCloseCode = String(event.code);
            });
          }
        }
      };
    });
    await first.goto(origin, { waitUntil: 'domcontentloaded' });
    await first.locator('#guest-display-name').fill('Browser QA Guest');
    await first.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
    const firstHud = first.getByTestId('human-presence-count');
    await firstHud.waitFor({ state: 'visible' });

    const before = await context.request.get(origin + '/api/auth/session');
    assert.equal(before.status(), 200);
    const { user } = await before.json();
    assert.match(user.id, /^guest:/);

    const replacement = await context.newPage();
    replacement.setDefaultTimeout(25_000);
    await replacement.goto(origin, { waitUntil: 'domcontentloaded' });
    const replacementHud = replacement.getByTestId('human-presence-count');
    await replacementHud.waitFor({ state: 'visible' });
    await first.waitForFunction(() => document.documentElement.dataset.qaOfficeCloseCode === '4001');
    await assert.doesNotReject(
      firstHud.waitFor({ state: 'hidden', timeout: 5_000 }),
      'the replaced tab must leave the office after the terminal 4001 close',
    );
    const signIn = first.getByRole('main', { name: /Màn hình chào mừng/i });
    const recovery = signIn
      .getByRole('alert')
      .filter({ hasText: /Phiên kết nối văn phòng đã kết thúc.*đăng nhập lại/i });
    await recovery.waitFor({ state: 'visible' });
    await signIn.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    assert.equal(
      await recovery.isVisible(),
      true,
      'recovery instructions must remain visible while choosing a sign-in method',
    );
    assert.equal(await replacementHud.isVisible(), true);

    const after = await context.request.get(origin + '/api/auth/session');
    assert.equal(after.status(), 200);
    assert.equal((await after.json()).user?.id, user.id, 'the replaced tab must not revoke the shared login');
  },
);
