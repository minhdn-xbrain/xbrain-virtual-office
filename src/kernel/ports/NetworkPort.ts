import type {
  OfficePropAction,
  RoomTransform,
  WorldAction,
  WorldActionResult,
  WorldEntity,
  WorldProjectionSnapshot,
} from '../../../shared/multiplayer/types/world';
import type { ZoneId } from '../types/zone';
import type { EmployeeId } from '../types/actor';
import type { AvatarCustomization, WorkingStatus } from '../types/identity';
import type { ChatChannel, ChatMessage, EmoteType, GiftEventPayload } from '../types/social';
import type { HeldItemType, NetworkPlayerSnapshot } from '../types/world';
import type { CommunityGoalState } from '../types/activity';
import type { DeskLayout } from '../types/customization';
import type { EquippedPetNetworkSnapshot } from '../types/inventory';

export interface NetworkJoinPayload {
  playerId: EmployeeId;
  nickname: string;
  avatarPresetId: string;
  clothingColorId: string;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  workingStatus?: WorkingStatus;
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
}

export interface NetworkEvents {
  onOnlineCountChange?: (count: number) => void;
  onChatMessage?: (message: ChatMessage) => void;
  onChairOccupancyChange?: (occupiedByChairId: Record<string, string>) => void;
  onRemotePlayersChange?: (players: NetworkPlayerSnapshot[]) => void;
  onLocalChairChange?: (chairId: string | null, transform?: RoomTransform) => void;
  onNpcEnabledChange?: (enabled: boolean | null) => void;
  onRoomReconnected?: () => void;
  onMovementReadyChange?: (ready: boolean) => void;
  onZoneTravelChange?: (zoneId: ZoneId | null) => void;
  onLocalHeldItemChange?: (item: HeldItemType) => void;
  onWorldChange?: (world: WorldProjectionSnapshot) => void;
  onInventoryChange?: () => void;
  onPositionReset?: (transform: RoomTransform) => void;
  onPositionCorrection?: (offset: { x: number; z: number }) => void;
  onNetworkError?: (code: string, message: string) => void;
  /** Real-time multiplayer events for room synchronization */
  onOfficeAnnouncementUpdated?: () => void;
  onOfficeMomentsUpdated?: (moments: import('../types/officeMoment').OfficeMoment[], revision: number) => void;
  onDeskLayoutUpdated?: (deskLayout: DeskLayout | null, deskId: string, revision?: number) => void;
  onGiftReceived?: (gift: GiftEventPayload) => void;
  onCommunityGoalUpdated?: (goal: CommunityGoalState, revision?: number) => void;
}

/** Office facade composed of the capabilities consumed by the application. */
export interface RoomSessionPort {
  readonly mode: 'local-mock' | 'multiplayer';
  readonly localPlayerId: EmployeeId;
  readonly supportsDemoNPCs?: boolean;
  connect(payload: NetworkJoinPayload, events?: NetworkEvents): Promise<void>;
  disconnect(actorId?: EmployeeId): void;
  getOnlineCount(actorId?: EmployeeId): number;
}

export interface RoomSocialPort {
  sendChatMessage(text: string, channel?: ChatChannel, actorId?: EmployeeId): ChatMessage | null;
  sendChatMessageConfirmed?(text: string, channel?: ChatChannel): Promise<ChatMessage | null>;
  triggerEmote(emote: EmoteType, actorId?: EmployeeId): void;
  setChatChannel?(channel: ChatChannel, actorId?: EmployeeId): void;
  getActiveChannel?(actorId?: EmployeeId): ChatChannel;
  getRemotePlayers?(actorId?: EmployeeId): NetworkPlayerSnapshot[];
}

export interface RoomSimulationPort {
  isMovementReady?(): boolean;
  updateLocalTransform(x: number, y: number, z: number, rotationY: number, actorId?: EmployeeId): void;
  updateMotion?(transform: RoomTransform): void;
  getLocalPose?(): NetworkPlayerSnapshot | undefined;
  getRemotePose?(id: string): NetworkPlayerSnapshot | undefined;
  getRemoteAvatarPose?(id: string): NetworkPlayerSnapshot | undefined;
  confirmRemoteAvatarDraw?(pose: NetworkPlayerSnapshot): void;
  getWorldEntities?(): WorldEntity[];
  tickSimulation?(dt: number, actorId?: EmployeeId): void;
  tickPresentation?(dt: number): void;
}

export interface RoomOfficePort {
  requestSitChair(chairId: string, actorId?: EmployeeId): boolean;
  confirmSitChair?(chairId: string, requestId: string): Promise<boolean>;
  releaseChair(chairId: string, actorId?: EmployeeId): void;
  requestTravel?(target: { zoneId: ZoneId } | { deskId: string }): boolean;
  setNpcEnabled?(enabled: boolean): Promise<{ ok: boolean; error?: string }>;
  interactWithProp?(action: OfficePropAction, key?: string): Promise<{ ok: boolean; error?: string }>;
  submitWorldAction?(action: WorldAction, key?: string): Promise<WorldActionResult>;
  setHeldItem?(item: HeldItemType, actorId?: EmployeeId): void;
  updateLocalProfile?(
    profile: Partial<AvatarCustomization> & { workingStatus?: WorkingStatus },
    actorId?: EmployeeId,
  ): void;
  /** Optional office state synchronization hooks */
  updateLocalOfficeMetadata?(
    meta: {
      claimedDeskId?: string | null;
      activeBadgeId?: string | null;
      equippedPet?: EquippedPetNetworkSnapshot | null;
    },
    actorId?: EmployeeId,
  ): void;
  broadcastDeskLayout?(deskLayout: DeskLayout | null, deskId: string, actorId?: EmployeeId): void;
  sendGiftEvent?(gift: GiftEventPayload, actorId?: EmployeeId): void;
  broadcastCommunityGoal?(goal: CommunityGoalState, actorId?: EmployeeId): void;

  getOccupiedChairs(actorId?: EmployeeId): Record<string, string>;
}

export type NetworkPort = RoomSessionPort & RoomSocialPort & RoomSimulationPort & RoomOfficePort;
