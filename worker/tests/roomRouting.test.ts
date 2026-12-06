import assert from 'node:assert/strict';
import test from 'node:test';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import type { Env } from '../env';
import { routeRequest } from '../router';
import { acceptMovement } from '../realtime/MovementAuthority';
import { resolveRoom } from '../realtime/roomRegistry';
import { TRUSTED_ROOM_IDENTITY } from '../realtime/roomValidation';

const origin = 'https://office.example.test';
const context = { waitUntil: () => undefined } as unknown as ExecutionContext;
const token = 'e'.repeat(64);
const handshake = {
  Upgrade: 'websocket',
  'Sec-WebSocket-Version': '13',
  'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
};

test('an idle animation does not conceal accepted displacement from room evidence', () => {
  const player: NetworkPlayerSnapshot = {
    ...OFFICE_MAP_DATA.spawnPoint,
    y: 0,
    id: 'employee:real',
    nickname: 'Test',
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    sittingChairId: null,
    emote: null,
    animation: 'walk',
    isMoving: true,
  };
  const stopped = acceptMovement(player, { ...player, x: player.x - 0.125, animation: 'idle' }, 175);
  assert.equal(stopped.player.x, player.x - 0.125);
  assert.equal(stopped.player.animation, 'idle');
  assert.equal(stopped.player.isMoving, false);
  assert.equal(stopped.moved, true);
  assert.equal(acceptMovement(stopped.player, stopped.player, 175).moved, false);
});

function instrument() {
  const lookups: string[] = [];
  const forwarded: Request[] = [];
  const access = { binding: 0, database: 0, assets: 0 };
  const stub = {
    fetch(request: Request) {
      forwarded.push(request);
      return new Response('office stub', { status: 202 });
    },
  };
  const env = {
    get OFFICE_ROOM() {
      access.binding++;
      return {
        getByName(name: string) {
          lookups.push(name);
          return stub;
        },
      };
    },
    get DB() {
      access.database++;
      return {
        prepare: () => ({
          bind: () => ({
            first: async () => ({
              id: 'employee:real',
              username: 'test',
              display_name: 'Test',
              is_admin: 0,
              created_at: 1,
              guest_json: null,
              session_avatar: 'minh',
              session_clothing: 'sky',
              expires_at: Date.now() + 60_000,
            }),
          }),
        }),
      };
    },
    get ASSETS() {
      access.assets++;
      return { fetch: () => new Response('<html>SPA</html>') };
    },
  } as unknown as Env;
  return { env, lookups, forwarded, access, stub };
}

test('Registry resolves only office through OFFICE_ROOM.getByName(office)', () => {
  const { env, lookups, access, stub } = instrument();
  for (const id of ['main', 'unknown', 'anything', 'Office', '', '__proto__']) {
    assert.equal(resolveRoom(id, env), null);
  }
  assert.equal(access.binding, 0);
  assert.deepEqual(lookups, []);
  assert.deepEqual(resolveRoom('office', env), { roomId: 'office', stub });
  assert.deepEqual(lookups, ['office']);
});

test('Unsupported room requests return JSON 404 without touching bindings, auth, or assets', async () => {
  const { env, lookups, forwarded, access } = instrument();
  for (const id of ['main', 'unknown', 'anything', 'Office', 'office%2Fetc', '%6Fffice']) {
    const request = new Request(`${origin}/api/rooms/${id}/ws`, {
      headers: { Upgrade: 'websocket', Origin: origin, Cookie: `__Host-xbrain_session=${token}` },
    });
    const response = await routeRequest(request, env, context);
    assert.equal(response.status, 404);
    assert.match(response.headers.get('Content-Type') ?? '', /^application\/json/);
    assert.deepEqual(await response.json(), {
      error: { code: 'ROOM_NOT_FOUND', message: 'The requested room does not exist.' },
    });
  }
  assert.deepEqual(access, { binding: 0, database: 0, assets: 0 });
  assert.deepEqual(lookups, []);
  assert.deepEqual(forwarded, []);
});

test('Office routing checks the handshake and uses session identity before forwarding', async () => {
  const { env, lookups, forwarded, access } = instrument();
  const url = `${origin}/api/rooms/office/ws`;
  assert.equal((await routeRequest(new Request(url), env, context)).status, 426);
  assert.equal((await routeRequest(new Request(url, { headers: { Upgrade: 'websocket' } }), env, context)).status, 403);
  assert.equal(
    (await routeRequest(new Request(url, { headers: { Upgrade: 'websocket', Origin: origin } }), env, context)).status,
    400,
  );
  assert.equal(
    (await routeRequest(new Request(url, { headers: { ...handshake, Origin: origin } }), env, context)).status,
    401,
  );
  assert.equal(forwarded.length, 0);
  const response = await routeRequest(
    new Request(url, {
      headers: {
        ...handshake,
        Origin: origin,
        Cookie: `__Host-xbrain_session=${token}`,
        [TRUSTED_ROOM_IDENTITY]: 'forged',
      },
    }),
    env,
    context,
  );
  assert.equal(response.status, 202);
  assert.equal(access.assets, 0);
  assert.equal(forwarded.length, 1);
  assert.equal(forwarded[0].headers.has('Cookie'), false);
  const identity = JSON.parse(decodeURIComponent(forwarded[0].headers.get(TRUSTED_ROOM_IDENTITY) ?? ''));
  assert.equal(identity.user.id, 'employee:real');
  assert.deepEqual(identity.user.roles, ['employee']);
  assert.deepEqual([...new Set(lookups)], ['office']);
});
