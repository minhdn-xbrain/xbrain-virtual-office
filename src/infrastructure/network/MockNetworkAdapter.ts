import { OFFICE_MAP_DATA } from '../../world/map/officeMapData';
import { computeSafeStandPosition } from '../../world/engine/interaction';
import { findZoneAtPosition } from '../../world/engine/movement';
import { findWalkablePath, type GridPoint } from '../../world/engine/navigation';
import type { AvatarCustomization, WorkingStatus } from '../../kernel/types/identity';
import type { ChatChannel, ChatMessage, ChatRecipientContext, EmoteType, GiftEventPayload } from '../../kernel/types/social';
import type { HeldItemType, NetworkPlayerSnapshot } from '../../kernel/types/world';
import type { ZoneId } from '../../kernel/types/zone';
import type { CommunityGoalState } from '../../kernel/types/activity';
import type { DeskLayout } from '../../kernel/types/customization';
import type { EquippedPetNetworkSnapshot } from '../../kernel/types/inventory';

import type {
  NetworkPort,
  NetworkEvents,
  NetworkJoinPayload,
} from '../../kernel/ports/NetworkPort';

interface LocalSocialRules {
  getChannelForZone(zoneId: ZoneId | null): ChatChannel;
  sanitizeChatMessage(rawText: string, limit: number): string;
  shouldDeliverChatMessage(message: ChatMessage, recipient: ChatRecipientContext): boolean;
  getNpcGiftThankYouLine(nickname: string, itemId: string): string;
}

export interface MockNetworkAdapterOptions {
  supportsDemoNPCs?: boolean;
}

interface NpcRoutineStop {
  zoneId: ZoneId;
  x: number;
  z: number;
  chairId?: string;
  workingStatus: WorkingStatus;
  actionLabelVi: string;
  heldItem: HeldItemType;
  dwellSeconds: number;
  linesVi: string[];
}

interface InternalNpcAgent {
  snapshot: NetworkPlayerSnapshot;
  stops: NpcRoutineStop[];
  stopIndex: number;
  state: 'dwelling' | 'walking';
  dwellTimer: number;
  chatTimer: number;
  lineCursor: number;
  path: GridPoint[];
  speed: number;
}

function getChairPose(
  chairId: string,
  fallbackX: number,
  fallbackZ: number,
  fallbackYaw: number,
): { x: number; z: number; yaw: number } {
  const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === chairId);
  if (!chair) {
    return { x: fallbackX, z: fallbackZ, yaw: fallbackYaw };
  }
  return { x: chair.x, z: chair.z, yaw: chair.facingYaw };
}

