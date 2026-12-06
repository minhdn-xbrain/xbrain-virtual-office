import { interactionPolicy } from './interactionPolicy';
import { canPlaceItemInSlot } from '../interaction.ts';
import type { OwnershipContext } from '../../../kernel/types/identity';
import { itemBehaviorLabel, type ItemBehaviorValue } from '../../../kernel/types/itemBehavior';
import type { InteractionResolution, InteractionTarget, InteractionWorldSnapshot } from './interactionTypes';

/**
 * Priority tiers (lower number = higher priority):
 * 1: StandFromChair (when currently seated)
 * 2: PlaceLaptop / PlaceCoffee (when holding item near compatible empty snap slot)
 * 3: PickUpLaptop / PickUpCoffee / UseCoffeeMachine (when hands empty)
 * 4: Functional world objects (Placed items, Announcement board, Meeting projector, Gomoku, Hidden object, Arcade station)
 * 5: SitOnChair (nearest unoccupied chair)
 * 6: Secondary direct-click / desk & pet / NPC targets
 */
export const INTERACTION_PRIORITY = {
  STAND_FROM_CHAIR: 1,
  PLACE_ITEM: 2,
  PICKUP_OR_COFFEE: 3,
  FUNCTIONAL_OBJECT: 4,
  SIT_ON_CHAIR: 5,
  DESK_OR_PET: 6,
  SELECT_NPC: 7,
} as const;

function computeDist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Evaluates a single InteractionTarget against an immutable world snapshot.
 * Used for:
 * - World hover tooltips (including clear Vietnamese unavailable reasons)
 * - Direct click-to-interact validation
 * - Arrival revalidation after A* auto-approach completes
 * - Candidate generation for proximity contextual resolution
 */
