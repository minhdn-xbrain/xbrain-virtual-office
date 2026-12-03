import { interactionPolicy } from './interactionPolicy';
import type { MiniGameId } from '../../../kernel/types/activity';
import type { OwnershipContext } from '../../../kernel/types/identity';
import type { InteractionRegistry } from './InteractionRegistry';

/**
 * Dependency-injected domain service interface for interaction action handlers.
 * Keeps action handler logic decoupled from Zustand/React/browser globals so
 * handlers are cleanly testable and future multiplayer-server compatible.
 */
export interface InteractionDomainServices {
  standFromChair: () => boolean;
  sitOnChair: (chairId: string) => boolean;
  placeHeldItemInSlot: (slotId: string) => boolean;
  pickUpFromSlot: (slotId: string) => boolean;
  useCoffeeMachine: () => boolean;
  toggleDeskLamp: (lampId: string) => void;
  openAnnouncements: () => void;
  openMeetingProjector: () => void;
  openGomoku: () => void;
  openArcadeGame: (gameId: MiniGameId) => void;
  collectHiddenObject: (hiddenObjectId: string) => void;
  openDeskEditor: (deskId?: string) => void;
  inspectDesk: (deskId: string) => void;
  selectCharacter: (npcId: string) => void;
  approachCharacter: (npcId: string) => boolean;
  interactWithPet: (petId: string, petNameVi: string) => void;
}

/**
 * Registers all V1 Virtual Office interaction action handlers into an InteractionRegistry.
 */
export function registerDefaultActionHandlers(
  registry: InteractionRegistry,
  services: InteractionDomainServices,
): void {
  const register = (
    actionId: Parameters<InteractionRegistry['registerActionHandler']>[0],
    handler: Parameters<InteractionRegistry['registerActionHandler']>[1],
  ) => {
    registry.registerActionHandler(actionId, (resolution, snapshot) => {
      const ownership: OwnershipContext | undefined = resolution.targetType === 'desk'
        ? {
            resourceType: 'desk',
            ownerId: snapshot.deskLayouts[resolution.targetId]?.ownerId ?? null,
          }
        : undefined;
      if (!interactionPolicy.permissionEvaluator.canPerformWorldAction(snapshot.sessionUser, resolution.actionId, ownership)) {
        const permission = interactionPolicy.getWorldActionPermission(resolution.actionId, ownership);
        return {
          ok: false,
          reasonVi: permission
            ? interactionPolicy.getPermissionDeniedReason(permission)
            : 'Bạn chưa được cấp quyền thực hiện hành động này.',
        };
      }
      return handler(resolution, snapshot);
    });
  };
  register('StandFromChair', () => {
    const ok = services.standFromChair();
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không thể đứng dậy lúc này' };
  });

  register('SitOnChair', (res) => {
    const chairId = res.metadata?.chairId ?? res.targetId;
    const ok = services.sitOnChair(chairId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Ghế đã có người' };
  });

  register('PlaceLaptop', (res) => {
    const ok = services.placeHeldItemInSlot(res.metadata?.slotId ?? res.targetId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không có ô trống tương thích' };
  });

  register('PlaceCoffee', (res) => {
    const ok = services.placeHeldItemInSlot(res.metadata?.slotId ?? res.targetId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không có ô trống tương thích' };
  });

  register('PickUpLaptop', (res) => {
    const ok = services.pickUpFromSlot(res.metadata?.slotId ?? res.targetId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Bạn đang cầm vật phẩm khác' };
  });

  register('PickUpCoffee', (res) => {
    const ok = services.pickUpFromSlot(res.metadata?.slotId ?? res.targetId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Bạn đang cầm vật phẩm khác' };
  });

  register('UseCoffeeMachine', () => {
    const ok = services.useCoffeeMachine();
    return ok ? { ok: true } : { ok: false, reasonVi: 'Bạn đang cầm vật phẩm khác' };
  });

  register('ToggleDeskLamp', (res) => {
    services.toggleDeskLamp(res.metadata?.lampId ?? res.targetId);
    return { ok: true };
  });

  register('OpenAnnouncementBoard', () => {
    services.openAnnouncements();
    return { ok: true };
  });

  register('OpenMeetingProjector', () => {
    services.openMeetingProjector();
    return { ok: true };
  });

  register('OpenGomokuGame', () => {
    services.openGomoku();
    return { ok: true };
  });

  register('OpenArcadeStation', (res) => {
    const gameId = res.metadata?.gameId ?? 'snake';
    services.openArcadeGame(gameId);
    return { ok: true };
  });

  register('CollectHiddenObject', (res) => {
    services.collectHiddenObject(res.targetId);
    return { ok: true };
  });

  register('OpenDeskEditor', (res) => {
    services.openDeskEditor(res.metadata?.deskId ?? res.targetId);
    return { ok: true };
  });

  register('InspectDesk', (res) => {
    services.inspectDesk(res.metadata?.deskId ?? res.targetId);
    return { ok: true };
  });

  register('SelectCharacter', (res) => {
    const npcId = res.metadata?.npcId ?? res.targetId.replace(/^npc:/, '');
    services.selectCharacter(npcId);
    return { ok: true };
  });

  register('ApproachCharacter', (res) => {
    const npcId = res.metadata?.npcId ?? res.targetId.replace(/^npc:/, '');
    const ok = services.approachCharacter(npcId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không thể tới gần đồng nghiệp này' };
  });

  register('PetInteract', (res) => {
    const petId = res.metadata?.petId ?? res.targetId.replace(/^pet:/, '');
    services.interactWithPet(petId, res.targetLabelVi);
    return { ok: true };
  });
}
