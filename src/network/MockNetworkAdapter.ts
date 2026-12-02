import type { ChatMessage, EmoteType, NetworkPlayerSnapshot } from '../types/game';
import { sanitizeChatMessage } from '../engine/interaction';
import type {
  NetworkAdapter,
  NetworkEvents,
  NetworkJoinPayload,
} from './NetworkAdapter';

/**
 * Local demo-only NetworkAdapter implementation for Milestone 1.
 * Tracks local player occupancy, chat echo, and emotes without faking remote multiplayer.
 */
export class MockNetworkAdapter implements NetworkAdapter {
  public readonly mode = 'local-mock' as const;
  public readonly localPlayerId = 'local-player';

  private events: NetworkEvents = {};
  private localPlayer: NetworkPlayerSnapshot | null = null;
  private occupiedChairs: Record<string, string> = {};
  private messageCounter = 0;

  async connect(payload: NetworkJoinPayload, events?: NetworkEvents): Promise<void> {
    this.events = events ?? {};
    this.occupiedChairs = {};
    this.localPlayer = {
      id: this.localPlayerId,
      nickname: payload.nickname,
      avatarPresetId: payload.avatarPresetId,
      clothingColorId: payload.clothingColorId,
      x: payload.spawnX,
      y: 0,
      z: payload.spawnZ,
      rotationY: payload.spawnYaw,
      sittingChairId: null,
      emote: null,
    };

    this.events.onOnlineCountChange?.(this.getOnlineCount());
    this.events.onChairOccupancyChange?.({ ...this.occupiedChairs });
    this.events.onRemotePlayersChange?.([]);
  }

  disconnect(): void {
    this.localPlayer = null;
    this.occupiedChairs = {};
    this.events.onOnlineCountChange?.(0);
    this.events.onChairOccupancyChange?.({});
  }

  updateLocalTransform(x: number, y: number, z: number, rotationY: number): void {
    if (!this.localPlayer) return;
    this.localPlayer.x = x;
    this.localPlayer.y = y;
    this.localPlayer.z = z;
    this.localPlayer.rotationY = rotationY;
  }

  requestSitChair(chairId: string): boolean {
    if (!this.localPlayer) return false;
    const holder = this.occupiedChairs[chairId];
    if (holder && holder !== this.localPlayerId) {
      return false;
    }

    if (this.localPlayer.sittingChairId && this.localPlayer.sittingChairId !== chairId) {
      delete this.occupiedChairs[this.localPlayer.sittingChairId];
    }

    this.occupiedChairs[chairId] = this.localPlayerId;
    this.localPlayer.sittingChairId = chairId;
    this.events.onChairOccupancyChange?.({ ...this.occupiedChairs });
    return true;
  }

  releaseChair(chairId: string): void {
    if (this.occupiedChairs[chairId] === this.localPlayerId) {
      delete this.occupiedChairs[chairId];
    }
    if (this.localPlayer && this.localPlayer.sittingChairId === chairId) {
      this.localPlayer.sittingChairId = null;
    }
    this.events.onChairOccupancyChange?.({ ...this.occupiedChairs });
  }

  sendChatMessage(rawText: string): ChatMessage | null {
    if (!this.localPlayer) return null;
    const text = sanitizeChatMessage(rawText, 140);
    if (!text) return null;

    this.messageCounter += 1;
    const msg: ChatMessage = {
      id: `local-msg-${Date.now()}-${this.messageCounter}`,
      senderId: this.localPlayerId,
      senderName: this.localPlayer.nickname,
      text,
      timestamp: Date.now(),
    };

    this.events.onChatMessage?.(msg);
    return msg;
  }

  triggerEmote(emote: EmoteType): void {
    if (!this.localPlayer) return;
    this.localPlayer.emote = emote;
  }

  getOccupiedChairs(): Record<string, string> {
    return { ...this.occupiedChairs };
  }

  getOnlineCount(): number {
    return this.localPlayer ? 1 : 0;
  }
}
