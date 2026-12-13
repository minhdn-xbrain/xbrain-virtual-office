import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

type ObservedSocket = {
  url(): string;
  on(event: 'framereceived', handler: (frame: { payload: string | Buffer }) => void): void;
};

test(
  'a rate-limited chat draft stays available and can be sent once after the cooldown',
  { timeout: 90_000 },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const launchChromium = await loadBrowserLauncher();
    const browser = await launchChromium();
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(25_000);

    let rejectSeen = false;
    const echoes: string[] = [];
    page.on('websocket', (socket: ObservedSocket) => {
      if (new URL(socket.url()).pathname !== '/api/rooms/office/ws') return;
      socket.on('framereceived', ({ payload }) => {
        if (typeof payload !== 'string') return;
        const event: { type: string; code?: string; message?: { text: string } } = JSON.parse(payload);
        if (event.type === 'ERROR' && event.code === 'CHAT_RATE_LIMIT') rejectSeen = true;
        if (event.type === 'CHAT_MESSAGE' && event.message) echoes.push(event.message.text);
      });
    });

    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('#guest-display-name').fill('Browser Chat QA');
    await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
    await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
    const chat = page.getByTestId('office-chat-panel');
    const history = chat.getByTestId('chat-message-list');
    const open = chat.getByRole('button', { name: /Nhấn Enter để nhắn tin/i });
    const composer = chat.getByRole('textbox', { name: 'Nhập tin nhắn trò chuyện' });
    const send = chat.getByRole('button', { name: 'Gửi tin nhắn' });
    const first = 'Browser chat first message. '.repeat(4).trim();
    const second = 'Browser chat draft to recover. '.repeat(4).trim();

    await open.click();
    await composer.fill(first);
    // Drive the two rendered forms from one browser task to avoid spending the cooldown on Playwright round trips.
    await chat.evaluate(
      (panel: HTMLElement, { first, second }: { first: string; second: string }) =>
        new Promise<void>((resolve, reject) => {
          let opened = false;
          let entered = false;
          const observer = new MutationObserver(() => {
            const messages = panel.querySelector('[data-testid="chat-message-list"]');
            if (!messages?.textContent?.includes(first)) return;
            const form = panel.querySelector('form');
            if (!form) {
              if (opened) return;
              const button = [...panel.querySelectorAll('button')].find((item) =>
                item.textContent?.includes('Nhấn Enter để nhắn tin'),
              );
              if (button) {
                opened = true;
                button.click();
              }
              return;
            }
            const field = form.querySelector('input');
            const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
            if (!field || !submit || submit.disabled) return;
            if (!entered && field.value === '') {
              entered = true;
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, second);
              field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: second }));
              return;
            }
            if (!entered || !form.textContent?.includes(`${second.length}/140`)) return;
            observer.disconnect();
            clearTimeout(timeout);
            submit.click();
            resolve();
          });
          const timeout = setTimeout(() => {
            observer.disconnect();
            reject(new Error('chat controls did not become ready for the second submission'));
          }, 5_000);
          observer.observe(panel, { attributes: true, childList: true, characterData: true, subtree: true });
          panel.querySelector<HTMLButtonElement>('form button[type="submit"]')?.click();
        }),
      { first, second },
    );
    await page.getByText('Please wait before sending another message.', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(rejectSeen, true, 'the real Worker must reject the second submission for its chat cooldown');
    assert.deepEqual(echoes, [first], 'the Worker did not echo the rejected chat');

    if (!(await composer.isVisible())) await open.click();
    assert.equal(await composer.inputValue(), second, 'the rate-limited chat draft must not disappear');
    await new Promise((resolve) => setTimeout(resolve, 750)); // Ensure the Worker cooldown has elapsed.
    await send.click();
    await history.getByText(second, { exact: true }).waitFor({ state: 'visible' });
    assert.deepEqual(echoes, [first, second], 'the manual retry must receive exactly one own echo');
    assert.equal(await composer.isVisible(), true, 'the composer stays open after a successful send');
    assert.equal(await composer.inputValue(), '', 'the accepted echo clears the draft');

    await history.evaluate((log: HTMLElement) => {
      log.scrollTop = 0;
    });
    const latest = chat.getByRole('button', { name: 'Đến tin mới nhất' });
    await latest.waitFor();
    const third = 'Browser chat arrives while reading older messages';
    await composer.fill(third);
    await new Promise((resolve) => setTimeout(resolve, 750));
    await send.click();
    await history.getByText(third, { exact: true }).waitFor();
    assert.equal(await history.evaluate((log: HTMLElement) => log.scrollTop), 0);
    await latest.click();
    assert.equal(await latest.count(), 0);
    assert.ok(await history.evaluate((log: HTMLElement) => log.scrollHeight - log.clientHeight - log.scrollTop < 2));
  },
);
