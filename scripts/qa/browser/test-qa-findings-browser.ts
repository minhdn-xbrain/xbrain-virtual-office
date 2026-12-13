import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { SNAKE_GRID_SIZE } from '../../../src/modules/activities/minigames/domain/snakeEngine';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();
const screenshotDirectory = process.env.XBRAIN_BROWSER_SCREENSHOTS;
const username = process.env.XBRAIN_BROWSER_USERNAME ?? 'minh';
const password = process.env.XBRAIN_BROWSER_PASSWORD ?? 'minh123';
const laptop = { viewport: { width: 1440, height: 900 } };
const tablet = { viewport: { width: 1024, height: 768 }, isMobile: true, hasTouch: true };
const welcomeButton = 'Vào văn phòng với tư cách Khách';
const unsupported = 'tạm thời chưa hỗ trợ';
const destinations = [
  ['collections', 'Sổ sưu tầm & Trưng bày'],
  ['crafting', 'Xưởng Chế tạo'],
  ['gifts', 'Hộp quà đồng nghiệp'],
  ['market', 'Chợ giao dịch'],
  ['history', 'Lịch sử đơn hàng & Office Coins'],
] as const;

type Browser = Awaited<ReturnType<Awaited<ReturnType<typeof loadBrowserLauncher>>>>;
type Page = Awaited<ReturnType<Browser['newPage']>>;
type BrowserOptions = NonNullable<Parameters<Browser['newContext']>[0]>;

async function openPage(browser: Browser, options: BrowserOptions) {
  const context = await browser.newContext({ ...options, locale: 'vi-VN', timezoneId: 'Asia/Bangkok' });
  await context.addInitScript(() => {
    localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  return page;
}

async function shot(page: Page, name: string) {
  if (!screenshotDirectory) return;
  await mkdir(screenshotDirectory, { recursive: true });
  await page.screenshot({
    path: join(screenshotDirectory, name + '.jpg'),
    fullPage: true,
    type: 'jpeg',
    quality: 88,
    timeout: 30_000,
  });
}

async function enterOffice(page: Page, role: 'guest' | 'employee') {
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  if (role === 'guest') {
    await page.locator('#guest-display-name').fill('QA Browser Guest');
    await page.getByRole('button', { name: welcomeButton, exact: true }).click();
  } else {
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(username);
    await page.locator('#employee-password').fill(password);
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
  }
  await page.getByTestId('bottom-dock').waitFor();
}

async function openWorkspaceTool(page: Page, tool: string, touch = false) {
  const dock = page.getByTestId('dock-office-menu-btn');
  const action = page.getByTestId(`hud-open-${tool}-btn`);
  if (touch) {
    await dock.tap();
    await action.tap();
  } else {
    await dock.click();
    await action.click();
  }
}

function def(name: string, run: (browser: Browser) => Promise<void>) {
  test(name, { timeout: 170_000 }, async (t) => {
    assertLocalBrowserOrigin(origin);
    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());
    await run(browser);
  });
}

def('Controls Help explains arrow keys and all four move a guest in the shown direction', async (browser) => {
  const page = await openPage(browser, laptop);
  await enterOffice(page, 'guest');
  await page.waitForFunction(() => Boolean(document.body.dataset.cameraYaw && document.body.dataset.playerPos));
  await page.getByTestId('controls-help-trigger').click();
  const help = page.getByTestId('controls-help-modal');
  await help.getByText(/bố cục bàn phím khác QWERTY, dùng các phím mũi tên/).waitFor();
  await help.getByTestId('controls-help-close-btn').click();
  await help.waitFor({ state: 'hidden' });

  const yaw = Number(await page.evaluate(() => document.body.dataset.cameraYaw));
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const directions = [
    ['ArrowUp', -sin, -cos],
    ['ArrowDown', sin, cos],
    ['ArrowLeft', -cos, sin],
    ['ArrowRight', cos, -sin],
  ] as const;
  for (const [key, x, z] of directions) {
    const from = await page.evaluate(() => (document.body.dataset.playerPos ?? '').split(',').map(Number));
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(
        ({ from, x, z }: { from: number[]; x: number; z: number }) => {
          const [playerX, playerZ] = (document.body.dataset.playerPos ?? '').split(',').map(Number);
          return (playerX - from[0]) * x + (playerZ - from[1]) * z > 0.18;
        },
        { from, x, z },
        { timeout: 8_000 },
      );
    } finally {
      await page.keyboard.up(key);
    }
  }
});

