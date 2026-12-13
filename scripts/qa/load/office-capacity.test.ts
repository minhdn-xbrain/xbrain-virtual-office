import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import WebSocket from 'ws';
import { CLOUDFLARE_REST_ENDPOINTS as api, roomWebSocketPath } from '../../../shared/http/officeEndpoints';
import { messageText } from '../../../shared/multiplayer/protocol/messages';
import { PRIMARY_OFFICE_ROOM_ID } from '../../../shared/multiplayer/protocol/version';
import { MAX_CONNECTIONS } from '../../../worker/realtime/roomConstants';
import { assertLocalBrowserOrigin, readBrowserOrigin } from '../browser/browserHarness';
import { createOfficeAccountFixtures } from '../browser/officeAccountFixtures';

function percentiles(samples: number[]) {
  const ordered = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number) => Number(ordered[Math.ceil(ordered.length * fraction) - 1].toFixed(1));
  return { p50: percentile(0.5), p95: percentile(0.95) };
}

test(
  'measure warm snapshot reads by role and check loopback office admission at capacity',
  { timeout: 90_000 },
  async (t) => {
    const origin = readBrowserOrigin();
    assertLocalBrowserOrigin(origin);
    const profile = { avatarPresetId: 'minh', clothingColorId: 'sky' };
    const { admin, employee } = await createOfficeAccountFixtures(origin);
    const session = async (path: string, payload: object) => {
      const response = await fetch(origin + path, {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      assert.equal(response.status, 200);
      const cookie = response.headers.get('Set-Cookie')?.split(';')[0];
      assert.ok(cookie);
      return cookie;
    };
    const guest = (index: number) => session(api.guest, { ...profile, displayName: `QA Guest ${index}` });
    const roles = {
      guest: await guest(0),
      employee: await session(api.login, employee),
      admin: await session(api.login, admin),
    };
    for (const [role, cookie] of Object.entries(roles)) {
      const durations: number[] = [];
      const sizes: number[] = [];
      for (let index = 0; index < 23; index++) {
        const start = performance.now();
        const response = await fetch(origin + api.snapshot, {
          headers: { Cookie: cookie },
          signal: AbortSignal.timeout(10_000),
        });
        assert.equal(response.status, 200);
        const body = await response.arrayBuffer();
        if (index >= 3) {
          durations.push(performance.now() - start);
          sizes.push(body.byteLength);
        }
      }
      t.diagnostic(JSON.stringify({ role, roundTripMs: percentiles(durations), responseBytes: percentiles(sizes) }));
    }

    const roomUrl = origin.replace(/^http/, 'ws') + roomWebSocketPath(PRIMARY_OFFICE_ROOM_ID);
    const sockets: WebSocket[] = [];
    const joins: number[] = [];
    const heartbeat = setInterval(() => {
      for (const socket of sockets) {
        if (socket.readyState === WebSocket.OPEN) socket.send(messageText({ type: 'PING', at: Date.now() }));
      }
    }, 4_000);
    t.after(() => {
      clearInterval(heartbeat);
      for (const socket of sockets) socket.terminate();
    });
    const join = async (cookie: string) => {
      const socket = new WebSocket(roomUrl, { headers: { Origin: origin, Cookie: cookie }, handshakeTimeout: 8_000 });
      sockets.push(socket);
      const start = performance.now();
      return new Promise<number>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Room snapshot deadline expired')), 8_000);
        const finish = (status: number) => {
          clearTimeout(timer);
          resolve(status);
        };
        socket.on('error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
        socket.on('open', () => socket.send(messageText({ type: 'JOIN_ROOM', profile })));
        socket.on('unexpected-response', (_request, response) => {
          response.resume();
          finish(response.statusCode ?? 0);
        });
        socket.on('message', (body, binary) => {
          if (binary || JSON.parse(body.toString()).type !== 'ROOM_SNAPSHOT') return;
          joins.push(performance.now() - start);
          finish(101);
        });
      });
    };

    for (let index = 1; index <= MAX_CONNECTIONS; index++) {
      assert.equal(await join(await guest(index)), 101);
      if (index === 10 || index === 30 || index === MAX_CONNECTIONS) {
        assert.equal(sockets.filter((socket) => socket.readyState === WebSocket.OPEN).length, index);
        t.diagnostic(JSON.stringify({ openConnections: index, cumulativeJoinMs: percentiles(joins) }));
      }
    }
    assert.equal(await join(await guest(MAX_CONNECTIONS + 1)), 503);
  },
);
