import type { RoomTransform } from '../../../shared/multiplayer/types/world';
import type { WorkingStatus } from './identity';
import type { EmoteType, ActiveSpeechBubble } from './social';

import type { ZoneId } from './zone';
import type { EquippedPetNetworkSnapshot } from './inventory';

export type HeldItemType = 'laptop' | 'coffee' | null;

export interface NetworkPlayerSnapshot extends RoomTransform {
  id: string;
  nickname: string;
  avatarPresetId: string;
  clothingColorId: string;
  sittingChairId: string | null;
  emote: EmoteType | null;
  emoteUntil?: number;
  heldItem?: HeldItemType;
  workingStatus?: WorkingStatus;
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
  isNpc?: boolean;
  isMoving?: boolean;
  walkPhase?: number;
  actionLabelVi?: string;
  zoneId?: ZoneId | null;
  speechBubble?: ActiveSpeechBubble | null;
  /** Optional multiplayer sync fields */
  claimedDeskId?: string | null;
  equippedPet?: EquippedPetNetworkSnapshot | null;
  activeBadgeId?: string | null;
}

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type ActiveModalType =
  | 'announcements'
  | 'meetingNotes'
  | 'gomoku'
  | 'shop'
  | 'gameCenter'
  | 'deskEditor'
  | 'deskShowcase'
  | 'livingOffice'
  | 'adminConsole'
  | null;
