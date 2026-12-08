import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { findZoneAtPosition } from './movement';
import {
  advanceOfficeNpcs,
  createInitialNpcAgents,
  reserveNpcChairs,
  type OfficeNpcAgent,
} from './officeNpcSimulation';
import type { AvatarCustomization, WorkingStatus } from '../../kernel/types/identity';
import { CHAT_TEXT_MAX_LENGTH, EMOTE_COOLDOWN_MS, EMOTE_DURATIONS } from '../../kernel/types/social';
import type {
  ChatChannel,
  ChatMessage,
  ChatRecipientContext,
  EmoteType,
  GiftEventPayload,
} from '../../kernel/types/social';
import type { HeldItemType, NetworkPlayerSnapshot } from '../../kernel/types/world';
import type { ZoneId } from '../../kernel/types/zone';
import type { EquippedPetNetworkSnapshot } from '../../kernel/types/inventory';

import type { NetworkEvents, NetworkJoinPayload } from '../../kernel/ports/NetworkPort';

interface LocalSocialRules {
  getChannelForZone(zoneId: ZoneId | null): ChatChannel;
  sanitizeChatMessage(rawText: string, limit: number): string;
  shouldDeliverChatMessage(message: ChatMessage, recipient: ChatRecipientContext): boolean;
  getNpcGiftThankYouLine(nickname: string, itemId: string): string;
}

export interface LocalOfficeOptions {
  supportsDemoNPCs?: boolean;
}

export class LocalOfficeSimulation {
  private currentLocalPlayerId = 'unbound-local-player';

  public get localPlayerId(): string {
    return this.currentLocalPlayerId;
  }
  public readonly supportsDemoNPCs: boolean;

  private events: NetworkEvents = {};
  private localPlayer: NetworkPlayerSnapshot | null = null;
  private occupiedChairs: Record<string, string> = {};
  private activeChannel: ChatChannel = 'proximity';
  private npcAgents: OfficeNpcAgent[] = [];
  private messageCounter = 0;
  private npcTimer?: ReturnType<typeof setInterval>;
  private lastNpcTick = 0;
  private npcRemainder = 0;

  constructor(
    private readonly social: LocalSocialRules,
    options?: LocalOfficeOptions,
  ) {
    this.supportsDemoNPCs = options?.supportsDemoNPCs ?? true;
  }

  interactWithItem(
    key: string,
    action: import('../../kernel/types/itemBehavior').ItemBehaviorRequest,
    authority: import('../../kernel/contracts/LocalWorldItemsPort').LocalWorldItemsPort,
  ): ReturnType<import('../../kernel/contracts/LocalWorldItemsPort').LocalWorldItemsPort['interactWithItem']> {
    const player = this.localPlayer;
    return player
      ? authority.interactWithItem(player.id, { x: player.x, z: player.z }, key, action)
      : Promise.resolve({ ok: false, error: 'JOIN_REQUIRED' });
  }

  connect(payload: NetworkJoinPayload, events?: NetworkEvents): void {
    this.stopNpcClock();
    this.currentLocalPlayerId = payload.playerId;
    this.events = events ?? {};
    this.occupiedChairs = {};
    this.activeChannel = this.social.getChannelForZone(
      findZoneAtPosition(payload.spawnX, payload.spawnZ, OFFICE_MAP_DATA.zones)?.id ?? null,
    );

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
      heldItem: null,
      workingStatus: payload.workingStatus ?? 'available',
      hasGlasses: payload.hasGlasses ?? false,
      hasHeadphones: payload.hasHeadphones ?? false,
      isNpc: false,
      zoneId: findZoneAtPosition(payload.spawnX, payload.spawnZ, OFFICE_MAP_DATA.zones)?.id ?? null,
    };

    if (this.supportsDemoNPCs) {
      this.npcAgents = createInitialNpcAgents();
      reserveNpcChairs(this.npcAgents, this.occupiedChairs);
      this.lastNpcTick = performance.now();
      this.npcTimer = setInterval(() => {
        const now = performance.now();
        this.tickSimulation((now - this.lastNpcTick) / 1000);
        this.lastNpcTick = now;
      }, 100);
      // The in-process transport also runs in the Node test runner.
      if (typeof this.npcTimer === 'object') this.npcTimer.unref?.();
    } else {
      this.npcAgents = [];
    }