function createInitialNpcAgents(): InternalNpcAgent[] {
  const minhDesk = getChairPose('chair-p3-s-2', 1.125, -2.5625, Math.PI);
  const linhCafe = getChairPose('chair-cafe-1', -13.0, -1.125, 0);
  const linhDesk = getChairPose('chair-p4-s-3', 11.625, -2.5625, Math.PI);
  const huyMeeting = getChairPose('chair-meeting-south-3', -11.0, 8.625, Math.PI);
  const huyManager = getChairPose('chair-manager-exec', -11.25, -10.5, 0);

  return [
    {
      snapshot: {
        id: 'npc-minh',
        nickname: 'Minh',
        avatarPresetId: 'minh',
        clothingColorId: 'sky',
        x: minhDesk.x,
        y: 0,
        z: minhDesk.z,
        rotationY: minhDesk.yaw,
        sittingChairId: 'chair-p3-s-2',
        emote: null,
        heldItem: null,
        workingStatus: 'focus',
        hasGlasses: true,
        hasHeadphones: true,
        isNpc: true,
        isMoving: false,
        walkPhase: 0,
        actionLabelVi: 'Đang tập trung lập trình',
        zoneId: 'A02',
        speechBubble: null,
      },
      stops: [
        {
          zoneId: 'A02',
          x: minhDesk.x,
          z: minhDesk.z,
          chairId: 'chair-p3-s-2',
          workingStatus: 'focus',
          actionLabelVi: 'Đang tập trung lập trình',
          heldItem: null,
          dwellSeconds: 18,
          linesVi: [
            'Mình vừa cập nhật xong bản dựng mới cho 50 bàn A02 rồi nhé!',
            'Khu làm việc A02 hôm nay rộng rãi và tập trung quá.',
          ],
        },
        {
          zoneId: 'A04',
          x: -9.5,
          z: -2.75,
          workingStatus: 'coffee',
          actionLabelVi: 'Đang pha cà phê ở Góc cà phê A04',
          heldItem: 'coffee',
          dwellSeconds: 11,
          linesVi: [
            'Làm một ly cà phê ở Góc cà phê A04 cho tỉnh táo nào!',
            'Cà phê ở quầy A04 hôm nay thơm quá.',
          ],
        },
      ],
      stopIndex: 0,
      state: 'dwelling',
      dwellTimer: 14,
      chatTimer: 7,
      lineCursor: 0,
      path: [],
      speed: 2.35,
    },
    {
      snapshot: {
        id: 'npc-linh',
        nickname: 'Linh',
        avatarPresetId: 'linh',
        clothingColorId: 'sage',
        x: linhCafe.x,
        y: 0,
        z: linhCafe.z,
        rotationY: linhCafe.yaw,
        sittingChairId: 'chair-cafe-1',
        emote: null,
        heldItem: 'coffee',
        workingStatus: 'coffee',
        hasGlasses: false,
        hasHeadphones: false,
        isNpc: true,
        isMoving: false,
        walkPhase: 0,
        actionLabelVi: 'Đang nghỉ giải lao ở Góc cà phê A04',
        zoneId: 'A04',
        speechBubble: null,
      },
      stops: [
        {
          zoneId: 'A04',
          x: linhCafe.x,
          z: linhCafe.z,
          chairId: 'chair-cafe-1',
          workingStatus: 'coffee',
          actionLabelVi: 'Đang nghỉ giải lao ở Góc cà phê A04',
          heldItem: 'coffee',
          dwellSeconds: 15,
          linesVi: [
            'Mọi người uống cà phê chưa? Ghé Góc cà phê A04 chơi chút nhé!',
            'Ánh sáng hoàng hôn qua cửa kính văn phòng nhìn dịu mắt thật.',
          ],
        },
        {
          zoneId: 'A02',
          x: linhDesk.x,
          z: linhDesk.z,
          chairId: 'chair-p4-s-3',
          workingStatus: 'focus',
          actionLabelVi: 'Đang hoàn thiện thiết kế',
          heldItem: null,
          dwellSeconds: 19,
          linesVi: [
            'Mình đang tinh chỉnh bảng màu giao diện mới ở cụm bàn số 4.',
            'Đã gửi bản mẫu mới để cả nhóm góp ý rồi đó.',
          ],
        },
      ],
      stopIndex: 0,
      state: 'dwelling',
      dwellTimer: 16,
      chatTimer: 9,
      lineCursor: 0,
      path: [],
      speed: 2.25,
    },
    {
      snapshot: {
        id: 'npc-an',
        nickname: 'An',
        avatarPresetId: 'thao',
        clothingColorId: 'coral',
        x: 13.75,
        y: 0,
        z: 8.75,
        rotationY: -Math.PI * 0.72,
        sittingChairId: null,
        emote: null,
        heldItem: null,
        workingStatus: 'available',
        hasGlasses: false,
        hasHeadphones: false,
        isNpc: true,
        isMoving: false,
        walkPhase: 0,
        actionLabelVi: 'Đang đón tiếp tại Lễ tân A01',
        zoneId: 'A01',
        speechBubble: null,
      },
      stops: [
        {
          zoneId: 'A01',
          x: 13.75,
          z: 8.75,
          workingStatus: 'available',
          actionLabelVi: 'Đang đón tiếp tại Lễ tân A01',
          heldItem: null,
          dwellSeconds: 16,
          linesVi: [
            'Chào mừng bạn đến văn phòng! Xem bảng thông báo A01 nhé.',
            'Chiều thứ Sáu có giao lưu Cờ Caro ở Khu giao lưu A06 đó!',
          ],
        },
        {
          zoneId: 'A06',
          x: 1.0,
          z: 7.25,
          workingStatus: 'available',
          actionLabelVi: 'Đang thư giãn tại Khu giao lưu A06',
          heldItem: null,
          dwellSeconds: 14,
          linesVi: [
            'Có ai muốn thử một ván Cờ Caro 9x9 không?',
            'Khu giao lưu A06 hôm nay thoải mái quá.',
          ],
        },
      ],
      stopIndex: 0,
      state: 'dwelling',
      dwellTimer: 18,
      chatTimer: 5,
      lineCursor: 0,
      path: [],
      speed: 2.2,
    },
    {
      snapshot: {
        id: 'npc-huy',
        nickname: 'Huy',
        avatarPresetId: 'huy',
        clothingColorId: 'slate',
        x: huyMeeting.x,
        y: 0,
        z: huyMeeting.z,
        rotationY: huyMeeting.yaw,
        sittingChairId: 'chair-meeting-south-3',
        emote: null,
        heldItem: null,
        workingStatus: 'meeting',
        hasGlasses: true,
        hasHeadphones: false,
        isNpc: true,
        isMoving: false,
        walkPhase: 0,
        actionLabelVi: 'Đang họp tại Phòng họp A03',
        zoneId: 'A03',
        speechBubble: null,
      },
      stops: [
        {
          zoneId: 'A03',
          x: huyMeeting.x,
          z: huyMeeting.z,
          chairId: 'chair-meeting-south-3',
          workingStatus: 'meeting',
          actionLabelVi: 'Đang họp tại Phòng họp A03',
          heldItem: null,
          dwellSeconds: 22,
          linesVi: [
            'Chào mọi người trong phòng họp A03, mở máy chiếu xem ghi chú nhé!',
            'Kênh phòng họp A03 riêng tư nên cứ trao đổi thoải mái.',
          ],
        },
        {
          zoneId: 'A05',
          x: huyManager.x,
          z: huyManager.z,
          chairId: 'chair-manager-exec',
          workingStatus: 'focus',
          actionLabelVi: 'Đang tổng hợp kế hoạch tại Phòng quản lý A05',
          heldItem: 'laptop',
          dwellSeconds: 15,
          linesVi: [
            'Mình đang rà soát kế hoạch Sprint 14 ở Phòng quản lý A05.',
            'Lát nữa quay lại phòng họp A03 tổng kết nhé.',
          ],
        },
      ],
      stopIndex: 0,
      state: 'dwelling',
      dwellTimer: 22,
      chatTimer: 6,
      lineCursor: 0,
      path: [],
      speed: 2.15,
    },
  ];
}

