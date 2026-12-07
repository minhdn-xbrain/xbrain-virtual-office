import type { AssetGift, AssetGiftStatus } from '../../../kernel/types/assetGift';

export type GiftMailboxDirection = 'inbox' | 'outbox';
export type GiftMailboxFilter = AssetGiftStatus | 'all';

export function isGiftPastDue(gift: AssetGift, now: number) {
  return gift.status === 'pending' && now >= gift.expiresAt;
}

export function selectGiftMailbox(
  gifts: readonly AssetGift[],
  actorId: string | undefined,
  direction: GiftMailboxDirection,
  filter: GiftMailboxFilter,
  now: number,
) {
  const mailbox = actorId
    ? gifts.filter((gift) => gift[direction === 'inbox' ? 'recipient' : 'sender'].id === actorId)
    : [];
  return {
    empty: mailbox.length === 0,
    visibleGifts:
      filter === 'all'
        ? mailbox
        : mailbox.filter((gift) => (isGiftPastDue(gift, now) ? 'expired' : gift.status) === filter),
  };
}