function evaluateInteractionTargetWithoutAuthorization(
  target: InteractionTarget,
  snapshot: InteractionWorldSnapshot,
  behaviorId?: string,
  input?: ItemBehaviorValue,
): InteractionResolution | null {
  const distance = computeDist2D(snapshot.playerX, snapshot.playerZ, target.worldX, target.worldZ);

  switch (target.type) {
    case 'chair': {
      if (snapshot.sittingChairId === target.id) {
        return {
          targetId: target.id,
          targetType: 'chair',
          targetLabelVi: target.labelVi,
          actionId: 'StandFromChair',
          labelVi: 'Đứng dậy',
          hintVi: 'Nhấn E để đứng dậy',
          priority: INTERACTION_PRIORITY.STAND_FROM_CHAIR,
          distance,
          worldX: target.worldX,
          worldY: target.worldY,
          worldZ: target.worldZ,
          interactRadius: target.interactRadius,
          clickPolicy: 'immediate',
          available: true,
          metadata: target.metadata,
        };
      }

      const occupied = snapshot.occupiedChairIds.has(target.id);
      return {
        targetId: target.id,
        targetType: 'chair',
        targetLabelVi: target.labelVi,
        actionId: 'SitOnChair',
        labelVi: 'Ngồi xuống',
        hintVi: 'Nhấn E để ngồi',
        priority: INTERACTION_PRIORITY.SIT_ON_CHAIR,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: !occupied,
        unavailableReasonVi: occupied ? 'Ghế đã có người' : undefined,
        metadata: target.metadata,
      };
    }

    case 'snap-slot': {
      const slotDef = snapshot.snapSlots.find((s) => s.slotId === target.id);
      if (!slotDef) return null;
      const slotState = snapshot.snapSlotStates[target.id];

      if (snapshot.heldItem !== null) {
        const compatible = canPlaceItemInSlot(slotDef, slotState, snapshot.heldItem);
        const isLaptop = snapshot.heldItem === 'laptop';
        return {
          targetId: target.id,
          targetType: 'snap-slot',
          targetLabelVi: target.labelVi,
          actionId: isLaptop ? 'PlaceLaptop' : 'PlaceCoffee',
          labelVi: isLaptop ? 'Đặt laptop' : 'Đặt ly cà phê',
          hintVi: isLaptop ? 'Nhấn E để đặt laptop' : 'Nhấn E để đặt ly cà phê',
          priority: INTERACTION_PRIORITY.PLACE_ITEM,
          distance,
          worldX: target.worldX,
          worldY: target.worldY,
          worldZ: target.worldZ,
          interactRadius: target.interactRadius,
          clickPolicy: target.clickPolicy,
          available: compatible,
          unavailableReasonVi: compatible ? undefined : 'Không có ô trống tương thích',
          metadata: target.metadata,
        };
      }

      const itemInSlot = slotState?.currentItem ?? null;
      if (itemInSlot === 'laptop') {
        return {
          targetId: target.id,
          targetType: 'snap-slot',
          targetLabelVi: target.labelVi,
          actionId: 'PickUpLaptop',
          labelVi: 'Lấy laptop',
          hintVi: 'Nhấn E để lấy laptop',
          priority: INTERACTION_PRIORITY.PICKUP_OR_COFFEE,
          distance,
          worldX: target.worldX,
          worldY: target.worldY,
          worldZ: target.worldZ,
          interactRadius: target.interactRadius,
          clickPolicy: target.clickPolicy,
          available: true,
          metadata: target.metadata,
        };
      }
      if (itemInSlot === 'coffee') {
        return {
          targetId: target.id,
          targetType: 'snap-slot',
          targetLabelVi: target.labelVi,
          actionId: 'PickUpCoffee',
          labelVi: 'Lấy ly cà phê',
          hintVi: 'Nhấn E để lấy ly cà phê',
          priority: INTERACTION_PRIORITY.PICKUP_OR_COFFEE,
          distance,
          worldX: target.worldX,
          worldY: target.worldY,
          worldZ: target.worldZ,
          interactRadius: target.interactRadius,
          clickPolicy: target.clickPolicy,
          available: true,
          metadata: target.metadata,
        };
      }

      return {
        targetId: target.id,
        targetType: 'snap-slot',
        targetLabelVi: target.labelVi,
        actionId: 'PlaceCoffee',
        labelVi: 'Vị trí đặt đồ',
        hintVi: 'Không có vật phẩm để đặt hoặc lấy',
        priority: INTERACTION_PRIORITY.PICKUP_OR_COFFEE,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: false,
        unavailableReasonVi: 'Không có ô trống tương thích',
        metadata: target.metadata,
      };
    }

    case 'coffee-machine': {
      const handsEmpty = snapshot.heldItem === null;
      return {
        targetId: target.id,
        targetType: 'coffee-machine',
        targetLabelVi: target.labelVi,
        actionId: 'UseCoffeeMachine',
        labelVi: 'Pha ly cà phê',
        hintVi: 'Nhấn E để lấy cà phê',
        priority: INTERACTION_PRIORITY.PICKUP_OR_COFFEE,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: handsEmpty,
        unavailableReasonVi: handsEmpty ? undefined : 'Bạn đang cầm vật phẩm khác',
        metadata: target.metadata,
      };
    }

    case 'placed-item': {
      const item = target.metadata?.placedItem;
      const behavior = behaviorId ? item?.behaviors.find((entry) => entry.id === behaviorId) : item?.behaviors[0];
      if (!item || !behavior) return null;
      const labelVi = itemBehaviorLabel(behavior, item.instance.behaviors[behavior.id]);
      const ownerAllowed = item.ownerId ? item.ownerId === snapshot.playerId : !behavior.requirements?.ownerOnly;
      const dependency = behavior.requirements?.activeBehavior;
      const enabled = !dependency || item.instance.behaviors[dependency] === true;
      return {
        targetId: target.id,
        targetType: 'placed-item',
        targetLabelVi: target.labelVi,
        actionId: 'InteractWithItem',
        labelVi,
        hintVi: `Nhấn E để tương tác · ${target.labelVi}`,
        priority: INTERACTION_PRIORITY.FUNCTIONAL_OBJECT,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: ownerAllowed && enabled,
        unavailableReasonVi: !ownerAllowed
          ? 'Vật phẩm thuộc về đồng nghiệp'
          : !enabled
            ? 'Hãy bật thiết bị trước'
            : undefined,
        metadata: {
          ...target.metadata,
          behaviorRequest: {
            instanceId: item.instance.id,
            behaviorId: behavior.id,
            expectedVersion: item.instance.version,
            input,
          },
        },
      };
    }

    case 'announcement-board':
      return {
        targetId: target.id,
        targetType: 'announcement-board',
        targetLabelVi: target.labelVi,
        actionId: 'OpenAnnouncementBoard',
        labelVi: 'Xem thông báo',
        hintVi: 'Nhấn E để xem thông báo',
        priority: INTERACTION_PRIORITY.FUNCTIONAL_OBJECT,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: true,
        metadata: target.metadata,
      };

    case 'meeting-projector':
      return {
        targetId: target.id,
        targetType: 'meeting-projector',
        targetLabelVi: target.labelVi,
        actionId: 'OpenMeetingProjector',
        labelVi: 'Mở ghi chú phòng họp',
        hintVi: 'Nhấn E để mở ghi chú phòng họp',
        priority: INTERACTION_PRIORITY.FUNCTIONAL_OBJECT,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: true,
        metadata: target.metadata,
      };

    case 'gomoku-table':
      return {
        targetId: target.id,
        targetType: 'gomoku-table',
        targetLabelVi: target.labelVi,
        actionId: 'OpenGomokuGame',
        labelVi: 'Chơi Cờ Caro',
        hintVi: 'Nhấn E để chơi Cờ Caro',
        priority: INTERACTION_PRIORITY.FUNCTIONAL_OBJECT,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: true,
        metadata: target.metadata,
      };

    case 'arcade-station': {
      const gameId = target.metadata?.gameId ?? 'snake';
      const gameLabel = gameId === 'snake' ? 'Snake' : gameId === 'tetris' ? 'Tetris' : 'Lật Thẻ';
      return {
        targetId: target.id,
        targetType: 'arcade-station',
        targetLabelVi: target.labelVi,
        actionId: 'OpenArcadeStation',
        labelVi: `Chơi ${gameLabel}`,
        hintVi: `Nhấn E để chơi ${gameLabel} (A06)`,
        priority: INTERACTION_PRIORITY.FUNCTIONAL_OBJECT,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: true,
        metadata: target.metadata,
      };
    }

    case 'hidden-object': {
      const collected = snapshot.collectedHiddenObjectIds.has(target.id);
      const reward = target.metadata?.rewardOc ?? 15;
      return {
        targetId: target.id,
        targetType: 'hidden-object',
        targetLabelVi: target.labelVi,
        actionId: 'CollectHiddenObject',
        labelVi: `Nhặt ${target.labelVi} (+${reward} OC)`,
        hintVi: `Nhấn E để nhặt ${target.labelVi} (+${reward} OC)`,
        priority: INTERACTION_PRIORITY.FUNCTIONAL_OBJECT,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: !collected,
        unavailableReasonVi: collected ? 'Vật phẩm đã được thu thập' : undefined,
        metadata: target.metadata,
      };
    }

    case 'desk': {
      const claimable = Boolean(target.metadata?.isClaimableDesk);
      const layout = snapshot.deskLayouts[target.id];
      const ownership: OwnershipContext = {
        resourceType: 'desk',
        ownerId: layout?.ownerId ?? null,
      };
      const ownedByMe = ownership.ownerId === snapshot.playerId || snapshot.claimedDeskId === target.id;
      const canEdit = interactionPolicy.permissionEvaluator.canPerformWorldAction(
        snapshot.sessionUser,
        'OpenDeskEditor',
        ownership,
      );
      const canInspect = interactionPolicy.permissionEvaluator.hasPermission(snapshot.sessionUser, 'npc.view');
      const actionId = canEdit ? 'OpenDeskEditor' : 'InspectDesk';
      return {
        targetId: target.id,
        targetType: 'desk',
        targetLabelVi: target.labelVi,
        actionId,
        labelVi: canEdit ? (ownedByMe ? 'Trang trí Bàn của tôi' : 'Nhận bàn làm việc') : 'Xem thông tin bàn',
        hintVi: canEdit
          ? ownedByMe
            ? 'Nhấn E để trang trí Bàn của tôi'
            : 'Nhấn E để nhận bàn làm việc'
          : 'Nhấn để xem thông tin và chủ sở hữu bàn',
        priority: INTERACTION_PRIORITY.DESK_OR_PET,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: canEdit ? claimable || ownedByMe : canInspect,
        unavailableReasonVi:
          canEdit || canInspect ? undefined : interactionPolicy.getPermissionDeniedReason('npc.view'),
        metadata: target.metadata,
      };
    }

    case 'pet':
      return {
        targetId: target.id,
        targetType: 'pet',
        targetLabelVi: target.labelVi,
        actionId: 'PetInteract',
        labelVi: `Vuốt ve ${target.labelVi}`,
        hintVi: `Nhấn để vuốt ve ${target.labelVi}`,
        priority: INTERACTION_PRIORITY.DESK_OR_PET,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: target.clickPolicy,
        available: true,
        metadata: target.metadata,
      };

    case 'npc':
      return {
        targetId: target.id,
        targetType: 'npc',
        targetLabelVi: target.labelVi,
        actionId: 'SelectCharacter',
        labelVi: `Xem hồ sơ ${target.labelVi}`,
        hintVi: `Nhấn để tương tác với ${target.labelVi}`,
        priority: INTERACTION_PRIORITY.SELECT_NPC,
        distance,
        worldX: target.worldX,
        worldY: target.worldY,
        worldZ: target.worldZ,
        interactRadius: target.interactRadius,
        clickPolicy: 'select-only',
        available: true,
        metadata: target.metadata,
      };
  }
}