/**
 * Local demo NetworkPort implementation.
 * - Strictly owns the 4 optional demo NPC colleagues (`supportsDemoNPCs = true` by default).
 * - Future real multiplayer adapters set `supportsDemoNPCs = false` and never instantiate demo NPCs.
 * - Enforces chair reservation, proximity (~7m) chat filtering, and private `meeting:A03` channel isolation.
 */
export class MockNetworkAdapter implements NetworkPort {
  public readonly mode = 'local-mock' as const;
  private currentLocalPlayerId = 'unbound-local-player';

  public get localPlayerId(): string {
    return this.currentLocalPlayerId;
  }
  public readonly supportsDemoNPCs: boolean;

  private events: NetworkEvents = {};
  private localPlayer: NetworkPlayerSnapshot | null = null;
  private occupiedChairs: Record<string, string> = {};
  private activeChannel: ChatChannel = 'proximity';
  private npcAgents: InternalNpcAgent[] = [];
  private messageCounter = 0;
  private emitThrottleAccum = 0;

  constructor(private readonly social: LocalSocialRules, options?: MockNetworkAdapterOptions) {
    this.supportsDemoNPCs = options?.supportsDemoNPCs ?? true;
  }

  async connect(payload: NetworkJoinPayload, events?: NetworkEvents): Promise<void> {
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
      // Reserve starting chairs for seated NPCs safely
      for (const npc of this.npcAgents) {
        const chairId = npc.snapshot.sittingChairId;
        if (chairId && !this.occupiedChairs[chairId]) {
          this.occupiedChairs[chairId] = npc.snapshot.id;
        } else {
          npc.snapshot.sittingChairId = null;
        }
      }
    } else {
      this.npcAgents = [];
    }

