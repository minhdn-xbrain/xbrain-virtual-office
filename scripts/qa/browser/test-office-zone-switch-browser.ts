import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

interface OfficeSocketRoute {
  connectToServer(): OfficeSocketRoute;
  onMessage(listener: (message: string | Buffer) => void): void;
  send(message: string | Buffer): void;
}

const origin = readBrowserOrigin(4388);

test('rapid pointer and keyboard zone selection reaches the latest requested zone', { timeout: 45_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launchChromium = await loadBrowserLauncher();
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const sent: string[] = [];
  const arrived: boolean[] = [];
  const errors: string[] = [];
  let releaseFirstTravel!: () => void;
  const firstTravel = new Promise<void>((resolve) => {
    releaseFirstTravel = resolve;
  });
  await page.routeWebSocket(
    (url: URL) => url.pathname === '/api/rooms/office/ws',
    (client: OfficeSocketRoute) => {
      const server = client.connectToServer();
      client.onMessage((message) => {
        if (typeof message === 'string') {
          const event = JSON.parse(message);
          if (event.type === 'TRAVEL') sent.push(event.target.zoneId);
        }
        server.send(message);
      });
      server.onMessage((message) => {
        if (typeof message === 'string') {
          const event = JSON.parse(message);
          if (event.type === 'ERROR') errors.push(event.code);
          if (event.type === 'TRAVEL_RESULT') {
            arrived.push(event.accepted);
            if (arrived.length === 1) {
              // Keep the first travel in flight while the next destination is selected.
              void firstTravel.then(() => client.send(message));
              return;
            }
          }
        }
        client.send(message);
      });
    },
  );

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
  releaseFirstTravel();

  await page.waitForFunction(() =>
    document.querySelector('[data-testid="current-zone-label"]')?.textContent?.startsWith('A03'),
  );
  assert.equal(await pending.innerText(), '');
  assert.deepEqual(sent, ['A02', 'A03']);
  assert.deepEqual(arrived, [true, true]);
  assert.deepEqual(errors, []);
  console.log('Trusted pointer→keyboard; accepted wire destinations, no rejection:', sent);
});
