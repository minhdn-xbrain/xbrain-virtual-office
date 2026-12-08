import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

interface ContextState {
  gl: WebGL2RenderingContext;
  control: WEBGL_lose_context;
  element: HTMLCanvasElement;
  lost: number;
  restored: number;
  draws: number;
}

async function launchBrowser(flags: string[]) {
  assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const { chromium } = await import(process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright');
  return chromium.launch({ executablePath: process.env.XBRAIN_CHROME, args: flags });
}

test(
  'disabled WebGL preserves Welcome forms and offers a graphics retry in the Office',
  { timeout: 90_000 },
  async (t) => {
    const browser = await launchBrowser(['--disable-webgl']);
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(12_000);
    await page.addInitScript(() => {
      document.addEventListener(
        'webglcontextcreationerror',
        () => {
          const root = document.documentElement;
          root.dataset.webglErrors = String(Number(root.dataset.webglErrors ?? 0) + 1);
        },
        { capture: true },
      );
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    assert.equal(
      await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
      }),
      false,
    );

    const guest = page.getByRole('tab', { name: 'Khách (Guest)', exact: true });
    const employee = page.getByRole('tab', { name: 'Nhân viên (Employee)', exact: true });
    const unavailable = page.getByRole('heading', { name: 'Không thể hiển thị văn phòng 3D', exact: true });
    await page.waitForFunction(() => Number(document.documentElement.dataset.webglErrors ?? 0) > 0);
    await guest.waitFor({ state: 'visible' });
    await guest.press('ArrowRight');
    await page.locator('#employee-username').fill('qa-graphics');
    await page.locator('#employee-password').fill('qa-graphics');
    assert.equal(await employee.getAttribute('aria-selected'), 'true');
    assert.equal(await unavailable.count(), 0, 'WebGL is decorative on the Welcome screen');
    await employee.press('ArrowLeft');
    await page.locator('#guest-display-name').fill('QA Graphics');
    await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách', exact: true }).click();
    await unavailable.waitFor({ state: 'visible' });
    await page.setViewportSize({ width: 320, height: 568 });
    const retry = page.getByRole('button', { name: 'Thử lại đồ họa 3D', exact: true });
    for (const action of [() => retry.click(), () => retry.press('Enter')]) {
      const failedAttempts = await page.evaluate(() => Number(document.documentElement.dataset.webglErrors ?? 0));
      await action();
      await page.waitForFunction(
        (before: number) => Number(document.documentElement.dataset.webglErrors ?? 0) > before,
        failedAttempts,
      );
      await unavailable.waitFor({ state: 'visible' });
    }
  },
);

test('a lost Office context restores drawing on the original mounted canvas', { timeout: 90_000 }, async (t) => {
  const browser = await launchBrowser(args);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
  page.setDefaultTimeout(12_000);

  const canvas = page.getByTestId('office-canvas-container').locator('canvas');
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.locator('#guest-display-name').fill('QA Graphics');
  await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách', exact: true }).click();
  await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
  await page.waitForFunction(() => (window.__VOXEL_QA_STATS__?.().calls ?? 0) > 0);
  const snapshots = await canvas.evaluateHandle((element: HTMLCanvasElement) => {
    const gl = element.getContext('webgl2');
    const control = gl?.getExtension('WEBGL_lose_context');
    if (!gl || !control) throw Error('Browser does not support real WEBGL_lose_context testing');
    const state = { gl, control, element, lost: 0, restored: 0, draws: 0 };
    element.addEventListener('webglcontextlost', () => state.lost++);
    element.addEventListener('webglcontextrestored', () => state.restored++);
    const draw = gl.drawElements;
    gl.drawElements = function (...parameters) {
      draw.apply(this, parameters);
      if (!this.isContextLost()) state.draws++;
    };
    return state;
  });
  await snapshots.evaluate(({ control }: ContextState) => control.loseContext());
  const recovery = page.getByRole('heading', { name: 'Đang khôi phục đồ họa 3D', exact: true });
  await recovery.waitFor({ state: 'visible' });
  assert.deepEqual(
    await snapshots.evaluate(({ lost, element, gl }: ContextState) => ({
      lost,
      connected: element.isConnected,
      unavailable: gl.isContextLost(),
    })),
    { lost: 1, connected: true, unavailable: true },
  );
  // Force an overlap with the real nameplate; its normal projection depends on camera and viewport.
  // Both are deliberately hit-transparent, so opt them into hit-testing just for the paint-order probe.
  for (const [width, height] of [
    [960, 640],
    [390, 720],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    const layer = await recovery.evaluate((heading: HTMLElement) => {
      const nameplate = document.querySelector<HTMLElement>('[data-testid="player-nickname-tag"]')?.parentElement;
      const hud = document.querySelector<HTMLElement>('[data-testid="human-presence-count"]');
      const card = heading.parentElement?.parentElement;
      const dock = document.querySelector('[data-testid="bottom-dock"]');
      if (!nameplate || !hud || !card || !dock) throw new Error('Expected Office nameplate, graphics card, and HUD');
      const clearOfDock = card.getBoundingClientRect().bottom <= dock.getBoundingClientRect().top;
      const originalPlate = nameplate.style.cssText;
      const originalHeading = heading.style.cssText;
      const originalHud = hud.style.cssText;
      try {
        const bounds = heading.getBoundingClientRect();
        const x = bounds.left + bounds.width / 2;
        const y = bounds.top + bounds.height / 2;
        const transparent =
          getComputedStyle(heading).pointerEvents === 'none' && getComputedStyle(nameplate).pointerEvents === 'none';
        nameplate.style.cssText += `;left:${x - 25}px;top:${y - 12}px;transform:none;opacity:1;pointer-events:auto`;
        heading.style.pointerEvents = 'auto';
        let stack = document.elementsFromPoint(x, y);
        const statusAboveNameplate =
          stack.includes(heading) && stack.includes(nameplate) && stack.indexOf(heading) < stack.indexOf(nameplate);
        // Compare the status with an actual foreground HUD descendant using the same coordinates.
        hud.style.position = 'fixed';
        hud.style.inset = '0';
        hud.style.pointerEvents = 'auto';
        stack = document.elementsFromPoint(x, y);
        const hudAboveStatus =
          stack.includes(hud) && stack.includes(heading) && stack.indexOf(hud) < stack.indexOf(heading);
        return { transparent, statusAboveNameplate, hudAboveStatus, clearOfDock };
      } finally {
        nameplate.style.cssText = originalPlate;
        heading.style.cssText = originalHeading;
        hud.style.cssText = originalHud;
      }
    });
    assert.deepEqual(
      layer,
      { transparent: true, statusAboveNameplate: true, hudAboveStatus: true, clearOfDock: true },
      `graphics status paint order at ${width}px`,
    );
  }
  await page.setViewportSize({ width: 960, height: 640 });

  const beforeRestore = await snapshots.evaluate(({ draws }: ContextState) => draws);
  await snapshots.evaluate(({ control }: ContextState) => control.restoreContext());
  await recovery.waitFor({ state: 'hidden' });
  const recovered = await page.waitForFunction(
    ({ original, before }: { original: ContextState; before: number }) => {
      return (
        original.restored === 1 &&
        !original.gl.isContextLost() &&
        original.draws > before &&
        original.element === document.querySelector('[data-testid="office-canvas-container"] canvas')
      );
    },
    { original: snapshots, before: beforeRestore },
  );
  assert.equal(await recovered.jsonValue(), true);

  const cameraYaw = await page.evaluate(() => document.body.dataset.cameraYaw);
  await page.mouse.move(480, 330);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(580, 350, { steps: 10 });
  await page.mouse.up({ button: 'right' });
  await page.waitForFunction((before: string | undefined) => document.body.dataset.cameraYaw !== before, cameraYaw);
});

test('an unrelated Canvas exception still surfaces as an application error', { timeout: 30_000 }, async (t) => {
  const browser = await launchBrowser(args);
  t.after(() => browser.close());
  const page = await browser.newPage();
  const unexpected = 'QA: unrelated Canvas initialization exception';
  await page.addInitScript((message: string) => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, contextId: string, options?: unknown) {
      if (this.isConnected && contextId === 'webgl2') throw new Error(message);
      return Reflect.apply(getContext, this, [contextId, options]);
    } as typeof getContext;
  }, unexpected);
  const error = page.waitForEvent('pageerror', {
    predicate: (failure: Error) => failure.message === unexpected,
    timeout: 12_000,
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  assert.equal((await error).message, unexpected);
  assert.equal(await page.getByRole('heading', { name: 'Không thể hiển thị văn phòng 3D', exact: true }).count(), 0);
});
