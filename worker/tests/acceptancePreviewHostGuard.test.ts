import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACCEPTANCE_PREVIEW_ORIGIN as named,
  acceptanceOriginAllowed,
  wrapAcceptanceFetch,
} from '../acceptance/previewHostGuard';

const generatedAlias = 'https://00000000-xbrain-virtual-office.dangnhatminh09032002.workers.dev';
const ordinary = 'https://develop-xbrain-virtual-office.dangnhatminh09032002.workers.dev';
const upgrade = { Upgrade: 'websocket', 'Sec-WebSocket-Version': '13' };

test('acceptance gate dispatches the unchanged Request, environment and context, only on the named HTTPS host', async () => {
  const routed: unknown[][] = [];
  const guarded = wrapAcceptanceFetch((...arg: [Request, object, object]) => {
    routed.push(arg);
    return new Response(null, { status: 204 });
  });
  const appEnv = {};
  const context = {};
  for (const [path, method, headers] of [
    ['/', 'GET', {}],
    ['/office/deep-link?tab=demo', 'GET', { 'Sec-Fetch-Mode': 'navigate' }],
    ['/assets/index.build.js', 'HEAD', {}],
    ['/api/auth/guest', 'POST', {}],
    ['/api/rooms/office/ws', 'GET', upgrade],
  ] as const) {
    const request = new Request(named + path, { method, headers });
    assert.equal((await guarded(request, appEnv, context)).status, 204, path);
    assert.deepEqual(routed.pop(), [request, appEnv, context]);
  }
});

test('all alias request classes deny before application dispatch and do not redirect or cache', async () => {
  const guarded = wrapAcceptanceFetch(() => assert.fail('unexpected app, asset, DB or DO dispatch'));
  for (const origin of [
    generatedAlias,
    ordinary,
    named.replace('https:', 'http:'),
    named + '.wrong.test',
    named + ':444',
  ]) {
    for (const [path, method, headers] of [
      ['/', 'GET', {}],
      ['/office/deep-link', 'GET', { 'Sec-Fetch-Mode': 'navigate' }],
      ['/assets/index.build.js', 'GET', {}],
      ['/assets/index.build.js', 'HEAD', {}],
      ['/manifest.webmanifest', 'GET', {}],
      ['/api/health', 'GET', {}],
      ['/api/auth/guest', 'POST', {}],
      ['/api/rooms/office/ws', 'GET', upgrade],
      ['/api/rooms/office/ws', 'OPTIONS', {}],
    ] as const) {
      const request = new Request(origin + path, {
        method,
        headers: { ...headers, Origin: named, 'X-Forwarded-Host': new URL(named).host },
      });
      const response = await guarded(request, {}, {});
      assert.equal(response.status, 404, method + ' ' + path);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(response.headers.has('Location'), false);
      assert.equal(await response.text(), '');
    }
  }
  for (const url of [
    '',
    '/relative',
    named,
    named + '/#fragment',
    named.replace('https://', 'https://identity@') + '/',
  ]) {
    assert.equal(acceptanceOriginAllowed({ url }), false);
  }
});
