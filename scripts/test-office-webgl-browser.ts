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
    const failedAttempts = await page.evaluate(() => Number(document.documentElement.dataset.webglErrors ?? 0));
    await page.getByRole('button', { name: 'Thử lại đồ họa 3D', exact: true }).press('Enter');
    await page.waitForFunction(
      (before: number) => Number(document.documentElement.dataset.webglErrors ?? 0) > before,
      failedAttempts,
    );
    await unavailable.waitFor({ state: 'visible' });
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
