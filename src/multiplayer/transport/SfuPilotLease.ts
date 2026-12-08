export type SfuPilotLease = { expiresAt: number; localDeadline: number };
export type SfuAdmission = SfuPilotLease | 'legacy';

const MAX_LEASE_MS = 60_000;
const MAX_VISUAL_BYTES = 512;

export function readSfuPilotLease(
  event: object,
  wallNow = Date.now(),
  monotonicNow = performance.now(),
): SfuPilotLease | undefined {
  const expiresAt = 'sfuExpiresAt' in event ? event.sfuExpiresAt : undefined;
  const leaseMs = 'sfuLeaseMs' in event ? event.sfuLeaseMs : undefined;
  if (typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) || expiresAt <= wallNow) return;
  if (typeof leaseMs !== 'number' || !Number.isInteger(leaseMs) || leaseMs <= 0 || leaseMs > MAX_LEASE_MS) return;
  return { expiresAt, localDeadline: monotonicNow + Math.min(expiresAt - wallNow, leaseMs) };
}

/** Only a current Worker explicitly configured for legacy SFU may omit pilot deadlines. */
export function readSfuAdmission(event: object): SfuAdmission | undefined {
  if ('sfuMode' in event)
    return event.sfuMode === 'legacy' && !('sfuExpiresAt' in event) && !('sfuLeaseMs' in event) ? 'legacy' : undefined;
  return readSfuPilotLease(event);
}

export function sfuPilotRemaining(
  lease: SfuPilotLease | undefined,
  wallNow = Date.now(),
  monotonicNow = performance.now(),
): number {
  return lease ? Math.max(0, Math.min(lease.expiresAt - wallNow, lease.localDeadline - monotonicNow)) : 0;
}

/** Scratch buffer is created only when the pilot actually sends a visual update. */
export class SfuVisualBytes {
  private readonly encoder = new TextEncoder();
  private readonly buffer = new Uint8Array(MAX_VISUAL_BYTES);

  fits(payload: string): boolean {
    return payload.length <= MAX_VISUAL_BYTES && this.encoder.encodeInto(payload, this.buffer).read === payload.length;
  }
}
