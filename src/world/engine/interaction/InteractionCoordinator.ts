import type { ItemBehaviorValue } from '../../../kernel/types/itemBehavior';
import type { OfficeMapData } from '../../types/worldTypes';
import type { MovementCoordinator } from '../movement/MovementCoordinator';
import type { InteractionRegistry } from './InteractionRegistry';
import { evaluateInteractionTarget, resolveWorldContextualInteraction } from './interactionResolver';
import type {
  InteractionCoordinatorPhase,
  InteractionExecutionOutcome,
  InteractionResolution,
  InteractionWorldSnapshot,
} from './interactionTypes';

export interface InteractionCoordinatorState {
  phase: InteractionCoordinatorPhase;
  pendingTargetId: string | null;
  lastErrorVi: string | null;
}

/**
 * Coordinates the complete lifecycle of world interactions from:
 * - Keyboard E
 * - ContextActionPill click
 * - 3D World raycast click
 *
 * Enforces explicit state machine:
 *   idle -> target-selected -> approaching -> target-revalidated -> executing -> completed | failed
 *
 * Guarantees:
 * - Duplicate execution prevention
 * - Post-arrival revalidation against fresh world state
 * - Clean cancellation on movement override, modal/chat open, or teleport
 */
export class InteractionCoordinator {
  private readonly registry: InteractionRegistry;
  private readonly movement: MovementCoordinator;
  private phase: InteractionCoordinatorPhase = 'idle';
  private pendingTargetId: string | null = null;
  private pendingBehavior?: { behaviorId: string; input?: ItemBehaviorValue };
  private lastErrorVi: string | null = null;
  private isExecuting = false;
  private readonly pending = new Map<string, InteractionExecutionOutcome>();
  private generation = 0;
  private listeners = new Set<(state: InteractionCoordinatorState) => void>();

  constructor(
    registry: InteractionRegistry,
    movement: MovementCoordinator,
    private readonly notifyFailure?: (reason: string) => void,
  ) {
    this.registry = registry;
    this.movement = movement;

    // Cancel pending interaction whenever movement is cancelled by manual input / new route / modal / teleport
    this.movement.onCancel((reason) => {
      if (this.pendingTargetId !== null && reason !== 'new-route') {
        this.pendingTargetId = null;
        this.setPhase('idle', null);
      }
    });
  }

  public getState(): InteractionCoordinatorState {
    return {
      phase: this.phase,
      pendingTargetId: this.pendingTargetId,
      lastErrorVi: this.lastErrorVi,
    };
  }

  public isPending(targetId: string | undefined): boolean {
    return [...this.pending.values()].some((operation) => operation.targetId === targetId);
  }

