import type {
  AvatarCustomization,
  ChatChannel,
  ChatMessage,
  EmoteType,
  HeldItemType,
  NetworkPlayerSnapshot,
  WorkingStatus,
} from '../types/game';
import type {
  CommunityGoalState,
  DeskLayout,
  EquippedPetNetworkSnapshot,
  GiftEventPayload,
} from '../types/v2';

export interface NetworkJoinPayload {
  playerId: string;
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
  /** V2.2–V2.4 real-time multiplayer event hooks (ready for Cloudflare Durable Objects WebSockets) */
  onDeskLayoutUpdated?: (deskLayout: DeskLayout | null, deskId: string) => void;
  onGiftReceived?: (gift: GiftEventPayload) => void;
  onCommunityGoalUpdated?: (goal: CommunityGoalState) => void;
}

/**
 * Extensible networking contract.
 * Future Cloudflare Durable Objects / WebSocket multiplayer adapters implement this exact interface
 * so the 3D engine, physics, and UI require zero rewrites.
 */
export interface NetworkAdapter {
  readonly mode: 'local-mock' | 'multiplayer';
  readonly localPlayerId: string;
  /** True only in local mock/demo adapters; real multiplayer adapters set this to false by default. */
  readonly supportsDemoNPCs?: boolean;

  connect(payload: NetworkJoinPayload, events?: NetworkEvents): Promise<void>;
  disconnect(): void;

  updateLocalTransform(x: number, y: number, z: number, rotationY: number): void;
  requestSitChair(chairId: string): boolean;
  releaseChair(chairId: string): void;
  sendChatMessage(text: string, channel?: ChatChannel): ChatMessage | null;
  triggerEmote(emote: EmoteType): void;

  /** Optional backward-compatible sync hooks for upgraded features */
  setHeldItem?(item: HeldItemType): void;
  updateLocalProfile?(
    profile: Partial<AvatarCustomization> & { workingStatus?: WorkingStatus },
  ): void;
  setChatChannel?(channel: ChatChannel): void;
  getActiveChannel?(): ChatChannel;
  getRemotePlayers?(): NetworkPlayerSnapshot[];
  tickSimulation?(dt: number): void;

  /** V2.2–V2.4 optional multiplayer sync hooks */
  updateLocalV2Meta?(meta: {
    claimedDeskId?: string | null;
    activeBadgeId?: string | null;
    equippedPet?: EquippedPetNetworkSnapshot | null;
  }): void;
  broadcastDeskLayout?(deskLayout: DeskLayout | null, deskId: string): void;
  sendGiftEvent?(gift: GiftEventPayload): void;
  broadcastCommunityGoal?(goal: CommunityGoalState): void;

  getOccupiedChairs(): Record<string, string>;
  getOnlineCount(): number;
}
