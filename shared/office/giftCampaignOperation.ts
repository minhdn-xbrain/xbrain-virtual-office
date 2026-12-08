import type { EconomyCommandEnvelope, OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import {
  giftLifetimeMs,
  ASSET_GIFT_MESSAGE_LIMIT,
  ASSET_GIFT_WRAPPINGS,
  GIFT_CAMPAIGN_ID,
  GIFT_CAMPAIGN_MAX_QUANTITY,
  GIFT_CAMPAIGN_MAX_RECIPIENTS,
  type AssetGift,
  type AssetGiftParty,
} from '../../src/kernel/types/assetGift';
import { getItemDefinition } from '../../src/modules/inventory/domain/itemCatalog';
import { projectGiftBox } from './assetGiftOperation';

export async function prepareGiftCampaign(options: {
  command: EconomyCommandEnvelope<'LAUNCH_GIFT_CAMPAIGN'>;
  sender: AssetGiftParty;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  now: number;
  campaignExists: (id: string) => Promise<boolean>;
  findRecipient: (username: string) => Promise<AssetGiftParty | null>;
  loadProfile: (id: string) => Promise<PlayerProfileState>;
}) {
  const { command, sender, profile, world, now } = options;
  const fail = (errorVi: string) => ({ ok: false as const, errorVi });
  const input = command.payload;
  if (
    command.playerId !== sender.id ||
    profile.playerId !== sender.id ||
    !input ||
    typeof input.campaignId !== 'string' ||
    !GIFT_CAMPAIGN_ID.test(input.campaignId) ||
    typeof input.itemId !== 'string' ||
    !Number.isSafeInteger(input.quantity) ||
    input.quantity < 1 ||
    input.quantity > GIFT_CAMPAIGN_MAX_QUANTITY ||
    !ASSET_GIFT_WRAPPINGS.includes(input.wrapping) ||
    typeof input.message !== 'string' ||
    input.message.length > ASSET_GIFT_MESSAGE_LIMIT ||
    !Array.isArray(input.usernames) ||
    !input.usernames.length ||
    input.usernames.length > GIFT_CAMPAIGN_MAX_RECIPIENTS ||
    input.usernames.some((name) => typeof name !== 'string' || !/^[\w.-]{1,80}$/.test(name.trim()))
  ) {
    return fail('Thông tin chiến dịch không hợp lệ.');
  }
  const item = getItemDefinition(input.itemId, world.catalogRevisions);
  if (!item?.consumable || item.category !== 'gift' || !item.capabilities.gift || item.lifecycle !== 'active')
    return fail('Chỉ chọn quà tiêu hao đang hoạt động.');
  if (await options.campaignExists(input.campaignId)) return fail('Mã chiến dịch đã được dùng.');
  const usernames = input.usernames.map((name) => name.trim().toLowerCase());
  if (new Set(usernames).size !== usernames.length) return fail('Danh sách người nhận bị trùng.');
  const recipients = await Promise.all(usernames.map((username) => options.findRecipient(username)));
  const ids = new Set<string>();
  for (const recipient of recipients) {
    if (!recipient || recipient.id === sender.id || ids.has(recipient.id))
      return fail('Danh sách có tài khoản không hợp lệ.');
    ids.add(recipient.id);
  }
  const profiles = await Promise.all([...ids].map(options.loadProfile));
  if (profiles.some((peer) => peer.acceptsAssetGifts === false))
    return fail('Một người trong danh sách đã tắt nhận quà; chưa gửi cho ai.');
  const gifts: AssetGift[] = recipients.map((recipient) => ({
    id: crypto.randomUUID(),
    campaignId: input.campaignId,
    sender,
    recipient: recipient!,
    source: 'shop',
    totalPaid: 0,
    lines: [{ itemId: item.id, nameVi: item.nameVi, quantity: input.quantity, unitPrice: 0 }],
    message: input.message.trim(),
    wrapping: input.wrapping,
    recognition: 'celebration',
    status: 'pending',
    createdAt: now,
    expiresAt: now + giftLifetimeMs(world.commercePolicy?.giftLifetimeDays),
    settledAt: null,
  }));
  return {
    ok: true as const,
    gifts,
    profile: { ...profile, assetGifts: projectGiftBox([...(profile.assetGifts ?? []), ...gifts], sender.id) },
    world: {
      ...world,
      auditLogs: [
        ...world.auditLogs,
        {
          id: JSON.stringify(['gift-campaign', sender.id, command.idempotencyKey]),
          timestamp: now,
          actorId: sender.id,
          action: command.type,
          detail: JSON.stringify({
            campaignId: input.campaignId,
            itemId: item.id,
            recipients: gifts.length,
            quantity: input.quantity,
          }),
        },
      ].slice(-250),
    },
  };
}
