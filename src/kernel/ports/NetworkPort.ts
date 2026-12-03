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
  onLocalChairChange?: (chairId: string | null) => void;
  onRoomReconnected?: () => void;
  onNetworkError?: (code: string, message: string) => void;
  /** Real-time multiplayer events for room synchronization */
  onDeskLayoutUpdated?: (deskLayout: DeskLayout | null, deskId: string) => void;
  onGiftReceived?: (gift: GiftEventPayload) => void;
  onCommunityGoalUpdated?: (goal: CommunityGoalState) => void;
}

/**
 * Extensible networking contract.
 * Future Cloudflare Durable Objects / WebSocket multiplayer adapters implement this exact interface
 * so the 3D engine, physics, and UI require zero rewrites.
 */
export interface NetworkPort {
  readonly mode: 'local-mock' | 'multiplayer';
  readonly localPlayerId: EmployeeId;
  /** True only in local mock/demo adapters; real multiplayer adapters set this to false by default. */
  readonly supportsDemoNPCs?: boolean;

  connect(payload: NetworkJoinPayload, events?: NetworkEvents): Promise<void>;
  disconnect(actorId?: EmployeeId): void;

  updateLocalTransform(x: number, y: number, z: number, rotationY: number, actorId?: EmployeeId): void;
  requestSitChair(chairId: string, actorId?: EmployeeId): boolean;
  releaseChair(chairId: string, actorId?: EmployeeId): void;
  sendChatMessage(text: string, channel?: ChatChannel, actorId?: EmployeeId): ChatMessage | null;
  triggerEmote(emote: EmoteType, actorId?: EmployeeId): void;

  /** Optional player and room synchronization hooks */
  setHeldItem?(item: HeldItemType, actorId?: EmployeeId): void;
  updateLocalProfile?(
    profile: Partial<AvatarCustomization> & { workingStatus?: WorkingStatus },
    actorId?: EmployeeId,
  ): void;
  setChatChannel?(channel: ChatChannel, actorId?: EmployeeId): void;
  getActiveChannel?(actorId?: EmployeeId): ChatChannel;
  getRemotePlayers?(actorId?: EmployeeId): NetworkPlayerSnapshot[];
  tickSimulation?(dt: number, actorId?: EmployeeId): void;

  /** Optional office state synchronization hooks */
  updateLocalOfficeMetadata?(meta: {
    claimedDeskId?: string | null;
    activeBadgeId?: string | null;
    equippedPet?: EquippedPetNetworkSnapshot | null;
  }, actorId?: EmployeeId): void;
  broadcastDeskLayout?(deskLayout: DeskLayout | null, deskId: string, actorId?: EmployeeId): void;
  sendGiftEvent?(gift: GiftEventPayload, actorId?: EmployeeId): void;
  broadcastCommunityGoal?(goal: CommunityGoalState, actorId?: EmployeeId): void;

  getOccupiedChairs(actorId?: EmployeeId): Record<string, string>;
  getOnlineCount(actorId?: EmployeeId): number;
}
