import type { WorkingStatus } from './identity';
import type { EmoteType, ActiveSpeechBubble } from './social';

import type { ZoneId } from './zone';
import type { EquippedPetNetworkSnapshot } from './inventory';

export type HeldItemType = 'laptop' | 'coffee' | null;

export interface NetworkPlayerSnapshot {
  id: string;
  nickname: string;
  avatarPresetId: string;
  clothingColorId: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  sittingChairId: string | null;
  emote: EmoteType | null;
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
  | 'livingOffice'
  | 'adminConsole'
  | null;
