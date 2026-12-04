import type { ZoneId } from './zone';

export const SPEECH_BUBBLE_DURATION_MS = 6000;
export const EMOTE_DURATION_MS = 2600;

export type EmoteType = 'wave' | 'happy' | 'clap' | 'thumbsup';

export interface EmoteDefinition {
  type: EmoteType;
  key: '1' | '2' | '3' | '4';
  labelVi: string;
  shortVi: string;
  accentColor: string;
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