  public subscribe(listener: (state: InteractionCoordinatorState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public reset(): void {
    this.generation++;
    this.pending.clear();
    this.cancel();
  }

  public cancel(reasonVi?: string): void {
    this.pendingTargetId = null;
    this.movement.cancel('explicit');
    this.setPhase('idle', reasonVi ?? null);
  }

  /**
   * Entry point shared identically by keyboard `E` and `ContextActionPill` click.
   */
  public triggerContextual(snapshot: InteractionWorldSnapshot): InteractionExecutionOutcome {
    if (snapshot.inputLocked) {
      return { ok: false, phase: 'failed', reasonVi: 'Giao diện đang khóa tương tác thế giới' };
    }
    if (this.isExecuting) {
      return { ok: false, phase: 'executing', reasonVi: 'Đang xử lý tương tác trước đó' };
    }

    const resolved = resolveWorldContextualInteraction(this.registry.getAllTargets(), snapshot);
    if (!resolved) {
      return { ok: false, phase: 'idle' };
    }

    return this.executeResolved(resolved, snapshot);
  }

  /**
   * Entry point for 3D World raycast click on any registered target.
   * Executes immediately if in range or select-only; otherwise starts A* auto-approach
   * and revalidates upon arrival.
   */
  public interactWithTarget(
    targetId: string,
    snapshot: InteractionWorldSnapshot,
    map: OfficeMapData,
    standUpBeforeApproach?: () => void,
    choice?: { behaviorId: string; input?: ItemBehaviorValue },
  ): InteractionExecutionOutcome {
    if (snapshot.inputLocked) {
      return { ok: false, phase: 'failed', reasonVi: 'Giao diện đang khóa tương tác thế giới' };
    }
    if (this.isExecuting) {
      return { ok: false, phase: 'executing', reasonVi: 'Đang xử lý tương tác trước đó' };
    }

    const target = this.registry.getTarget(targetId);
    if (!target) {
      this.setPhase('failed', 'Đối tượng không còn tồn tại');
      return { ok: false, phase: 'failed', targetId, reasonVi: 'Đối tượng không còn tồn tại' };
    }

    this.setPhase('target-selected', null);
    const resolution = evaluateInteractionTarget(target, snapshot, choice?.behaviorId, choice?.input);
    if (!resolution) {
      this.setPhase('failed', 'Không thể tương tác với đối tượng này');
      return {
        ok: false,
        phase: 'failed',
        targetId,
        reasonVi: 'Không thể tương tác với đối tượng này',
      };
    }

    if (!resolution.available) {
      const reason = resolution.unavailableReasonVi ?? 'Hành động hiện không khả dụng';
      this.setPhase('failed', reason);
      return {
        ok: false,
        phase: 'failed',
        actionId: resolution.actionId,
        targetId,
        reasonVi: reason,
      };
    }

    // Immediate execution if select-only, immediate policy, or already within interactRadius
    if (
      resolution.clickPolicy === 'select-only' ||
      resolution.clickPolicy === 'immediate' ||
      resolution.distance <= resolution.interactRadius
    ) {
      this.pendingTargetId = null;
      return this.executeResolved(resolution, snapshot);
    }

    // Out of range -> stand up first if seated, then A* auto-approach
    if (snapshot.sittingChairId && standUpBeforeApproach) {
      standUpBeforeApproach();
    }

    const navRes = this.movement.approachTarget(
      snapshot.playerX,
      snapshot.playerZ,
      targetId,
      resolution.worldX,
      resolution.worldZ,
      map,
      undefined,
      resolution.targetType === 'hidden-object',
    );

    if (!navRes.ok) {
      this.pendingTargetId = null;
      const reason = 'Không tìm thấy đường đi an toàn tới vị trí này';
      this.setPhase('failed', reason);
      return {
        ok: false,
        phase: 'failed',
        actionId: resolution.actionId,
        targetId,
        reasonVi: reason,
      };
    }

    this.pendingTargetId = targetId;
    this.pendingBehavior = choice;
    this.setPhase('approaching', null);
    return {
      ok: true,
      phase: 'approaching',
      actionId: resolution.actionId,
      targetId,
    };
  }

  /**
   * Called by PlayerController when MovementCoordinator finishes an auto-approach route.
   * Revalidates the target against fresh live world state before executing.
   */
  public handleApproachArrival(
    arrivedTargetId: string | null,
    freshSnapshot: InteractionWorldSnapshot,
  ): InteractionExecutionOutcome {
    const targetId = this.pendingTargetId;
    if (targetId !== arrivedTargetId) return { ok: false, phase: 'idle' };
    this.pendingTargetId = null;

    if (!targetId) {
      this.setPhase('idle', null);
      return { ok: false, phase: 'idle' };
    }

    if (freshSnapshot.inputLocked) {
      this.setPhase('idle', null);
      return { ok: false, phase: 'idle', targetId };
    }

    const target = this.registry.getTarget(targetId);
    if (!target) {
      const reason = 'Mục tiêu không còn tồn tại';
      this.setPhase('failed', reason);
      return { ok: false, phase: 'failed', targetId, reasonVi: reason };
    }

    const choice = this.pendingBehavior;
    this.pendingBehavior = undefined;
    const revalidated = evaluateInteractionTarget(target, freshSnapshot, choice?.behaviorId, choice?.input);
    if (!revalidated || !revalidated.available) {
      const reason = revalidated?.unavailableReasonVi ?? 'Hành động không còn khả dụng';
      this.setPhase('failed', reason);
      return {
        ok: false,
        phase: 'failed',
        actionId: revalidated?.actionId,
        targetId,
        reasonVi: reason,
      };
    }

    // Allow modest arrival tolerance because approach points stand beside furniture colliders
    const maxArrivalDist =
      revalidated.targetType === 'hidden-object'
        ? revalidated.interactRadius
        : Math.max(revalidated.interactRadius + 0.65, 2.25);
    if (revalidated.distance > maxArrivalDist) {
      const reason = 'Chưa tới đủ gần để tương tác';
      this.setPhase('failed', reason);
      return {
        ok: false,
        phase: 'failed',
        actionId: revalidated.actionId,
        targetId,
        reasonVi: reason,
      };
    }

    this.setPhase('target-revalidated', null);
    return this.executeResolved(revalidated, freshSnapshot);
  }

  private executeResolved(
    resolution: InteractionResolution,
    snapshot: InteractionWorldSnapshot,
  ): InteractionExecutionOutcome {
    const handler = this.registry.getActionHandler(resolution.actionId);
    if (!handler) {
      const reason = `Chưa đăng ký bộ xử lý cho hành động ${resolution.actionId}`;
      this.setPhase('failed', reason);
      return {
        ok: false,
        phase: 'failed',
        actionId: resolution.actionId,
        targetId: resolution.targetId,
        reasonVi: reason,
      };
    }

    const { actionId, targetId } = resolution;
    const key = JSON.stringify([snapshot.playerId, actionId, targetId]);
    const previous = this.pending.get(key);
    if (previous) return previous;
    const interactionId = crypto.randomUUID();
    const identity = { interactionId, actionId, targetId };
    const generation = this.generation;

    this.isExecuting = true;
    this.setPhase('executing', null);
    try {
      const result = handler(resolution, snapshot, interactionId);
      if (result instanceof Promise) {
        const completion = result
          .then(
            (answer) => this.finishAsync(generation, identity, answer),
            () => this.finishAsync(generation, identity, { ok: false }),
          )
          .finally(() => {
            if (this.pending.get(key)?.interactionId === interactionId) {
              this.pending.delete(key);
              this.setPhase(this.pending.size ? 'pending' : 'idle', this.lastErrorVi);
            }
          });
        const outcome: InteractionExecutionOutcome = { ...identity, ok: false, phase: 'pending', completion };
        this.pending.set(key, outcome);
        this.setPhase('pending', null);
        return outcome;
      }
      if (result?.ok === false) {
        const reason = result.reasonVi ?? 'Không thể thực hiện hành động';
        this.setPhase('failed', reason);
        return { ...identity, ok: false, phase: 'failed', reasonVi: reason };
      }
      this.setPhase('completed', null);
      this.phase = 'idle';
      return { ...identity, ok: true, phase: 'completed' };
    } finally {
      this.isExecuting = false;
    }
  }

  private finishAsync(
    generation: number,
    identity: Pick<InteractionExecutionOutcome, 'interactionId' | 'actionId' | 'targetId'>,
    answer: import('./interactionTypes').InteractionActionResult | void,
  ): InteractionExecutionOutcome {
    if (generation !== this.generation) return { ...identity, ok: false, phase: 'idle' };
    const ok = answer?.ok !== false;
    const reasonVi = ok ? undefined : (answer?.reasonVi ?? 'Không thể thực hiện hành động');
    this.setPhase(ok ? 'committed' : 'rejected', reasonVi ?? null);
    if (reasonVi && !answer?.notified) this.notifyFailure?.(reasonVi);
    this.setPhase('completed', reasonVi ?? null);
    this.phase = 'idle';
    return { ...identity, ok, phase: ok ? 'completed' : 'failed', reasonVi };
  }

  private setPhase(phase: InteractionCoordinatorPhase, errorVi: string | null): void {
    this.phase = phase;
    this.lastErrorVi = errorVi;
    const snap = this.getState();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
