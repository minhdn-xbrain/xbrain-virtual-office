import { SnapshotInterpolation } from '@geckos.io/snapshot-interpolation';
import type { RoomTransform } from '../../../shared/multiplayer/types/world';

export type InterpolationObservation = { seq: number; arrivedAt: number };

export class SnapshotInterpolationAdapter {
  private readonly streams = new Map<string, SnapshotInterpolation>();

  constructor(private readonly bufferMs: number) {}

  push(id: string, pose: RoomTransform, time: number, observation?: InterpolationObservation): void {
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
      state: [
        {
          id,
          x,
          y,
          z,
          rotationY,
          headYaw,
          headPitch,
          lookYaw,
          lookPitch,
          ...(observation && { seq: observation.seq, receivedMs: observation.arrivedAt }),
        },
      ],
    });
  }

  sample(
    id: string,
    now: number,
    bufferMs = this.bufferMs,
    observation?: InterpolationObservation,
  ): Partial<RoomTransform> | undefined {
    const stream = this.streams.get(id);
    const latest = stream?.vault.get();
    if (!stream || !latest) return;
    const time = now - bufferMs;
    const pair = time < latest.time ? stream.vault.get(time) : undefined;
    const blend = pair?.older && pair.newer && pair.older !== pair.newer ? pair : undefined;
    const selected = blend?.newer ?? (time < latest.time ? stream.vault.get(time, true) : latest);
    const interpolated =
      blend?.newer && blend.older
        ? stream.interpolate(
            blend.newer,
            blend.older,
            time,
            'x y z rotationY(rad) headYaw(rad) headPitch lookYaw(rad) lookPitch',
          ).state
        : selected?.state;
    if (observation && selected && Array.isArray(selected.state)) {
      const { seq, receivedMs } = selected.state[0] ?? {};
      if (typeof seq === 'number' && typeof receivedMs === 'number') {
        observation.seq = seq;
        observation.arrivedAt = receivedMs;
      }
    }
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
