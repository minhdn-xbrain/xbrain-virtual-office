import type {
  AvatarCustomization,
  ChatChannel,
  ChatMessage,
  EmoteType,
  HeldItemType,
  NetworkPlayerSnapshot,
  WorkingStatus,
} from '../types/game';

export interface NetworkJoinPayload {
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
}

/**
 * Extensible networking contract.
 * Future Firebase / WebSocket multiplayer adapters implement this exact interface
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

  getOccupiedChairs(): Record<string, string>;
  getOnlineCount(): number;
}
