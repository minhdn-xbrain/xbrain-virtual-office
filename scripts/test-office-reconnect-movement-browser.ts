import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;
const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test(
  'walking is paused during room reconnect and resumes after the authoritative pose',
  { timeout: 80_000 },
  async (t) => {
    assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
    const { chromium } = await import(process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright');
    const browser = await chromium.launch({
      executablePath: process.env.XBRAIN_CHROME,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    t.after(() => browser.close());
    const context = await browser.newContext({ viewport: { width: 1024, height: 700 } });
    await context.addInitScript(() => {
      const NativeWebSocket = window.WebSocket;
      let officeSocket: WebSocket | undefined;
      window.WebSocket = class extends NativeWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          if (new URL(url, location.href).pathname !== '/api/rooms/office/ws') return;
          officeSocket = this;
          this.addEventListener('close', () => {
            document.documentElement.dataset.officeSocketClosed = 'true';
          });
        }
      };
      window.addEventListener('xbrain-qa-close-own-room', () => officeSocket?.close(4000, 'Local reconnect test'));
    });

    const page = await context.newPage();
    const presence = page.getByTestId('human-presence-count');
    const reconnecting = page.getByRole('status').filter({ hasText: 'Đang kết nối lại' });
    const pose = async (): Promise<number[]> => {
      const value = await page.evaluate(() => document.body.dataset.playerPos);
      assert.match(value ?? '', /^-?\d+\.\d+,-?\d+\.\d+$/);
      return value!.split(',').map(Number);
    };
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('#guest-display-name').fill('QA Reconnect');
    await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách', exact: true }).click();
    await presence.waitFor({ state: 'visible' });
    await page.waitForFunction(() => Boolean(document.body.dataset.playerPos));
    const before = await pose();

    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('xbrain-qa-close-own-room')));
    await page.waitForFunction(() => document.documentElement.dataset.officeSocketClosed === 'true');
    await page.keyboard.down('a');
    try {
      // Real elapsed time is essential: catch visible prediction before any reconnect can succeed.
      await page.waitForTimeout(1700);
      const offline = await pose();
      console.log('Held motion while socket unavailable:', before, '->', offline);
      assert.ok(distance(before, offline) < 0.12, `Unconfirmed local walk: ${before} -> ${offline}`);
      assert.equal(await reconnecting.isVisible(), true);
      await context.setOffline(false);
      await presence.waitFor({ state: 'visible', timeout: 35_000 });
      assert.equal(await reconnecting.isVisible(), false);
      await page.waitForFunction(
        ([x, z]: number[]) => {
          const [a, b] = (document.body.dataset.playerPos ?? '').split(',').map(Number);
          return Math.hypot(x - a, z - b) > 0.17;
        },
        before,
        { timeout: 4500 },
      );
    } finally {
      await page.keyboard.up('a');
      await context.setOffline(false);
    }
  },
);