/** Permission-aware wrapper shared by hover, click, E-key, and post-approach revalidation. */
export function evaluateInteractionTarget(
  target: InteractionTarget,
  snapshot: InteractionWorldSnapshot,
  behaviorId?: string,
  input?: ItemBehaviorValue,
): InteractionResolution | null {
  const resolution = evaluateInteractionTargetWithoutAuthorization(target, snapshot, behaviorId, input);
  if (!resolution) return null;

  const ownership: OwnershipContext | undefined =
    target.type === 'desk'
      ? {
          resourceType: 'desk',
          ownerId: snapshot.deskLayouts[target.id]?.ownerId ?? null,
        }
      : undefined;
  if (
    interactionPolicy.permissionEvaluator.canPerformWorldAction(snapshot.sessionUser, resolution.actionId, ownership)
  ) {
    return resolution;
  }

  const permission = interactionPolicy.getWorldActionPermission(resolution.actionId, ownership);
  return {
    ...resolution,
    available: false,
    unavailableReasonVi: permission
      ? interactionPolicy.getPermissionDeniedReason(permission)
      : 'Bạn chưa được cấp quyền thực hiện hành động này.',
  };
}

/**
 * Pure deterministic resolver for the E-key & ContextActionPill.
 *
 * Strictly enforces the 6-level priority chain:
 * 1. Input locked -> null
 * 2. Seated -> StandFromChair
 * 3. Place compatible held item into nearest compatible empty snap slot
 * 4. Pick up placed item / Use coffee machine when hands are empty
 * 5. Functional objects (Desk lamp, Announcement board, Projector, Gomoku, Hidden object, Arcade station)
 * 6. Nearest unoccupied chair -> SitOnChair
 * (Plus fallback: player's own claimed desk OpenDeskEditor when no higher-priority/chair action is in range)
 *
 * Deterministic tie-breaking: priority asc -> available desc -> distance asc -> targetId asc.
 */
