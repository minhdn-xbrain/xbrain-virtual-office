import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../../shared/http/officeEndpoints';
import { createWorldReader } from '../../../shared/multiplayer/schema/WorldState';
import type { SessionUser } from '../../../src/kernel/types/identity';
import {
  assertLocalBrowserOrigin,
  loadBrowserLauncher,
  readBrowserOrigin,
  SOFTWARE_WEBGL_ARGS,
} from './browserHarness';

const origin = readBrowserOrigin();

test(
  'nearby guests see the same chat message and the receiver renders the sender wave',
  { timeout: 120_000 },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const launch = await loadBrowserLauncher();
    const browser = await launch([
      ...SOFTWARE_WEBGL_ARGS,
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ]);
    t.after(() => browser.close());
    let senderId: string;
    let waveReceivedAt: number | undefined;
    const guestPage = async (name: string, watchWave = false) => {
      const page = await browser.newPage({ viewport: { width: 1024, height: 700 }, reducedMotion: 'reduce' });
      if (watchWave) {
        page.on(
          'websocket',
          (socket: {
            url(): string;
            on(event: 'framereceived', handler: (frame: { payload: string | Buffer }) => void): void;
          }) => {
            if (new URL(socket.url()).pathname !== '/api/rooms/office/ws') return;
            const decode = createWorldReader();
            socket.on('framereceived', ({ payload }) => {
              if (Buffer.isBuffer(payload) && decode(payload).state.players.get(senderId)?.emote === 'wave')
                waveReceivedAt ??= Date.now();
            });
          },
        );
      }
      await page.addInitScript(() => {
        localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
      });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.locator('#guest-display-name').fill(name);
      await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
      await page.getByTestId('human-presence-count').waitFor();
      return page;
    };
    const sender = await guestPage('QA Chat Sender');
    const session = await sender.request.get(origin + api.session);
    assert.equal(session.status(), 200);
    const { user }: { user: SessionUser } = await session.json();
    senderId = user.id;
    const receiver = await guestPage('QA Chat Receiver', true);
    for (const page of [sender, receiver]) {
      await page
        .getByTestId('human-presence-count')
        .filter({ hasText: /^2 người trực tuyến$/ })
        .waitFor();
    }

    const text = 'QA proximity message from a separate browser';
    const senderChat = sender.getByTestId('office-chat-panel');
    await senderChat.getByRole('button', { name: /Nhấn Enter để nhắn tin/i }).click();
    await senderChat.getByRole('textbox', { name: 'Nhập tin nhắn trò chuyện' }).fill(text);
    await senderChat.getByRole('button', { name: 'Gửi tin nhắn' }).click();
    for (const page of [sender, receiver]) {
      const message = page.getByTestId('chat-message-list').getByText(text, { exact: true });
      await message.first().waitFor();
      assert.equal(await message.count(), 1);
    }

    const plate = receiver.getByTestId(`remote-tag-${user.id}`);
    await plate.waitFor();
    await receiver.waitForFunction((id: string) => {
      const model = window.__VOXEL_QA_STATS__?.().remoteActors.find((entry) => entry.id === id);
      const bounds = document.querySelector(`[data-testid="remote-tag-${id}"]`)?.getBoundingClientRect();
      return (
        model?.rightArm &&
        Math.abs(model.rightArm.x) < 0.2 &&
        model.nameplate?.visible &&
        bounds &&
        Math.abs(bounds.left + bounds.width / 2 - model.nameplate.screenX) < 8 &&
        Math.abs(bounds.bottom - model.nameplate.screenY) < 8
      );
    }, user.id);
    await sender.getByTestId('emote-picker-trigger').click();
    const [wave] = await Promise.all([
      receiver.waitForFunction(
        (id: string) => {
          const arm = window.__VOXEL_QA_STATS__?.().remoteActors.find((entry) => entry.id === id)?.rightArm;
          if (!arm) return false;
          const state = window as Window & {
            qaWaveRange?: { min: number; max: number; minPitch: number; samples: number };
          };
          const range = (state.qaWaveRange ??= { min: Infinity, max: -Infinity, minPitch: Infinity, samples: 0 });
          range.minPitch = Math.min(range.minPitch, arm.x);
          range.samples += 1;
          if (arm.x >= -0.8) return false;
          range.min = Math.min(range.min, arm.z);
          range.max = Math.max(range.max, arm.z);
          return range.max - range.min > 0.08;
        },
        user.id,
        { timeout: 15_000 },
      ),
      sender
        .getByTestId('emote-btn-wave')
        .click()
        .then(() => receiver.bringToFront()),
    ]).catch(async (error: unknown) => {
      const range = await receiver.evaluate(() => Reflect.get(window, 'qaWaveRange'));
      throw new Error(
        `wave in room stream: ${Boolean(waveReceivedAt)}; rendered arm angles: ${JSON.stringify(range)}`,
        {
          cause: error,
        },
      );
    });
    await wave.dispose();
    assert.ok(waveReceivedAt);
  },
);