def('QA-01 phone entry stays blocked for direct entry, autostart and a remembered session', async (browser) => {
  let cookies: Array<{ name: string; value: string; domain: string; path: string }> = [];
  let storage: Record<string, string> = {};
  const employee = await openPage(browser, laptop);
  try {
    if (screenshotDirectory) {
      await employee.goto(origin, { waitUntil: 'domcontentloaded' });
      await employee.getByRole('button', { name: welcomeButton, exact: true }).waitFor();
      await shot(employee, 'welcome-guest--supported-entry--laptop-1440x900');
    }
    await enterOffice(employee, 'employee');
    cookies = await employee.context().cookies();
    storage = await employee.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
    assert.ok(
      cookies.some((cookie) => cookie.name === 'xbrain_session') || storage['xbrain_office.employee-session'],
      'the supported-device fixture must have a remembered employee session',
    );
  } finally {
    await employee.context().close();
  }

  for (const [width, height, query, remembered, screenshot] of [
    [320, 640, '', false, 'unsupported-device--notice--phone-320x640'],
    [390, 844, '?autostart=1', true, 'unsupported-device--notice--phone-390x844'],
    [844, 390, '?autostart=1', false, 'unsupported-device--notice--phone-844x390'],
  ] as const) {
    const phone = await openPage(browser, { viewport: { width, height }, isMobile: true, hasTouch: true });
    try {
      if (remembered) {
        await phone.context().addCookies(cookies);
        await phone.addInitScript((values: Record<string, string>) => {
          for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
        }, storage);
      }
      const apiCalls: string[] = [];
      phone.on('request', (request: { url: () => string }) => {
        if (new URL(request.url()).pathname.startsWith('/api/')) apiCalls.push(request.url());
      });
      await phone.goto(origin + '/' + query, { waitUntil: 'networkidle' });
      assert.equal(await phone.getByRole('heading', { name: unsupported, exact: true }).isVisible(), true);
      assert.equal(await phone.locator('form, canvas, [data-testid="bottom-dock"]').count(), 0);
      assert.deepEqual(apiCalls, []);
      await shot(phone, screenshot);
    } finally {
      await phone.context().close();
    }
  }

  for (const options of [tablet, { ...tablet, viewport: { width: 768, height: 1024 } }]) {
    const page = await openPage(browser, options);
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: welcomeButton, exact: true }).waitFor();
      await shot(page, `welcome-guest--supported-entry--tablet-${options.viewport.width}x${options.viewport.height}`);
      await page.goto(origin + '/?autostart=1', { waitUntil: 'domcontentloaded' });
      await page.getByTestId('bottom-dock').waitFor();
    } finally {
      await page.context().close();
    }
  }
});