    this.events.onOnlineCountChange?.(this.getOnlineCount());
    this.events.onChairOccupancyChange?.({ ...this.occupiedChairs });
    this.events.onRemotePlayersChange?.(this.getRemotePlayers());
  }

  private stopNpcClock(): void {
    clearInterval(this.npcTimer);
    this.npcTimer = undefined;
    this.npcRemainder = 0;
  }

  disconnect(): void {
    this.stopNpcClock();
    this.localPlayer = null;
    this.currentLocalPlayerId = 'unbound-local-player';
    this.occupiedChairs = {};
    this.npcAgents = [];
    this.activeChannel = 'proximity';
    this.events.onOnlineCountChange?.(0);
    this.events.onChairOccupancyChange?.({});
    this.events.onRemotePlayersChange?.([]);
  }

  updateLocalTransform(x: number, y: number, z: number, rotationY: number): void {
    if (!this.localPlayer) return;
    this.localPlayer.x = x;
    this.localPlayer.y = y;
    this.localPlayer.z = z;
    this.localPlayer.rotationY = rotationY;
    const zone = findZoneAtPosition(x, z, OFFICE_MAP_DATA.zones);
    this.localPlayer.zoneId = zone?.id ?? null;
  }

  player(): NetworkPlayerSnapshot | null {
    return this.localPlayer;
  }

  setHeldItem(item: HeldItemType): void {
    if (!this.localPlayer) return;
    this.localPlayer.heldItem = item;
  }

  updateLocalProfile(profile: Partial<AvatarCustomization> & { workingStatus?: WorkingStatus }): void {
    if (!this.localPlayer) return;
    if (profile.avatarPresetId !== undefined) {
      this.localPlayer.avatarPresetId = profile.avatarPresetId;
    }
    if (profile.clothingColorId !== undefined) {
      this.localPlayer.clothingColorId = profile.clothingColorId;
    }
    if (profile.hasGlasses !== undefined) {
      this.localPlayer.hasGlasses = profile.hasGlasses;
    }
    if (profile.hasHeadphones !== undefined) {
      this.localPlayer.hasHeadphones = profile.hasHeadphones;
    }
    if (profile.workingStatus !== undefined) {
      this.localPlayer.workingStatus = profile.workingStatus;
    }
  }

  setChatChannel(channel: ChatChannel): void {
    if (this.activeChannel === channel) return;
    this.activeChannel = channel;
  }

  getActiveChannel(): ChatChannel {
    return this.activeChannel;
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

  sendChatMessage(rawText: string, channel?: ChatChannel): ChatMessage | null {
    if (!this.localPlayer) return null;
    const text = this.social.sanitizeChatMessage(rawText, CHAT_TEXT_MAX_LENGTH);
    if (!text) return null;

    this.messageCounter += 1;
    const effectiveChannel = channel ?? this.activeChannel;
    const msg: ChatMessage = {
      id: `local-msg-${Date.now()}-${this.messageCounter}`,
      senderId: this.localPlayerId,
      senderName: this.localPlayer.nickname,
      text,
      timestamp: Date.now(),
      channel: effectiveChannel,
      senderX: this.localPlayer.x,
      senderZ: this.localPlayer.z,
      senderZoneId: this.localPlayer.zoneId ?? undefined,
    };

    this.events.onChatMessage?.(msg);
    return msg;
  }

  triggerEmote(emote: EmoteType): void {
    if (!this.localPlayer) return;
    const now = Date.now();
    const prior = this.localPlayer.emote;
    if (prior && now < (this.localPlayer.emoteUntil ?? 0) - EMOTE_DURATIONS[prior] + EMOTE_COOLDOWN_MS) return;
    this.localPlayer.emote = emote;
    this.localPlayer.emoteUntil = now + EMOTE_DURATIONS[emote];
    this.events.onRemotePlayersChange?.(this.getRemotePlayers());
  }

  getOccupiedChairs(): Record<string, string> {
    return { ...this.occupiedChairs };
  }

  getOnlineCount(): number {
    return this.localPlayer ? 1 : 0;
  }

  updateLocalOfficeMetadata(meta: {
    claimedDeskId?: string | null;
    activeBadgeId?: string | null;
    equippedPet?: EquippedPetNetworkSnapshot | null;
  }): void {
    if (!this.localPlayer) return;
    if (meta.claimedDeskId !== undefined) {
      this.localPlayer.claimedDeskId = meta.claimedDeskId;
    }
    if (meta.activeBadgeId !== undefined) {
      this.localPlayer.activeBadgeId = meta.activeBadgeId;
    }
    if (meta.equippedPet !== undefined) {
      this.localPlayer.equippedPet = meta.equippedPet ? { ...meta.equippedPet } : null;
    }
  }

  sendGiftEvent(gift: GiftEventPayload): void {
    this.events.onGiftReceived?.(gift);

    // Demo NPC thank-you reaction strictly isolated behind supportsDemoNPCs
    if (!this.supportsDemoNPCs) return;
    const npc = this.npcAgents.find((a) => a.snapshot.id === gift.toPlayerId);
    if (!npc) return;

    const now = Date.now();
    const thankLine = this.social.getNpcGiftThankYouLine(npc.snapshot.nickname, gift.itemId);
    this.messageCounter += 1;
    const msgId = `npc-gift-reply-${npc.snapshot.id}-${now}-${this.messageCounter}`;
    npc.snapshot.speechBubble = {
      id: msgId,
      text: thankLine,
      expiresAt: now + 6000,
    };
    npc.snapshot.emote = 'happy';
    npc.snapshot.emoteUntil = now + EMOTE_DURATIONS.happy;

    const msg: ChatMessage = {
      id: msgId,
      senderId: npc.snapshot.id,
      senderName: npc.snapshot.nickname,
      text: thankLine,
      timestamp: now,
      channel: this.activeChannel,
      senderX: npc.snapshot.x,
      senderZ: npc.snapshot.z,
    };
    this.events.onChatMessage?.(msg);
    this.events.onRemotePlayersChange?.(this.getRemotePlayers());
  }

  getRemotePlayers(): NetworkPlayerSnapshot[] {
    return this.npcAgents.map((a) => ({
      ...a.snapshot,
      speechBubble: a.snapshot.speechBubble ? { ...a.snapshot.speechBubble } : null,
      equippedPet: a.snapshot.equippedPet ? { ...a.snapshot.equippedPet } : null,
    }));
  }

  tickSimulation(rawDt: number): void {
    if (!this.npcAgents.length) return;
    const step = 0.05;
    this.npcRemainder += Math.min(Math.max(rawDt, 0), 0.25);
    const now = Date.now();
    let changed = false;
    let occupancy = false;
    while (this.npcRemainder >= step) {
      this.npcRemainder -= step;
      const result = advanceOfficeNpcs(this.npcAgents, this.occupiedChairs, step, now, (npc, line, time) =>
        this.emitNpcDialogue(npc, line, time),
      );
      changed ||= result.stateChanged;
      occupancy ||= result.occupancyChanged;
    }
    if (occupancy) this.events.onChairOccupancyChange?.({ ...this.occupiedChairs });
    else if (changed) this.events.onRemotePlayersChange?.(this.getRemotePlayers());
  }

  private emitNpcDialogue(npc: OfficeNpcAgent, text: string, now: number): void {
    if (!this.localPlayer) return;
    const snap = npc.snapshot;
    const npcZone = findZoneAtPosition(snap.x, snap.z, OFFICE_MAP_DATA.zones)?.id ?? snap.zoneId ?? null;
    const npcChannel = this.social.getChannelForZone(npcZone);

    this.messageCounter += 1;
    const msgId = `npc-msg-${snap.id}-${now}-${this.messageCounter}`;
    const msg: ChatMessage = {
      id: msgId,
      senderId: snap.id,
      senderName: snap.nickname,
      text,
      timestamp: now,
      channel: npcChannel,
      senderX: snap.x,
      senderZ: snap.z,
    };

    // Always display bubble above NPC's head in-world if visible to local player's channel/proximity
    const canDeliver = this.social.shouldDeliverChatMessage(msg, {
      playerId: this.localPlayerId,
      x: this.localPlayer.x,
      z: this.localPlayer.z,
      zoneId: this.localPlayer.zoneId ?? null,
      activeChannel: this.activeChannel,
    });

    if (canDeliver) {
      snap.speechBubble = {
        id: msgId,
        text,
        expiresAt: now + 5200,
      };
      this.events.onChatMessage?.(msg);
    }
  }
}
