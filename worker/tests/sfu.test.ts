import assert from 'node:assert/strict';
import test from 'node:test';
import { SFU_CHANNEL, SFU_DELIVERY } from '../../shared/multiplayer/protocol/version';
import type { Env } from '../env';
import { SfuSessionAdapter } from '../realtime/sfu/SfuSessionAdapter';

test('SFU adapter negotiates and allocates publisher and subscriber channels with the same delivery policy', async (t) => {
  const endpoints: Array<{ path: string; method: string; payload?: object }> = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    endpoints.push({ path, method: init.method!, payload: init.body ? JSON.parse(init.body as string) : undefined });
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer fixture');
    if (path.endsWith('/sessions/new')) return Response.json({ sessionId: 'publisher' });
    if (path.endsWith('/establish'))
      return Response.json({
        sessionDescription: { type: 'offer', sdp: 'fixture-offer' },
        dataChannel: { id: 0 },
      });
    if (path.endsWith('/datachannels/new')) return Response.json({ dataChannels: [{ id: 2 }] });
    if (path.endsWith('/datachannels/close')) return Response.json({ dataChannels: [{ id: 2 }] });
    return Response.json({});
  });
  const adapter = new SfuSessionAdapter({
    REALTIME_SFU_ENABLED: 'true',
    REALTIME_SFU_APP_ID: 'app',
    REALTIME_SFU_APP_SECRET: 'fixture',
  } as Env);
  const { session, offer } = await adapter.start();
  assert.equal(offer, 'fixture-offer');
  await adapter.answer(session, 'fixture-answer');
  assert.equal(await adapter.allocate(session), 2);
  assert.equal(await adapter.allocate({ id: 'subscriber', stage: 'connected', subscriptions: {} }, session), 2);
  await adapter.close(session, [2]);
  assert.deepEqual(
    endpoints.map(({ method, path }) => [method, path]),
    [
      ['POST', '/v1/apps/app/sessions/new'],
      ['POST', '/v1/apps/app/sessions/publisher/datachannels/establish'],
      ['PUT', '/v1/apps/app/sessions/publisher/renegotiate'],
      ['POST', '/v1/apps/app/sessions/publisher/datachannels/new'],
      ['POST', '/v1/apps/app/sessions/subscriber/datachannels/new'],
      ['PUT', '/v1/apps/app/sessions/publisher/datachannels/close'],
    ],
  );
  assert.deepEqual(endpoints[3].payload, {
    dataChannels: [{ dataChannelName: SFU_CHANNEL, location: 'local', ...SFU_DELIVERY }],
  });
  assert.deepEqual(endpoints[4].payload, {
    dataChannels: [{ dataChannelName: SFU_CHANNEL, location: 'remote', sessionId: 'publisher', ...SFU_DELIVERY }],
  });
});
