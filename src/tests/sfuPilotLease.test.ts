import assert from 'node:assert/strict';
import test from 'node:test';
import { ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';
import type { VisualPacket } from '../../shared/multiplayer/types/world';
import { CloudflareSfuTransport } from '../multiplayer/transport/CloudflareSfuTransport';
import {
  readSfuAdmission,
  readSfuPilotLease,
  sfuPilotRemaining,
  SfuVisualBytes,
} from '../multiplayer/transport/SfuPilotLease';

test('SFU pilot needs both a future UTC expiry and a bounded arrival-relative monotonic lease', () => {
  assert.equal(readSfuPilotLease({ sfuLeaseMs: 10_000 }, 1000, 100), undefined);
  assert.equal(readSfuPilotLease({ sfuExpiresAt: 50_000 }, 1000, 100), undefined);
  assert.equal(readSfuPilotLease({ sfuExpiresAt: 50_000, sfuLeaseMs: 60_001 }, 1000, 100), undefined);
  assert.equal(readSfuPilotLease({ sfuExpiresAt: 1000, sfuLeaseMs: 10_000 }, 1000, 100), undefined);
  const lease = readSfuPilotLease({ sfuExpiresAt: 9000, sfuLeaseMs: 5000 }, 1000, 100);
  assert.deepEqual(lease, { expiresAt: 9000, localDeadline: 5100 });
  assert.equal(sfuPilotRemaining(lease, 2000, 1500), 3600);
  assert.equal(sfuPilotRemaining(lease, 9000, 1500), 0);
  assert.equal(sfuPilotRemaining(lease, 1, 5100), 0); // Wall-clock rollback cannot extend the lease.
});

test('legacy SFU requires the explicit current Worker marker without a conflicting lease', () => {
  assert.equal(readSfuAdmission({}), undefined);
  assert.equal(readSfuAdmission({ sfuMode: 'legacy' }), 'legacy');
  assert.equal(readSfuAdmission({ sfuMode: 'legacy', sfuLeaseMs: 10_000 }), undefined);
  assert.equal(readSfuAdmission({ sfuMode: 'legacy', sfuExpiresAt: Date.now() + 1000 }), undefined);
  assert.equal(
    readSfuAdmission({ sfuMode: 'anything-else', sfuLeaseMs: 1, sfuExpiresAt: Date.now() + 1000 }),
    undefined,
  );
});

test('SFU visual sender allows <=512 UTF-8 bytes, no send on absent/expired lease or oversized packet', () => {
  const limiter = new SfuVisualBytes();
  assert.equal(limiter.fits('x'.repeat(512)), true);
  assert.equal(limiter.fits('x'.repeat(513)), false);
  assert.equal(limiter.fits('🙂'.repeat(128)), true);
  assert.equal(limiter.fits('🙂'.repeat(128) + 'a'), false);

  const events: string[] = [];
  const sent: string[] = [];
  const transport = new CloudflareSfuTransport(
    async () => {
      throw new Error('no SFU provider in test');
    },
    () => {},
    () => {},
    (kind) => events.push(kind),
  );
  const setupChannel = () =>
    Object.assign(transport, {
      channel: { readyState: 'open', bufferedAmount: 0, send: (data: string) => sent.push(data) },
    });
  const normal: VisualPacket = {
    v: ROOM_PROTOCOL_VERSION,
    epoch: 'A'.repeat(80),
    sequence: 999999,
    streamSequence: 999999,
    at: 1_790_000_000_000,
    transform: {
      x: -5467.345,
      y: 0.1,
      z: 2345.678,
      rotationY: Math.PI,
      vx: -4.4,
      vy: 0,
      vz: 4.4,
      headYaw: -0.12,
      headPitch: 0.12,
      lookYaw: Math.PI,
      lookPitch: -0.1234,
      animation: 'run',
    },
  };

  try {
    transport.start(20);
    setupChannel();
    assert.equal(transport.send(normal), false);
    const lease = readSfuPilotLease({ sfuExpiresAt: Date.now() + 1000, sfuLeaseMs: 1000 });
    assert.ok(lease);
    transport.start(20, lease);
    setupChannel();
    assert.equal(transport.send(normal), true);
    assert.ok(Buffer.byteLength(sent[0], 'utf8') <= 512);
    const oversized = { ...normal, epoch: '🙂'.repeat(120) };
    assert.equal(transport.send(oversized), false);
    assert.equal(sent.length, 1);
    assert.ok(events.includes('oversizeDropped'));
    lease.localDeadline = 0;
    assert.equal(transport.send(normal), false);
    assert.equal(transport.ready, false);
    assert.ok(events.includes('lease-expired'));
    transport.start(20, 'legacy');
    setupChannel();
    assert.equal(transport.send(oversized), true); // The 512 B cap is only for the bounded pilot.
    assert.equal(sent.length, 2);
  } finally {
    transport.close();
  }
});
