import assert from 'node:assert/strict';
import test from 'node:test';

interface TrafficSocket {
  url(): string;
  on(event: 'framesent' | 'framereceived', listener: (frame: { payload: string | Buffer }) => void): unknown;
}

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4388').origin;

test('rapid pointer and keyboard zone selection reaches the latest requested zone', { timeout: 45_000 }, async (t) => {
  assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const { chromium } = await import(process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright');
  const browser = await chromium.launch({
    executablePath: process.env.XBRAIN_CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const sent: string[] = [];
  const arrived: boolean[] = [];
  const errors: string[] = [];
  page.on('websocket', (socket: TrafficSocket) => {
    if (new URL(socket.url()).pathname !== '/api/rooms/office/ws') return;
    socket.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string') return;
      const event = JSON.parse(payload);
      if (event.type === 'TRAVEL') sent.push(event.target.zoneId);
    });
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string') return;
      const event = JSON.parse(payload);
      if (event.type === 'TRAVEL_RESULT') arrived.push(event.accepted);
      if (event.type === 'ERROR') errors.push(event.code);
    });
  });

  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.locator('#guest-display-name').fill('QA Zone Navigation');
  await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách', exact: true }).click();
  await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });

  const trigger = page.getByTestId('zone-nav-trigger');
  await trigger.click();
  await page.getByTestId('zone-nav-item-A02').click();
  // User immediately reopens with Enter, tabs from trigger to A01, then A02 and A03, and selects via Space.
  await trigger.focus();
  await page.keyboard.press('Enter');
  for (let index = 0; index < 3; index++) await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'zone-nav-item-A03');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'zone-nav-trigger');
  const pending = page.getByTestId('zone-nav-pending');
  assert.match(await pending.innerText(), /Đang chuyển đến A03/);
  assert.doesNotMatch(await page.getByTestId('current-zone-label').innerText(), /^A03/);

  await page.waitForFunction(() =>
    document.querySelector('[data-testid="current-zone-label"]')?.textContent?.startsWith('A03'),
  );
  assert.equal(await pending.innerText(), '');
  assert.deepEqual(sent, ['A02', 'A03']);
  assert.deepEqual(arrived, [true, true]);
  assert.deepEqual(errors, []);
  console.log('Trusted pointer→keyboard; accepted wire destinations, no rejection:', sent);
});
