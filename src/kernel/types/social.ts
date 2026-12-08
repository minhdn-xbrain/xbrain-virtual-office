import type { ZoneId } from './zone';

export const SPEECH_BUBBLE_DURATION_MS = 6000;
export const EMOTE_DURATION_MS = 2600;

export const EMOTE_TYPES = ['wave', 'happy', 'clap', 'thumbsup', 'heart', 'laugh', 'celebrate', 'think'] as const;
export type EmoteType = (typeof EMOTE_TYPES)[number];
export const EMOTE_COOLDOWN_MS = 1300;
export const EMOTE_DURATIONS: Record<EmoteType, number> = {
  wave: EMOTE_DURATION_MS,
  happy: EMOTE_DURATION_MS,
  clap: EMOTE_DURATION_MS,
  thumbsup: EMOTE_DURATION_MS,
  heart: 2200,
  laugh: 2300,
  celebrate: 2850,
  think: 2900,
};

export interface EmoteDefinition {
  type: EmoteType;
  key: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
  icon: string;
  duration: number;
  labelVi: string;
  shortVi: string;
  accentColor: string;
}

// Canonical chat text after sanitization; the incoming wire payload allows pre-normalized text.
export const CHAT_TEXT_MAX_LENGTH = 140;

export function replaceChatControlCharacters(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, ' ');
}

export type ChatChannel = 'proximity' | 'meeting:A03';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
  channel?: ChatChannel;
  senderX?: number;
  senderZ?: number;
  senderZoneId?: ZoneId;
}

export interface ActiveSpeechBubble {
  id: string;
  text: string;
  expiresAt: number;
}

export interface ActiveEmote {
  type: EmoteType;
  startedAt: number;
  expiresAt: number;
}

export interface GiftEventPayload {
  id: string;
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  itemId: string;
  itemNameVi: string;
  createdAt: number;
}

export interface ChatRecipientContext {
  playerId: string;
  x: number;
  z: number;
  zoneId: ZoneId | null;
  activeChannel: ChatChannel;
}
