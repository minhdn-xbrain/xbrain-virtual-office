import type { OfficeMapData } from '../../types/worldTypes';
import { officeNavigationAdapter, type NavigationAdapter, type NavPoint } from './navigationAdapter';

export type MovementMode = 'idle' | 'walk-to-point' | 'approach-target';

export type MovementCancelReason =
  'manual-input' | 'new-route' | 'modal-open' | 'chat-open' | 'teleport' | 'zone-change' | 'sit' | 'explicit';

export interface MovementStateSnapshot {
  mode: MovementMode;
  active: boolean;
  path: readonly NavPoint[];
  destination: NavPoint | null;
  targetId: string | null;
  faceX: number | null;
  faceZ: number | null;
  destinationStartedAtMs: number;
}

export interface MovementStepResult {
  moving: boolean;
  dirX: number;
  dirZ: number;
  facingYaw: number;
  arrived: boolean;
  arrivedTargetId: string | null;
  arrivedMode: MovementMode;
  finalFaceYaw: number | null;
}

/**
 * Unified Movement Coordinator owning BOTH:
 * - Click-to-Walk on walkable office floor
 * - Auto-Approach for clicked objects & NPCs
 *
 * Pure class (zero React/Three imports) with deterministic cancellation & arrival callbacks.
 */
export class MovementCoordinator {
  private readonly nav: NavigationAdapter;
  private mode: MovementMode = 'idle';
  private path: NavPoint[] = [];
  private destination: NavPoint | null = null;
  private targetId: string | null = null;
  private faceX: number | null = null;
  private faceZ: number | null = null;
  private destinationStartedAtMs = 0;

  private cancelListeners = new Set<(reason: MovementCancelReason) => void>();
  private arrivalListeners = new Set<(info: { mode: MovementMode; targetId: string | null }) => void>();

  constructor(nav: NavigationAdapter = officeNavigationAdapter) {
    this.nav = nav;
  }

  public getState(): MovementStateSnapshot {
    return {
      mode: this.mode,
      active: this.mode !== 'idle' && this.path.length > 0,
      path: this.path,
      destination: this.destination,
      targetId: this.targetId,
      faceX: this.faceX,
      faceZ: this.faceZ,
      destinationStartedAtMs: this.destinationStartedAtMs,
    };
  }

  public isActive(): boolean {
    return this.mode !== 'idle' && this.path.length > 0;
  }

  public onCancel(listener: (reason: MovementCancelReason) => void): () => void {
    this.cancelListeners.add(listener);
    return () => this.cancelListeners.delete(listener);
  }

  public onArrival(listener: (info: { mode: MovementMode; targetId: string | null }) => void): () => void {
    this.arrivalListeners.add(listener);
    return () => this.arrivalListeners.delete(listener);
  }

  /**
   * Starts a Click-to-Walk route to a world floor coordinate, replacing any prior route.
   */
  public walkToFloorPoint(
    fromX: number,
    fromZ: number,
    targetX: number,
    targetZ: number,
    map: OfficeMapData,
    nowMs = Date.now(),
  ): { ok: boolean; usedFallback: boolean; destination: NavPoint | null } {
    if (this.isActive()) {
      this.cancel('new-route');
    }

    const plan = this.nav.planFloorWalk(fromX, fromZ, targetX, targetZ, map);
    if (!plan.ok || plan.path.length === 0 || !plan.destination) {
      return { ok: false, usedFallback: plan.usedFallback, destination: null };
    }

    this.mode = 'walk-to-point';
    this.path = [...plan.path];
    this.destination = { ...plan.destination };
    this.targetId = null;
    this.faceX = null;
    this.faceZ = null;
    this.destinationStartedAtMs = nowMs;

    return { ok: true, usedFallback: plan.usedFallback, destination: this.destination };
  }

  /**
   * Starts an Auto-Approach route to a world object or NPC.
   */
  public approachTarget(
    fromX: number,
    fromZ: number,
    targetId: string,
    targetX: number,
    targetZ: number,
    map: OfficeMapData,
    nowMs = Date.now(),
    walkToTarget = false,
  ): { ok: boolean; destination: NavPoint | null } {
    if (this.isActive()) {
      this.cancel('new-route');
    }

    const plan = walkToTarget
      ? this.nav.planFloorWalk(fromX, fromZ, targetX, targetZ, map)
      : this.nav.planTargetApproach(fromX, fromZ, targetX, targetZ, map);
    if (!plan.ok || plan.path.length === 0 || !plan.destination) {
      return { ok: false, destination: null };
    }

    this.mode = 'approach-target';
    this.path = [...plan.path];
    this.destination = { ...plan.destination };
    this.targetId = targetId;
    this.faceX = targetX;
    this.faceZ = targetZ;
    this.destinationStartedAtMs = nowMs;

    return { ok: true, destination: this.destination };
  }

  /**
   * Cancels any active route cleanly and notifies listeners.
   */
  public cancel(reason: MovementCancelReason = 'explicit'): void {
    const wasActive = this.mode !== 'idle';
    this.mode = 'idle';
    this.path = [];
    this.destination = null;
    this.targetId = null;
    this.faceX = null;
    this.faceZ = null;
    if (wasActive) {
      for (const listener of this.cancelListeners) {
        listener(reason);
      }
    }
  }

  /**
   * Advances waypoint following given the player's current world position.
   */
  public step(currentX: number, currentZ: number, arrivalThreshold = 0.28): MovementStepResult {
    if (this.mode === 'idle' || this.path.length === 0) {
      return {
        moving: false,
        dirX: 0,
        dirZ: 0,
        facingYaw: 0,
        arrived: false,
        arrivedTargetId: null,
        arrivedMode: 'idle',
        finalFaceYaw: null,
      };
    }

    while (this.path.length > 0) {
      const nextWp = this.path[0];
      const dx = nextWp.x - currentX;
      const dz = nextWp.z - currentZ;
      const dist = Math.hypot(dx, dz);

      if (dist <= arrivalThreshold) {
        this.path.shift();
        if (this.path.length === 0) {
          const arrivedMode = this.mode;
          const arrivedTargetId = this.targetId;
          let finalFaceYaw: number | null = null;
          if (this.faceX !== null && this.faceZ !== null) {
            const fdx = this.faceX - currentX;
            const fdz = this.faceZ - currentZ;
            if (Math.hypot(fdx, fdz) > 0.05) {
              finalFaceYaw = Math.atan2(fdx, fdz);
            }
          }

          this.mode = 'idle';
          this.destination = null;
          this.targetId = null;
          this.faceX = null;
          this.faceZ = null;

          for (const listener of this.arrivalListeners) {
            listener({ mode: arrivedMode, targetId: arrivedTargetId });
          }

          return {
            moving: false,
            dirX: 0,
            dirZ: 0,
            facingYaw: finalFaceYaw ?? 0,
            arrived: true,
            arrivedTargetId,
            arrivedMode,
            finalFaceYaw,
          };
        }
        continue;
      }

      const dirX = dx / dist;
      const dirZ = dz / dist;
      return {
        moving: true,
        dirX,
        dirZ,
        facingYaw: Math.atan2(dirX, dirZ),
        arrived: false,
        arrivedTargetId: null,
        arrivedMode: this.mode,
        finalFaceYaw: null,
      };
    }

    return {
      moving: false,
      dirX: 0,
      dirZ: 0,
      facingYaw: 0,
      arrived: false,
      arrivedTargetId: null,
      arrivedMode: 'idle',
      finalFaceYaw: null,
    };
  }
}

export const movementCoordinator = new MovementCoordinator();
