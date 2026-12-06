import { SnapshotInterpolation } from '@geckos.io/snapshot-interpolation';
import type { RoomTransform } from '../../../shared/multiplayer/types/world';

export class SnapshotInterpolationAdapter {
  private readonly streams = new Map<string, SnapshotInterpolation>();

  constructor(private readonly bufferMs: number) {}

  push(id: string, pose: RoomTransform, time: number): void {
    let stream = this.streams.get(id);
    if (!stream) {
      stream = new SnapshotInterpolation(null, { autoCorrectTimeOffset: false });
      stream.vault.setMaxSize(32);
      this.streams.set(id, stream);
    }
    const last = stream.vault.get();
    if (last && time <= last.time) return;
    const { x, y, z, rotationY, headYaw = 0, headPitch = 0, lookYaw = rotationY, lookPitch = 0 } = pose;
    stream.vault.add({
      id: String(time),
      time,
      state: [{ id, x, y, z, rotationY, headYaw, headPitch, lookYaw, lookPitch }],
    });
  }

  sample(id: string, now: number, bufferMs = this.bufferMs): Partial<RoomTransform> | undefined {
    const stream = this.streams.get(id);
    const latest = stream?.vault.get();
    if (!stream || !latest) return;
    const time = now - bufferMs;
    const pair = time < latest.time ? stream.vault.get(time) : undefined;
    const interpolated =
      pair?.older && pair.newer && pair.older !== pair.newer
        ? stream.interpolate(
            pair.newer,
            pair.older,
            time,
            'x y z rotationY(rad) headYaw(rad) headPitch lookYaw(rad) lookPitch',
          ).state
        : time < latest.time
          ? stream.vault.get(time, true)?.state
          : latest.state;
    const pose = Array.isArray(interpolated) ? interpolated[0] : undefined;
    if (pose) {
      return {
        x: Number(pose.x),
        y: Number(pose.y),
        z: Number(pose.z),
        rotationY: Number(pose.rotationY),
        headYaw: Number(pose.headYaw),
        headPitch: Number(pose.headPitch),
        lookYaw: Number(pose.lookYaw),
        lookPitch: Number(pose.lookPitch),
      };
    }
  }

  remove(id: string): void {
    this.streams.delete(id);
  }
  clear(): void {
    this.streams.clear();
  }
}