for (const [options, touch, viewport] of [
  [laptop, false, 'laptop-1440x900'],
  [tablet, true, 'tablet-1024x768'],
] as const) {
  def(`QA-05 shop and inventory menus stay interactive in the native dialog on ${viewport}`, async (browser) => {
    const page = await openPage(browser, options);
    try {
      await enterOffice(page, 'employee');
      await openWorkspaceTool(page, 'shop', touch);
      const dialog = page.getByTestId('shop-inventory-modal');
      const trigger = dialog.getByTestId('shop-secondary-tools-trigger');
      const menu = dialog.getByTestId('shop-secondary-tools-menu');
      const checkMenu = async () => {
        assert.equal(await menu.count(), 1, 'the menu must be a descendant of the dialog');
        assert.equal(
          await menu
            .getByRole('menuitem')
            .first()
            .evaluate((item: HTMLElement) => {
              const bounds = item.getBoundingClientRect();
              return item.contains(
                document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
              );
            }),
          true,
          'a pointer should hit the open menu',
        );
      };
      if (touch) await trigger.tap();
      else await trigger.press('Enter');
      await checkMenu();
      await shot(page, `shop-tools--interactive-menu--${viewport}`);

      if (touch) await trigger.tap();
      else {
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('data-testid') === 'shop-tool-collections',
        );
        await page.keyboard.press('End');
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute('data-testid')),
          'shop-tool-history',
        );
        await page.keyboard.press('Escape');
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute('data-testid')),
          'shop-secondary-tools-trigger',
        );
      }
      await menu.waitFor({ state: 'hidden' });
      assert.equal(await dialog.isVisible(), true);

      for (const [destination, heading] of destinations) {
        const item = dialog.getByTestId(`shop-tool-${destination}`);
        if (destination === 'gifts' || destination === 'market') {
          if (touch) await item.tap();
          else await item.press('Enter');
          await dialog.getByRole('heading', { name: heading, exact: true }).waitFor();
          continue;
        }
        if (touch) await trigger.tap();
        else await trigger.click();
        if (touch) await item.tap();
        else if (destination === 'collections') {
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('data-testid') === 'shop-tool-collections',
          );
          await page.keyboard.press('Enter');
        } else await item.click();
        await dialog.getByRole('heading', { name: heading, exact: true }).waitFor();
      }

      const inventory = dialog.getByTestId('shop-tab-inventory');
      if (touch) await inventory.tap();
      else await inventory.click();
      const cactus = dialog.getByTestId('inventory-item-decor-cactus-mini');
      if (touch) await cactus.tap();
      else await cactus.click();
      const overflow = dialog.getByTestId('detail-overflow-btn');
      if (touch) await overflow.tap();
      else await overflow.click();
      const market = dialog.getByTestId('item-overflow-market');
      await market.waitFor();
      await shot(page, `inventory--interactive-item-menu--${viewport}`);
      assert.equal(await market.isEnabled(), true);
      if (touch) await market.tap();
      else await market.click();
      await dialog.getByRole('heading', { name: 'Chợ giao dịch', exact: true }).waitFor();
    } finally {
      await page.context().close();
    }
  });
}

async function tetrisLeftEdge(page: Page) {
  return page
    .getByTestId('tetris-board')
    .evaluate((element: HTMLElement) =>
      Math.min(
        ...Array.from(element.children).flatMap((cell, index) =>
          (cell as HTMLElement).style.backgroundColor === 'rgb(15, 23, 42)' ? [] : [index % 10],
        ),
      ),
    );
}

async function assertTetrisColumn(page: Page, column: number) {
  for (let attempt = 0; attempt < 25; attempt++) {
    if ((await tetrisLeftEdge(page)) === column) return;
    await page.waitForTimeout(60);
  }
  assert.equal(await tetrisLeftEdge(page), column);
}

