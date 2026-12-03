import type { ChatChannel, ChatMessage, ChatRecipientContext } from '../../../kernel/types/social';
import type { ZoneId } from '../../../kernel/types/zone';

/** Maximum world distance (meters) for proximity chat in open office areas. */
export const PROXIMITY_CHAT_RADIUS_M = 7.0;

export function getChannelForZone(zoneId: ZoneId | null | undefined): ChatChannel {
  return zoneId === 'A03' ? 'meeting:A03' : 'proximity';
}

export function getChannelLabelVi(channel: ChatChannel): string {
  return channel === 'meeting:A03' ? 'Kênh: Phòng họp A03' : 'Kênh: Gần bạn (7m)';
}


/**
 * Pure chat visibility & proximity filter.
 *
 * Architecture Note (Demo vs Production):
 * - In local demo mode (`MockNetworkAdapter`), proximity (~7m) and private room (`meeting:A03`)
 *   filtering are enforced client-side using this pure function.
 * - In future Firebase / WebSocket multiplayer adapters, the authoritative server/security rules
 *   must enforce room channel membership and spatial proximity delivery server-side.
 */
export function shouldDeliverChatMessage(
  message: ChatMessage,
  recipient: ChatRecipientContext,
): boolean {
  const msgChannel: ChatChannel = message.channel ?? 'proximity';

  // Local player always sees their own sent messages
  if (message.senderId === recipient.playerId) {
    return true;
  }

  // System announcements deliver when matching active channel or global proximity
  if (message.isSystem) {
    return msgChannel === recipient.activeChannel || msgChannel === 'proximity';
  }

  const recipientInMeeting =
    recipient.activeChannel === 'meeting:A03' || recipient.zoneId === 'A03';

  // Private Meeting Room A03 channel isolation
  if (msgChannel === 'meeting:A03') {
    return recipientInMeeting;
  }

  // Proximity messages outside A03 never leak into the private A03 meeting channel
  if (recipientInMeeting) {
    return false;
  }

  // Open-office proximity distance check (~7m)
  if (typeof message.senderX === 'number' && typeof message.senderZ === 'number') {
    const dist = Math.hypot(message.senderX - recipient.x, message.senderZ - recipient.z);
    return dist <= PROXIMITY_CHAT_RADIUS_M;
  }

  return true;
}

/**
 * Deduplicates chat messages by ID while preserving chronological order and bounding history length.
 */
export function appendUniqueChatMessage(
  existing: readonly ChatMessage[],
  incoming: ChatMessage,
  maxItems = 50,
): ChatMessage[] {
  if (existing.some((m) => m.id === incoming.id)) {
    return existing as ChatMessage[];
  }
  const next = [...existing, incoming];
  return next.length > maxItems ? next.slice(next.length - maxItems) : next;
}

export function sanitizeChatMessage(raw: string, maxLength = 140): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}
