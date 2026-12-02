import type { ChatMessage, EmoteType, NetworkPlayerSnapshot } from '../types/game';

export interface NetworkJoinPayload {
  nickname: string;
  avatarPresetId: string;
  clothingColorId: string;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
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

  connect(payload: NetworkJoinPayload, events?: NetworkEvents): Promise<void>;
  disconnect(): void;

  updateLocalTransform(x: number, y: number, z: number, rotationY: number): void;
  requestSitChair(chairId: string): boolean;
  releaseChair(chairId: string): void;
  sendChatMessage(text: string): ChatMessage | null;
  triggerEmote(emote: EmoteType): void;

  getOccupiedChairs(): Record<string, string>;
  getOnlineCount(): number;
}