def('Snake fits a narrow touch window and advances with touch and keyboard', async (browser) => {
  const page = await openPage(browser, {
    viewport: { width: 320, height: 568 },
    screen: { width: 768, height: 1024 },
    hasTouch: true,
  });
  await enterOffice(page, 'guest');
  await openWorkspaceTool(page, 'gamecenter', true);
  await page.getByTestId('gamecenter-tab-snake').tap();
  const panel = page.getByTestId('snake-game-panel');
  const grid = panel.locator('.grid');
  await grid.waitFor();
  assert.equal(
    await grid.evaluate((element: HTMLElement) => {
      const board = element.getBoundingClientRect();
      const panelBounds = element.parentElement!.getBoundingClientRect();
      return board.left >= panelBounds.left - 1 && board.right <= panelBounds.right + 1;
    }),
    true,
    'the full Snake board must fit within the panel at 320px',
  );

  const up = panel.getByRole('button', { name: 'Đi lên (Phím W hoặc Mũi tên lên)' });
  const headIndex = () =>
    grid.evaluate((element: HTMLElement) =>
      [...element.children].findIndex((cell) => cell.classList.contains('bg-emerald-400')),
    );
  const initialHead = await headIndex();
  assert.ok(initialHead >= 0);
  const waitForTurn = async (direction: number) =>
    page.waitForFunction(
      ({ initialHead, direction, columns }: { initialHead: number; direction: number; columns: number }) => {
        const board = document.querySelector('[data-testid="snake-game-panel"] .grid');
        const head = Array.from(board?.children ?? []).findIndex((cell) => cell.classList.contains('bg-emerald-400'));
        return head >= 0 && head % columns === initialHead % columns && (head - initialHead) * direction > 0;
      },
      { initialHead, direction, columns: SNAKE_GRID_SIZE },
    );
  await up.tap();
  await waitForTurn(-1);
  const restart = panel.getByRole('button', { name: 'Chơi lại', exact: true });
  await restart.tap();
  await up.and(page.locator(':enabled')).waitFor();
  assert.equal(await headIndex(), initialHead);
  await page.keyboard.press('ArrowDown');
  await waitForTurn(1);
});

def('QA-02 tablet players can complete Tetris using touch controls', async (browser) => {
  const page = await openPage(browser, tablet);
  try {
    await enterOffice(page, 'guest');
    await openWorkspaceTool(page, 'gamecenter', true);
    await page.getByTestId('gamecenter-tab-tetris').tap();
    const panel = page.getByTestId('tetris-game-panel');
    const button = (name: string) => panel.getByRole('button', { name, exact: true });
    const move = ['Sang trái', 'Sang phải', 'Xoay khối', 'Hạ xuống'];
    for (const name of move) assert.equal(await button(name).isVisible(), true, `missing touch control: ${name}`);
    const start = button('Bắt đầu');
    await start.tap();
    await button('Tạm dừng').waitFor();
    const startColumn = await tetrisLeftEdge(page);
    for (const [name, column] of [
      ['Sang trái', startColumn - 1],
      ['Sang phải', startColumn],
    ] as const) {
      await button(name).tap();
      await assertTetrisColumn(page, column);
    }
    await button('Xoay khối').tap();
    await button('Hạ xuống').tap();
    await shot(page, 'game-center-tetris--touch-controls-active--tablet-1024x768');

    const drop = button('Thả nhanh');
    const restart = button('Chơi lại');
    for (let index = 0; index < 24 && !(await restart.isVisible()); index++) {
      await drop.tap({ timeout: 2000 }).catch((error: unknown) => {
        if (error instanceof Error && error.name === 'TimeoutError') return;
        throw error;
      });
      if (!(await restart.isVisible())) await page.waitForTimeout(95);
    }
    await restart.waitFor();
    await shot(page, 'game-center-tetris--round-complete--tablet-1024x768');
    await restart.tap();
    await button('Bắt đầu').waitFor();
  } finally {
    await page.context().close();
  }
});

def('QA-02 laptop Tetris retains keyboard movement and hard drop', async (browser) => {
  const page = await openPage(browser, laptop);
  try {
    await enterOffice(page, 'guest');
    await openWorkspaceTool(page, 'gamecenter');
    await page.getByTestId('gamecenter-tab-tetris').click();
    const start = page.getByTestId('tetris-start-btn');
    await start.click();
    await page.getByRole('button', { name: 'Tạm dừng', exact: true }).waitFor();
    // Let the accepted start input clear the same pacing window as the following moves.
    await page.waitForTimeout(85);
    const startColumn = await tetrisLeftEdge(page);
    await page.keyboard.press('ArrowLeft');
    await assertTetrisColumn(page, startColumn - 1);
    await page.waitForTimeout(85);
    await page.keyboard.press('Space');
    await page.waitForFunction(() =>
      Array.from(document.querySelector('[data-testid="tetris-board"]')?.children ?? [])
        .slice(-10)
        .some((cell) => (cell as HTMLElement).style.backgroundColor !== 'rgb(15, 23, 42)'),
    );
    await shot(page, 'game-center-tetris--keyboard-drop--laptop-1440x900');
  } finally {
    await page.context().close();
  }
});

