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
  | 'desk-lamp'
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
  | 'ToggleDeskLamp'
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

export interface InteractionTargetMetadata {
  chairId?: string;
  deskId?: string;
  isClaimableDesk?: boolean;
  slotId?: string;
  lampId?: string;
  lampDefaultOn?: boolean;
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
  deskLampStates: Readonly<Record<string, { isOn: boolean; manuallyToggled: boolean }>>;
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
  | 'completed'
  | 'failed';

export interface InteractionActionResult {
  ok: boolean;
  reasonVi?: string;
}

export type InteractionActionHandler = (
  resolution: InteractionResolution,
  snapshot: InteractionWorldSnapshot,
) => InteractionActionResult | void;

export interface InteractionExecutionOutcome {
  ok: boolean;
  phase: InteractionCoordinatorPhase;
  actionId?: InteractionActionId;
  targetId?: string;
  reasonVi?: string;
}
