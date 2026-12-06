import type { RoomTransform } from '../../../shared/multiplayer/types/world';

interface PredictionCheckpoint {
  x: number;
  z: number;
  appliedX: number;
  appliedZ: number;
}

export class ClientPrediction {
  private readonly sent = new Map<number, PredictionCheckpoint>();
  private acknowledgedSequence = 0;
  private dx = 0;
  private dz = 0;
  private appliedX = 0;
  private appliedZ = 0;

  constructor(private readonly threshold: number) {}

  record(sequence: number, transform: RoomTransform): void {
    const { x, z } = transform;
    this.sent.set(sequence, { x, z, appliedX: this.appliedX, appliedZ: this.appliedZ });
    if (this.sent.size > 16) this.sent.delete(this.sent.keys().next().value!);
  }

  acknowledge(sequence: number, authority: RoomTransform, corrected: boolean, retry = false): number | undefined {
    const predicted = this.sent.get(sequence);
    if (!predicted || sequence <= this.acknowledgedSequence) return;
    this.acknowledgedSequence = sequence;
    for (const key of this.sent.keys()) if (key <= sequence) this.sent.delete(key);
    if (retry) return 0;
    const dx = authority.x - predicted.x;
    const dz = authority.z - predicted.z;
    const error = Math.hypot(dx, dz);
    // Later replies can refer to checkpoints sent before an earlier correction
    // changed the current pose. Only apply the correction still outstanding.
    const remainingX = dx - (this.appliedX - predicted.appliedX);
    const remainingZ = dz - (this.appliedZ - predicted.appliedZ);
    // Uncorrected ACKs can also ignore a stale seated checkpoint. Do not treat
    // an uncorrected but divergent authoritative pose as a movement correction.
    if ((corrected || error <= this.threshold) && Math.hypot(remainingX, remainingZ) > this.threshold) {
      this.dx = remainingX;
      this.dz = remainingZ;
    } else {
      this.dx = this.dz = 0;
    }
    return error;
  }

  consume(dt: number): { x: number; z: number } | undefined {
    if (Math.hypot(this.dx, this.dz) < 0.002) return;
    const step = Math.hypot(this.dx, this.dz) >= 2 ? 1 : 1 - Math.exp(-Math.max(0, dt) * 14);
    const x = this.dx * step;
    const z = this.dz * step;
    this.dx -= x;
    this.dz -= z;
    this.appliedX += x;
    this.appliedZ += z;
    return { x, z };
  }

  reset(): void {
    this.sent.clear();
    this.acknowledgedSequence = 0;
    this.dx = this.dz = 0;
    this.appliedX = this.appliedZ = 0;
  }
}
