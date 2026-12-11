import assert from 'node:assert/strict';
import { ISO_ELEVATION_RAD } from '../../../src/world/engine/cameraMath';
import type { loadBrowserLauncher } from './browserHarness';

type Browser = Awaited<ReturnType<Awaited<ReturnType<typeof loadBrowserLauncher>>>>;
type Page = Awaited<ReturnType<Browser['newPage']>>;
type WorldPoint = { x: number; y: number; z: number };

export async function faceReceptionEastWall(page: Page, touch: boolean) {
  await page.waitForFunction(() => Boolean(document.body.dataset.cameraYaw && document.body.dataset.playerPos));
  const rotate = page.getByTestId('camera-rotate-right-btn');
  for (let step = 0; step < 3; step++) {
    if (touch) await rotate.tap();
    else await rotate.click();
  }
  await page.waitForFunction(() => {
    const nameplate = document.querySelector('[data-testid="player-nickname-tag"]')?.getBoundingClientRect();
    return (
      nameplate &&
      Math.abs(nameplate.left + nameplate.width / 2 - window.innerWidth / 2) < 3 &&
      Math.abs(Number(document.body.dataset.cameraYaw) + 1.41) < 0.015
    );
  });
}

async function projectIsometricWorldPoint(page: Page, point: WorldPoint) {
  const pixel = await page.getByTestId('player-nickname-tag').evaluate(
    (el: HTMLElement, { point, elevation }: { point: WorldPoint; elevation: number }) => {
      const nameplate = el.getBoundingClientRect();
      const [playerX, playerZ] = (document.body.dataset.playerPos ?? '').split(',').map(Number);
      const yaw = Number(document.body.dataset.cameraYaw);
      const dx = point.x - playerX;
      const dy = point.y - 1.98;
      const dz = point.z - playerZ;
      const zoom = 38;
      return {
        x: nameplate.left + nameplate.width / 2 + zoom * (Math.cos(yaw) * dx - Math.sin(yaw) * dz),
        y:
          nameplate.bottom +
          zoom * (Math.sin(elevation) * (Math.sin(yaw) * dx + Math.cos(yaw) * dz) - Math.cos(elevation) * dy),
      };
    },
    { point, elevation: ISO_ELEVATION_RAD },
  );
  assert.equal(
    await page.evaluate(({ x, y }: { x: number; y: number }) => document.elementFromPoint(x, y)?.tagName, pixel),
    'CANVAS',
    'the world point must project onto the unobstructed canvas',
  );
  return pixel;
}

export async function hoverIsometricWorldPoint(page: Page, point: WorldPoint) {
  const pixel = await projectIsometricWorldPoint(page, point);
  await page.mouse.move(pixel.x, pixel.y);
}

export async function pressIsometricWorldPoint(page: Page, point: WorldPoint, touch: boolean) {
  const pixel = await projectIsometricWorldPoint(page, point);
  if (touch) await page.touchscreen.tap(pixel.x, pixel.y);
  else await page.mouse.click(pixel.x, pixel.y);
}
