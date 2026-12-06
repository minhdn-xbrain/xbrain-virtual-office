import type { ItemBehaviorRequest } from '../../../kernel/types/itemBehavior';
import type { InteractionActionResult } from './interactionTypes';
import { interactionPolicy } from './interactionPolicy';
import type { MiniGameId } from '../../../kernel/types/activity';
import type { OwnershipContext } from '../../../kernel/types/identity';
import type { InteractionRegistry } from './InteractionRegistry';

/**
 * Dependency-injected domain service interface for interaction action handlers.
 * Keeps action handler logic decoupled from Zustand/React/browser globals so
 * handlers are cleanly testable and future multiplayer-server compatible.
 */
type ActionOutcome = boolean | void | Promise<boolean | void>;

function outcome(result: ActionOutcome, reasonVi: string): InteractionActionResult | Promise<InteractionActionResult> {
  const resolve = (ok: boolean | void): InteractionActionResult =>
    ok === false ? { ok: false, reasonVi } : { ok: true };
  return result instanceof Promise ? result.then(resolve) : resolve(result);
}

export interface InteractionDomainServices {
  standFromChair: () => boolean;
  sitOnChair: (chairId: string, interactionId: string) => ActionOutcome;
  placeHeldItemInSlot: (slotId: string, interactionId: string) => ActionOutcome;
  pickUpFromSlot: (slotId: string, interactionId: string) => ActionOutcome;
  useCoffeeMachine: (interactionId: string) => ActionOutcome;
  interactWithItem: (request: ItemBehaviorRequest, interactionId: string) => Promise<InteractionActionResult>;
  openAnnouncements: () => void;
  openMeetingProjector: () => void;
  openGomoku: () => void;
  openArcadeGame: (gameId: MiniGameId) => void;
  collectHiddenObject: (
    hiddenObjectId: string,
    interactionId: string,
  ) => InteractionActionResult | void | Promise<InteractionActionResult>;
  openDeskEditor: (deskId?: string) => void;
  inspectDesk: (deskId: string) => void;
  selectCharacter: (npcId: string) => void;
  approachCharacter: (npcId: string) => boolean;
  interactWithPet: (petId: string, petNameVi: string) => InteractionActionResult;
}

/**
 * Registers the XBrain Office interaction action handlers into an InteractionRegistry.
 */
export function registerDefaultActionHandlers(
  registry: InteractionRegistry,
  services: InteractionDomainServices,
): void {
  const register = (
    actionId: Parameters<InteractionRegistry['registerActionHandler']>[0],
    handler: Parameters<InteractionRegistry['registerActionHandler']>[1],
  ) => {
    registry.registerActionHandler(actionId, (resolution, snapshot, interactionId) => {
      const ownership: OwnershipContext | undefined =
        resolution.targetType === 'desk'
          ? {
              resourceType: 'desk',
              ownerId: snapshot.deskLayouts[resolution.targetId]?.ownerId ?? null,
            }
          : undefined;
      if (
        !interactionPolicy.permissionEvaluator.canPerformWorldAction(
          snapshot.sessionUser,
          resolution.actionId,
          ownership,
        )
      ) {
        const permission = interactionPolicy.getWorldActionPermission(resolution.actionId, ownership);
        return {
          ok: false,
          reasonVi: permission
            ? interactionPolicy.getPermissionDeniedReason(permission)
            : 'Bạn chưa được cấp quyền thực hiện hành động này.',
        };
      }
      return handler(resolution, snapshot, interactionId);
    });
  };
  register('StandFromChair', () => {
    const ok = services.standFromChair();
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không thể đứng dậy lúc này' };
  });

  register('SitOnChair', (res, _snapshot, id) =>
    outcome(services.sitOnChair(res.metadata?.chairId ?? res.targetId, id), 'Không thể ngồi vào ghế này'),
  );

  for (const action of ['PlaceLaptop', 'PlaceCoffee'] as const) {
    register(action, (res, _snapshot, id) =>
      outcome(services.placeHeldItemInSlot(res.metadata?.slotId ?? res.targetId, id), 'Không có ô trống tương thích'),
    );
  }
  for (const action of ['PickUpLaptop', 'PickUpCoffee'] as const) {
    register(action, (res, _snapshot, id) =>
      outcome(services.pickUpFromSlot(res.metadata?.slotId ?? res.targetId, id), 'Không thể lấy vật dụng này'),
    );
  }
  register('UseCoffeeMachine', (_res, _snapshot, id) =>
    outcome(services.useCoffeeMachine(id), 'Không thể pha cà phê lúc này'),
  );
  register('InteractWithItem', (res, _snapshot, id) => {
    const request = res.metadata?.behaviorRequest;
    return request ? services.interactWithItem(request, id) : { ok: false };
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

  register('CollectHiddenObject', (res, _snapshot, id) => services.collectHiddenObject(res.targetId, id));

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
    return services.interactWithPet(petId, res.targetLabelVi);
  });
}
