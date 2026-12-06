import { CHECKPOINT_INTERVAL_MS, ROOM_PROTOCOL_VERSION } from '../../../shared/multiplayer/protocol/version';
import type { RoomTransform } from '../../../shared/multiplayer/types/world';
import type { MovementCheckpointPort, VisualStatePort } from '../../kernel/ports/MultiplayerTransportPort';
import type { NetworkProfile } from '../profiles/NetworkProfile';

const sameMotion = (a: RoomTransform | undefined, b: RoomTransform) =>
  a &&
  a.x === b.x &&
  a.y === b.y &&
  a.z === b.z &&
  a.rotationY === b.rotationY &&
  a.vx === b.vx &&
  a.vy === b.vy &&
  a.vz === b.vz &&
  a.headYaw === b.headYaw &&
  a.headPitch === b.headPitch &&
  a.lookYaw === b.lookYaw &&
  a.lookPitch === b.lookPitch &&
  a.animation === b.animation;

export class HybridTransport {
  private sequence = 0;
  private streamSequence = 0;
  private lastVisual?: RoomTransform;
  private lastCheckpoint?: RoomTransform;
  private nextCheckpoint = -Infinity;
  private nextVisual = -Infinity;

  constructor(
    private readonly reliable: MovementCheckpointPort,
    private readonly visual: VisualStatePort | undefined,
    private readonly profile: NetworkProfile,
  ) {}

  tick(transform: RoomTransform, epoch: string, hz: number, now = Date.now()): void {
    const usingSfu = hz > 0 && this.visual?.ready;
    const checkpointInterval = 1000 / (usingSfu ? this.profile.checkpointHz : this.profile.fallbackHz);
    if (!sameMotion(this.lastCheckpoint, transform) && now >= this.nextCheckpoint) {
      if (this.reliable.checkpoint(++this.sequence, transform)) {
        this.lastCheckpoint = transform;
        this.nextCheckpoint = nextDeadline(this.nextCheckpoint, now, checkpointInterval);
      }
    }
    if (usingSfu && !sameMotion(this.lastVisual, transform) && now >= this.nextVisual) {
      if (
        this.visual?.send({
          v: ROOM_PROTOCOL_VERSION,
          epoch,
          sequence: ++this.sequence,
          streamSequence: this.streamSequence + 1,
          at: now,
          transform,
        })
      ) {
        this.streamSequence++;
        this.lastVisual = transform;
        this.nextVisual = nextDeadline(this.nextVisual, now, 1000 / Math.min(hz, this.profile.visualHz));
      }
    }
  }

  reset(): void {
    this.sequence = this.streamSequence = 0;
    this.lastCheckpoint = undefined;
    this.lastVisual = undefined;
    this.nextCheckpoint = this.nextVisual = -Infinity;
  }

  invalidateCheckpoint(): void {
    this.lastCheckpoint = undefined;
  }
  retryCheckpoint(now: number): void {
    this.invalidateCheckpoint();
    this.nextCheckpoint = Math.max(this.nextCheckpoint, now + CHECKPOINT_INTERVAL_MS);
  }

  refreshVisual(): void {
    this.lastVisual = undefined;
  }
}

function nextDeadline(previous: number, now: number, interval: number): number {
  return previous < now - interval ? now + interval : Math.max(previous + interval, now + interval / 2);
}