    this.events.onOnlineCountChange?.(this.getOnlineCount());
    this.events.onChairOccupancyChange?.({ ...this.occupiedChairs });
    this.events.onRemotePlayersChange?.(this.getRemotePlayers());
  }

  disconnect(): void {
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

  setHeldItem(item: HeldItemType): void {
    if (!this.localPlayer) return;
    this.localPlayer.heldItem = item;
  }

  updateLocalProfile(
    profile: Partial<AvatarCustomization> & { workingStatus?: WorkingStatus },
  ): void {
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
    const text = this.social.sanitizeChatMessage(rawText, 140);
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

  broadcastDeskLayout(deskLayout: DeskLayout | null, deskId: string): void {
    this.events.onDeskLayoutUpdated?.(deskLayout, deskId);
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

  broadcastCommunityGoal(goal: CommunityGoalState): void {
    this.events.onCommunityGoalUpdated?.(goal);
  }

  getRemotePlayers(): NetworkPlayerSnapshot[] {
    return this.npcAgents.map((a) => ({
      ...a.snapshot,
      speechBubble: a.snapshot.speechBubble ? { ...a.snapshot.speechBubble } : null,
      equippedPet: a.snapshot.equippedPet ? { ...a.snapshot.equippedPet } : null,
    }));
  }

  /**
   * Advances demo NPC AI (A* pathfinding, chair reservation, coffee visits, and filtered Vietnamese dialogue).
   * Called from PlayerController's simulation tick; no-op when `supportsDemoNPCs` is false.
   */
  tickSimulation(rawDt: number): void {
    if (!this.supportsDemoNPCs || !this.localPlayer || this.npcAgents.length === 0) {
      return;
    }

    const dt = Math.min(Math.max(rawDt, 0), 0.1);
    const now = Date.now();
    let occupancyChanged = false;
    let stateChanged = false;

    for (const npc of this.npcAgents) {
      const snap = npc.snapshot;

      // Expire speech bubbles cleanly
      if (snap.speechBubble && now >= snap.speechBubble.expiresAt) {
        snap.speechBubble = null;
        stateChanged = true;
      }

      if (npc.state === 'dwelling') {
        snap.isMoving = false;
        npc.dwellTimer -= dt;
        npc.chatTimer -= dt;

        // Periodic natural Vietnamese dialogue filtered by proximity & A03 channel
        if (npc.chatTimer <= 0) {
          const stop = npc.stops[npc.stopIndex];
          const line = stop.linesVi[npc.lineCursor % stop.linesVi.length];
          npc.lineCursor += 1;
          npc.chatTimer = 18 + (npc.lineCursor % 3) * 5;
          this.emitNpcDialogue(npc, line, now);
          stateChanged = true;
        }

        // Move to next routine stop when dwell timer completes
        if (npc.dwellTimer <= 0 && npc.stops.length > 1) {
          // Release current chair cleanly before walking
          if (snap.sittingChairId) {
            const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === snap.sittingChairId);
            if (this.occupiedChairs[snap.sittingChairId] === snap.id) {
              delete this.occupiedChairs[snap.sittingChairId];
              occupancyChanged = true;
            }
            if (chair) {
              const stand = computeSafeStandPosition(chair, OFFICE_MAP_DATA);
              snap.x = stand.x;
              snap.z = stand.z;
            }
            snap.sittingChairId = null;
          }

          const nextIndex = (npc.stopIndex + 1) % npc.stops.length;
          const nextStop = npc.stops[nextIndex];

          // Compute destination point (if chair stop, approach safe stand spot first)
          let destX = nextStop.x;
          let destZ = nextStop.z;
          if (nextStop.chairId) {
            const nextChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === nextStop.chairId);
            if (nextChair) {
              const stand = computeSafeStandPosition(nextChair, OFFICE_MAP_DATA);
              destX = stand.x;
              destZ = stand.z;
            }
          }

          const path = findWalkablePath(snap.x, snap.z, destX, destZ, OFFICE_MAP_DATA);
          if (path.length > 0) {
            npc.stopIndex = nextIndex;
            npc.path = path;
            npc.state = 'walking';
            snap.isMoving = true;
            snap.actionLabelVi = `Đang đi tới ${nextStop.zoneId}`;
            stateChanged = true;
          } else {
            npc.dwellTimer = 8;
          }
        }
      } else if (npc.state === 'walking') {
        const waypoint = npc.path[0];
        if (!waypoint) {
          // Arrived at routine stop
          const stop = npc.stops[npc.stopIndex];
          snap.isMoving = false;
          snap.workingStatus = stop.workingStatus;
          snap.actionLabelVi = stop.actionLabelVi;
          snap.heldItem = stop.heldItem;
          npc.state = 'dwelling';
          npc.dwellTimer = stop.dwellSeconds;

          if (stop.chairId) {
            const holder = this.occupiedChairs[stop.chairId];
            const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === stop.chairId);
            if (chair && (!holder || holder === snap.id)) {
              this.occupiedChairs[stop.chairId] = snap.id;
              snap.sittingChairId = stop.chairId;
              snap.x = chair.x;
              snap.z = chair.z;
              snap.rotationY = chair.facingYaw;
              occupancyChanged = true;
            } else {
              // Chair is occupied by local player or another NPC — stand respectfully nearby
              snap.sittingChairId = null;
              snap.actionLabelVi = 'Đang chờ gần bàn';
            }
          }

          snap.zoneId = findZoneAtPosition(snap.x, snap.z, OFFICE_MAP_DATA.zones)?.id ?? stop.zoneId;
          stateChanged = true;
        } else {
          const dx = waypoint.x - snap.x;
          const dz = waypoint.z - snap.z;
          const dist = Math.hypot(dx, dz);
          const step = npc.speed * dt;

          if (dist <= step + 0.06) {
            snap.x = waypoint.x;
            snap.z = waypoint.z;
            npc.path.shift();
          } else {
            snap.x += (dx / dist) * step;
            snap.z += (dz / dist) * step;
            snap.rotationY = Math.atan2(dx, dz);
          }

          snap.isMoving = true;
          snap.walkPhase = (snap.walkPhase ?? 0) + dt * 9.5;
          snap.zoneId = findZoneAtPosition(snap.x, snap.z, OFFICE_MAP_DATA.zones)?.id ?? snap.zoneId;
          stateChanged = true;
        }
      }
    }

    if (occupancyChanged) {
      this.events.onChairOccupancyChange?.({ ...this.occupiedChairs });
    }

    this.emitThrottleAccum += dt;
    if (stateChanged && (this.emitThrottleAccum >= 0.08 || occupancyChanged)) {
      this.emitThrottleAccum = 0;
      this.events.onRemotePlayersChange?.(this.getRemotePlayers());
    }
  }

  private emitNpcDialogue(npc: InternalNpcAgent, text: string, now: number): void {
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
