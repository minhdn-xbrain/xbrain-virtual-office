import type {
  ItemBehaviorDefinition,
  ItemBehaviorRequest,
  ItemInstanceState,
} from '../../../kernel/types/itemBehavior';
import type { HeldItemType } from '../../../kernel/types/world';
import type { ZoneId } from '../../../kernel/types/zone';
import type { LightingMode, SnapSlotData, SnapSlotState } from '../../types/worldTypes';
import type { DeskLayout } from '../../../kernel/types/customization';
import type { MiniGameId } from '../../../kernel/types/activity';
import type { SessionUser } from '../../../kernel/types/identity';

export type InteractionTargetType =
  | 'chair'
  | 'desk'
  | 'snap-slot'
  | 'coffee-machine'
  | 'placed-item'
  | 'announcement-board'
  | 'meeting-projector'
  | 'gomoku-table'
  | 'arcade-station'
  | 'hidden-object'
  | 'npc'
  | 'pet';

export type InteractionActionId =
  | 'StandFromChair'
  | 'PlaceLaptop'
  | 'PlaceCoffee'
  | 'PickUpLaptop'
  | 'PickUpCoffee'
  | 'UseCoffeeMachine'
  | 'InteractWithItem'
  | 'OpenAnnouncementBoard'
  | 'OpenMeetingProjector'
  | 'OpenGomokuGame'
  | 'OpenArcadeStation'
  | 'CollectHiddenObject'
  | 'OpenDeskEditor'
  | 'InspectDesk'
  | 'SitOnChair'
  | 'SelectCharacter'
  | 'ApproachCharacter'
  | 'GiftCharacter'
  | 'PetInteract';

export type ClickPolicy = 'immediate' | 'approach-then-interact' | 'select-only';

export interface PlacedItemTargetData {
  instance: ItemInstanceState;
  behaviors: readonly ItemBehaviorDefinition[];
  ownerId?: string;
  rotationY: number;
  scale: number;
  worldObjectId?: string;
  worldObjectRevision?: number;
}

export interface InteractionTargetMetadata {
  chairId?: string;
  deskId?: string;
  isClaimableDesk?: boolean;
  slotId?: string;
  placedItem?: PlacedItemTargetData;
  behaviorRequest?: ItemBehaviorRequest;
  gameId?: MiniGameId;
  rewardOc?: number;
  npcId?: string;
  petId?: string;
}

export interface InteractionTarget {
  id: string;
  type: InteractionTargetType;
  labelVi: string;
  worldX: number;
  worldY: number;
  worldZ: number;
  interactRadius: number;
  clickPolicy: ClickPolicy;
  zoneId?: ZoneId;
  metadata?: InteractionTargetMetadata;
}

export interface InteractionWorldSnapshot {
  playerId: string;
  sessionUser: SessionUser | null;
  playerX: number;
  playerZ: number;
  sittingChairId: string | null;
  heldItem: HeldItemType;
  inputLocked: boolean;
  lightingMode: LightingMode;
  occupiedChairIds: ReadonlySet<string>;
  snapSlots: readonly SnapSlotData[];
  snapSlotStates: Readonly<Record<string, SnapSlotState>>;
  deskLayouts: Readonly<Record<string, DeskLayout>>;
  claimedDeskId: string | null;
  collectedHiddenObjectIds: ReadonlySet<string>;
}

export interface InteractionResolution {
  targetId: string;
  targetType: InteractionTargetType;
  targetLabelVi: string;
  actionId: InteractionActionId;
  labelVi: string;
  hintVi: string;
  priority: number;
  distance: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  interactRadius: number;
  clickPolicy: ClickPolicy;
  available: boolean;
  unavailableReasonVi?: string;
  metadata?: InteractionTargetMetadata;
}

export type InteractionCoordinatorPhase =
  | 'idle'
  | 'target-selected'
  | 'approaching'
  | 'target-revalidated'
  | 'executing'
  | 'pending'
  | 'committed'
  | 'rejected'
  | 'completed'
  | 'failed';

export interface InteractionActionResult {
  ok: boolean;
  notified?: boolean;
  reasonVi?: string;
}

export type InteractionActionHandler = (
  resolution: InteractionResolution,
  snapshot: InteractionWorldSnapshot,
  interactionId: string,
) => InteractionActionResult | void | Promise<InteractionActionResult | void>;

export interface InteractionExecutionOutcome {
  ok: boolean;
  phase: InteractionCoordinatorPhase;
  interactionId?: string;
  completion?: Promise<InteractionExecutionOutcome>;
  actionId?: InteractionActionId;
  targetId?: string;
  reasonVi?: string;
}
