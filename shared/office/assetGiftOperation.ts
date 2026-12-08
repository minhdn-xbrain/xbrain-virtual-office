import type { ProfileDraft } from '../../src/kernel/contracts/OfficeTransaction';
import type { EconomyCommandEnvelope, OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import {
  ASSET_GIFT_MAX_PENDING_PER_SENDER,
  type AssetGift,
  type AssetGiftParty,
  type AssetGiftRequest,
  type AssetGiftDecision,
} from '../../src/kernel/types/assetGift';
import { createEconomyPort } from '../../src/modules/economy/services/walletPort';
import { createInventoryPort } from '../../src/modules/inventory/services/inventoryPort';
import { createAssetGift, settleAssetGift } from '../../src/modules/social/services/assetGiftTransfer';

export type AssetCommand =
  | { type: 'THANK_ASSET_GIFT'; payload: { giftId: string } }
  | { type: 'SEND_ASSET_GIFT'; payload: AssetGiftRequest }
  | { type: 'SETTLE_ASSET_GIFT'; payload: { giftId: string; decision: AssetGiftDecision } };
export const isAssetCommand = (command: EconomyCommandEnvelope): command is EconomyCommandEnvelope & AssetCommand =>
  command.type === 'SEND_ASSET_GIFT' || command.type === 'SETTLE_ASSET_GIFT' || command.type === 'THANK_ASSET_GIFT';

export function projectGiftBox(gifts: readonly AssetGift[], actorId: string): AssetGift[] {
  return gifts
    .filter((gift) => gift.sender.id === actorId || gift.recipient.id === actorId)
    .sort(
      (a, b) =>
        Number(b.status === 'pending') - Number(a.status === 'pending') ||
        b.createdAt - a.createdAt ||
        b.id.localeCompare(a.id),
    )
    .slice(0, 100);
}

export async function prepareAssetGiftOperation(options: {
  command: EconomyCommandEnvelope & AssetCommand;
  actor: AssetGiftParty;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  now: number;
  canBuy: boolean;
  findRecipient(username: string): Promise<AssetGiftParty | null>;
  findRecipientById(id: string): Promise<AssetGiftParty | null>;
  pendingSentCount(senderId: string): Promise<number>;
  isActiveTradeParty(id: string): Promise<boolean>;
  findGift(id: string, viewerId: string): Promise<AssetGift | null>;
  loadProfile(id: string): Promise<PlayerProfileState>;
}) {
  const { actor, profile, command, now } = options;
  const fail = (errorVi: string) => ({ ok: false as const, errorVi });
  if (profile.playerId !== actor.id || command.playerId !== actor.id) return fail('Phiên không còn hợp lệ.');

  let recipient: AssetGiftParty | null = null;
  let beforeGift: AssetGift | null = null;
  if (!command.payload || typeof command.payload !== 'object') return fail('Thông tin quà không hợp lệ.');
  if (command.type === 'SEND_ASSET_GIFT') {
    const { recipientUsername: supplied, recipientId } = command.payload;
    if (
      recipientId !== undefined
        ? typeof recipientId !== 'string' || !recipientId || recipientId.length > 180 || supplied !== undefined
        : typeof supplied !== 'string' || !/^[\w.-]{1,80}$/.test(supplied.trim())
    )
      return fail('Người nhận không hợp lệ.');
    if ((await options.pendingSentCount(actor.id)) >= ASSET_GIFT_MAX_PENDING_PER_SENDER)
      return fail('Bạn có quá nhiều quà đang chờ nhận.');
    recipient =
      recipientId !== undefined
        ? await options.findRecipientById(recipientId)
        : await options.findRecipient(supplied!.trim().toLowerCase());
    if (!recipient || actor.id === recipient.id) return fail('Không tìm thấy đồng nghiệp có thể nhận quà.');
  } else {
    if (typeof command.payload.giftId !== 'string' || !/^[\w:-]{1,180}$/.test(command.payload.giftId)) {
      return fail('Không tìm thấy quà.');
    }
    beforeGift = await options.findGift(command.payload.giftId, actor.id);
    if (!beforeGift || (beforeGift.sender.id !== actor.id && beforeGift.recipient.id !== actor.id))
      return fail('Không tìm thấy quà.');
    if (command.type === 'THANK_ASSET_GIFT') {
      if (
        beforeGift.recipient.id !== actor.id ||
        beforeGift.status !== 'claimed' ||
        beforeGift.thankedAt != null ||
        beforeGift.trade
      ) {
        return fail('Chỉ người nhận mới có thể gửi lời cảm ơn một lần cho quà đã nhận.');
      }
      const gift = { ...beforeGift, thankedAt: now };
      return {
        ok: true as const,
        gift,
        beforeGift,
        coinsDelta: 0,
        peerChange: null,
        profile: {
          ...profile,
          assetGifts: projectGiftBox(
            [...(profile.assetGifts ?? []).filter((entry) => entry.id !== gift.id), gift],
            actor.id,
          ),
        },
      };
    }
    if (
      command.payload.decision === 'claim' &&
      beforeGift.trade &&
      !(await options.isActiveTradeParty(beforeGift.sender.id))
    ) {
      return fail('Người đề nghị trao đổi không còn hoạt động.');
    }
  }
  const peerId =
    recipient?.id ?? (beforeGift!.sender.id === actor.id ? beforeGift!.recipient.id : beforeGift!.sender.id);
  const peer = await options.loadProfile(peerId);
  if (peer.playerId !== peerId) return fail('Không tìm thấy đồng nghiệp.');
  const original = new Map([
    [actor.id, profile],
    [peerId, peer],
  ]);
  const drafts = new Map(original);
  const draft: ProfileDraft = {
    read(id) {
      const person = drafts.get(id);
      if (!person) throw new Error('Profile is outside the gift participants');
      return person;
    },
    write(id, next) {
      if (!original.has(id) || next.playerId !== id) throw new Error('Profile is outside the gift participants');
      drafts.set(id, next);
    },
  };
  const access = {
    inventory: createInventoryPort(draft, options.world.catalogRevisions, options.world),
    economy: createEconomyPort(draft),
  };
  const result =
    command.type === 'SEND_ASSET_GIFT' && recipient
      ? createAssetGift({
          id: crypto.randomUUID(),
          sender: actor,
          recipient,
          recipientProfile: peer,
          request: command.payload,
          at: now,
          commandKey: command.idempotencyKey,
          access,
          canBuy: options.canBuy,
          lifetimeDays: options.world.commercePolicy?.giftLifetimeDays,
        })
      : command.type === 'SETTLE_ASSET_GIFT' && beforeGift
        ? settleAssetGift({ actorId: actor.id, gift: beforeGift, decision: command.payload.decision, at: now, access })
        : fail('Thông tin quà không hợp lệ.');
  if (!result.ok) return result;
  const next = draft.read(actor.id);
  return {
    ...result,
    beforeGift,
    profile: {
      ...next,
      assetGifts: projectGiftBox(
        [...(profile.assetGifts ?? []).filter((gift) => gift.id !== result.gift.id), result.gift],
        actor.id,
      ),
    },
    peerChange: draft.read(peerId) === peer ? null : { before: peer, after: draft.read(peerId) },
  };
}
