import type { MiniGameId } from '../../types/v2';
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
  registry.registerActionHandler('StandFromChair', () => {
    const ok = services.standFromChair();
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không thể đứng dậy lúc này' };
  });

  registry.registerActionHandler('SitOnChair', (res) => {
    const chairId = res.metadata?.chairId ?? res.targetId;
    const ok = services.sitOnChair(chairId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Ghế đã có người' };
  });

  registry.registerActionHandler('PlaceLaptop', (res) => {
    const ok = services.placeHeldItemInSlot(res.metadata?.slotId ?? res.targetId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không có ô trống tương thích' };
  });

  registry.registerActionHandler('PlaceCoffee', (res) => {
    const ok = services.placeHeldItemInSlot(res.metadata?.slotId ?? res.targetId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không có ô trống tương thích' };
  });

  registry.registerActionHandler('PickUpLaptop', (res) => {
    const ok = services.pickUpFromSlot(res.metadata?.slotId ?? res.targetId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Bạn đang cầm vật phẩm khác' };
  });

  registry.registerActionHandler('PickUpCoffee', (res) => {
    const ok = services.pickUpFromSlot(res.metadata?.slotId ?? res.targetId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Bạn đang cầm vật phẩm khác' };
  });

  registry.registerActionHandler('UseCoffeeMachine', () => {
    const ok = services.useCoffeeMachine();
    return ok ? { ok: true } : { ok: false, reasonVi: 'Bạn đang cầm vật phẩm khác' };
  });

  registry.registerActionHandler('ToggleDeskLamp', (res) => {
    services.toggleDeskLamp(res.metadata?.lampId ?? res.targetId);
    return { ok: true };
  });

  registry.registerActionHandler('OpenAnnouncementBoard', () => {
    services.openAnnouncements();
    return { ok: true };
  });

  registry.registerActionHandler('OpenMeetingProjector', () => {
    services.openMeetingProjector();
    return { ok: true };
  });

  registry.registerActionHandler('OpenGomokuGame', () => {
    services.openGomoku();
    return { ok: true };
  });

  registry.registerActionHandler('OpenArcadeStation', (res) => {
    const gameId = res.metadata?.gameId ?? 'snake';
    services.openArcadeGame(gameId);
    return { ok: true };
  });

  registry.registerActionHandler('CollectHiddenObject', (res) => {
    services.collectHiddenObject(res.targetId);
    return { ok: true };
  });

  registry.registerActionHandler('OpenDeskEditor', (res) => {
    services.openDeskEditor(res.metadata?.deskId ?? res.targetId);
    return { ok: true };
  });

  registry.registerActionHandler('SelectCharacter', (res) => {
    const npcId = res.metadata?.npcId ?? res.targetId.replace(/^npc:/, '');
    services.selectCharacter(npcId);
    return { ok: true };
  });

  registry.registerActionHandler('ApproachCharacter', (res) => {
    const npcId = res.metadata?.npcId ?? res.targetId.replace(/^npc:/, '');
    const ok = services.approachCharacter(npcId);
    return ok ? { ok: true } : { ok: false, reasonVi: 'Không thể tới gần đồng nghiệp này' };
  });

  registry.registerActionHandler('PetInteract', (res) => {
    const petId = res.metadata?.petId ?? res.targetId.replace(/^pet:/, '');
    services.interactWithPet(petId, res.targetLabelVi);
    return { ok: true };
  });
}
