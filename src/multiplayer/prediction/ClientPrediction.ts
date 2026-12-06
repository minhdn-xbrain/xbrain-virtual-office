import type { RoomTransform } from '../../../shared/multiplayer/types/world';

export class ClientPrediction {
  private readonly sent = new Map<number, RoomTransform>();
  private acknowledgedSequence = 0;
  private dx = 0;
  private dz = 0;

  constructor(private readonly threshold: number) {}

  record(sequence: number, transform: RoomTransform): void {
    this.sent.set(sequence, transform);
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
    if (corrected && error > this.threshold) {
      this.dx = dx;
      this.dz = dz;
    } else if (!corrected) {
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
    return { x, z };
  }

  reset(): void {
    this.sent.clear();
    this.acknowledgedSequence = 0;
    this.dx = this.dz = 0;
  }
}