for (const [options, touch, viewport] of [
  [laptop, false, 'laptop-1440x900'],
  [tablet, true, 'tablet-1024x768'],
  [{ ...tablet, viewport: { width: 768, height: 1024 } }, true, 'tablet-768x1024'],
] as const) {
  def(`QA-03 My Desk keeps both actions within the dialog on ${viewport}`, async (browser) => {
    const page = await openPage(browser, options);
    try {
      await enterOffice(page, 'employee');
      await openWorkspaceTool(page, 'mydesk', touch);
      const dialog = page.getByTestId('desk-editor-modal');
      await dialog.waitFor();
      const claim = dialog.getByTestId('claim-desk-btn');
      if (await claim.count()) await claim.click();
      const assign = dialog.getByTestId('assign-decor-decor-cactus-mini');
      await assign.waitFor();
      const shop = dialog.getByRole('button', { name: 'Mua đồ bàn', exact: true });
      for (const action of [assign, shop]) {
        assert.equal(
          await action.evaluate((item: HTMLElement) => {
            const scroll = item.closest('.grid.overflow-y-auto') as HTMLElement;
            const bounds = item.getBoundingClientRect();
            const viewport = scroll.getBoundingClientRect();
            return (
              scroll.scrollWidth === scroll.clientWidth &&
              bounds.left >= viewport.left &&
              bounds.right <= viewport.right
            );
          }),
          true,
          'desk action should fit without horizontal scrolling',
        );
      }
      if (touch) await assign.tap();
      else await assign.click();
      await assign.getByText('Đang ở ô này', { exact: true }).waitFor();
      await assign.evaluate((item: HTMLElement) => item.scrollIntoView({ block: 'nearest' }));
      const rowBounds = await assign.evaluate((item: HTMLElement) => {
        const scroll = item.closest('.grid.overflow-y-auto') as HTMLElement;
        const bounds = item.getBoundingClientRect();
        const viewport = scroll.getBoundingClientRect();
        return { top: bounds.top, bottom: bounds.bottom, clipTop: viewport.top, clipBottom: viewport.bottom };
      });
      assert.ok(
        rowBounds.top >= rowBounds.clipTop - 1 && rowBounds.bottom <= rowBounds.clipBottom + 1,
        `the entire placed item row should be visible after scrolling: ${JSON.stringify(rowBounds)}`,
      );
      await shot(page, `my-desk--decor-actions-fit--${viewport}`);
      if (touch) await shop.tap();
      else await shop.click();
      await page.getByTestId('shop-inventory-modal').getByRole('heading', { name: 'Cửa hàng Văn phòng' }).waitFor();
    } finally {
      await page.context().close();
    }
  });
}

def('QA-04 the proximity greeting fits both runtimes and survives a new sign-in', async (browser) => {
  const page = await openPage(browser, laptop);
  try {
    await enterOffice(page, 'guest');
    const greeting = page.getByTestId('chat-message-list').getByText(/Chào mừng đến XBrain Office/);
    await greeting.waitFor();
    assert.doesNotMatch((await greeting.innerText()).trim(), /Chế độ Demo nội bộ/);
    assert.match(await greeting.innerText(), /7\s*m/);
    const runtime = process.env.XBRAIN_BROWSER_RUNTIME ?? 'local-demo';
    await shot(page, `office-chat--runtime-neutral-${runtime}--laptop-1440x900`);
    await page.getByTestId('profile-popover-trigger').click();
    await page.getByRole('button', { name: /Đăng xuất/ }).click();
    await page.locator('#guest-display-name').fill('QA Guest Rejoined');
    await page.getByRole('button', { name: welcomeButton, exact: true }).click();
    await greeting.waitFor();
  } finally {
    await page.context().close();
  }
});