export function resolveWorldContextualInteraction(
  targets: readonly InteractionTarget[],
  snapshot: InteractionWorldSnapshot,
): InteractionResolution | null {
  // Level 1: Input lock
  if (snapshot.inputLocked) {
    return null;
  }

  // Level 2: Sitting state always resolves StandFromChair immediately
  if (snapshot.sittingChairId) {
    const chairTarget = targets.find((t) => t.id === snapshot.sittingChairId);
    return {
      targetId: snapshot.sittingChairId,
      targetType: 'chair',
      targetLabelVi: chairTarget?.labelVi ?? 'Ghế',
      actionId: 'StandFromChair',
      labelVi: 'Đứng dậy',
      hintVi: 'Nhấn E để đứng dậy',
      priority: INTERACTION_PRIORITY.STAND_FROM_CHAIR,
      distance: 0,
      worldX: chairTarget?.worldX ?? snapshot.playerX,
      worldY: chairTarget?.worldY ?? 0.5,
      worldZ: chairTarget?.worldZ ?? snapshot.playerZ,
      interactRadius: chairTarget?.interactRadius ?? 1.5,
      clickPolicy: 'immediate',
      available: true,
      metadata: chairTarget?.metadata,
    };
  }

  const candidates: InteractionResolution[] = [];

  for (const target of targets) {
    // NPCs are pointer-select targets, not proximity E-key overrides
    if (target.type === 'npc') continue;

    // Proximity E-key only auto-suggests OpenDeskEditor for the player's own claimed desk
    // (any claimable desk can still be clicked directly via world raycast!)
    if (target.type === 'desk' && target.id !== snapshot.claimedDeskId) {
      continue;
    }

    const res = evaluateInteractionTarget(target, snapshot);
    if (!res || !res.available) continue;
    if (res.distance > res.interactRadius) continue;

    candidates.push(res);
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (a.available !== b.available) return a.available ? -1 : 1;
    const distDiff = a.distance - b.distance;
    if (Math.abs(distDiff) > 1e-6) return distDiff;
    return a.targetId.localeCompare(b.targetId);
  });

  return candidates[0];
}
