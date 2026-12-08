import type { AssetGift, AssetGiftParty } from '../../src/kernel/types/assetGift';
import { GIFT_CAMPAIGN_ID } from '../../src/kernel/types/assetGift';
import {
  campaignScheduleSummary,
  MAX_CAMPAIGN_DELAY_MS,
  MAX_CAMPAIGN_LATE_MS,
  MAX_PENDING_CAMPAIGNS,
  validCampaignRequest,
  type GiftCampaignSchedule,
  type GiftCampaignScheduleSummary,
} from '../../src/kernel/types/giftCampaignSchedule';
import type { EconomyCommandEnvelope, OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import { getItemDefinition } from '../../src/modules/inventory/domain/itemCatalog';
import { prepareGiftCampaign } from './giftCampaignOperation';

export async function prepareCampaignSchedule(options: {
  command: EconomyCommandEnvelope<'MANAGE_GIFT_CAMPAIGN'>;
  sender: AssetGiftParty;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  now: number;
  findSchedule: (id: string) => Promise<GiftCampaignSchedule | null>;
  listSchedules: (owner: string) => Promise<GiftCampaignScheduleSummary[]>;
  campaignExists: (id: string) => Promise<boolean>;
  findRecipient: (username: string) => Promise<AssetGiftParty | null>;
  loadProfile: (id: string) => Promise<PlayerProfileState>;
}) {
  const { command, sender, profile, world, now } = options;
  const input = command.payload;
  const fail = (errorVi: string) => ({ ok: false as const, errorVi });
  if (!input || sender.id !== command.playerId || sender.id !== profile.playerId)
    return fail('Phiên chiến dịch không hợp lệ.');
  let row: GiftCampaignSchedule;
  let previous: GiftCampaignSchedule | null = null;
  let gifts: AssetGift[] = [];
  let nextProfile = profile;
  let nextWorld = world;
  const schedules = await options.listSchedules(sender.id);
  if (input.action === 'schedule') {
    if (
      !validCampaignRequest(input.request) ||
      !Number.isSafeInteger(input.at) ||
      input.at <= now ||
      input.at - now > MAX_CAMPAIGN_DELAY_MS
    ) {
      return fail('Chọn thông tin hợp lệ và giờ phát trong 30 ngày tới.');
    }
    if (
      (await options.findSchedule(input.request.campaignId)) ||
      (await options.campaignExists(input.request.campaignId))
    )
      return fail('Mã chiến dịch đã dùng.');
    if (schedules.filter((entry) => entry.status === 'scheduled').length >= MAX_PENDING_CAMPAIGNS)
      return fail('Đã đạt giới hạn lịch đang chờ.');
    const item = getItemDefinition(input.request.itemId, world.catalogRevisions);
    if (!item?.consumable || !item.capabilities.gift || item.category !== 'gift' || item.lifecycle !== 'active') {
      return fail('Chỉ chọn quà tiêu hao đang hoạt động.');
    }
    row = {
      id: input.request.campaignId,
      at: input.at,
      ownerId: sender.id,
      createdAt: now,
      recipientCount: input.request.usernames.length,
      request: {
        campaignId: input.request.campaignId,
        itemId: input.request.itemId,
        quantity: input.request.quantity,
        usernames: input.request.usernames.map((name) => name.trim().toLowerCase()),
        message: input.request.message.trim(),
        wrapping: input.request.wrapping,
      },
      status: 'scheduled',
      completedAt: null,
      errorVi: null,
    };
  } else if (input.action === 'cancel' || input.action === 'deliver') {
    if (typeof input.id !== 'string' || !GIFT_CAMPAIGN_ID.test(input.id)) return fail('Mã chiến dịch không hợp lệ.');
    previous = await options.findSchedule(input.id);
    if (!previous || previous.ownerId !== sender.id || previous.status !== 'scheduled')
      return fail('Không tìm thấy lịch đang chờ của bạn.');
    if (input.action === 'cancel') row = { ...previous, status: 'cancelled', completedAt: now };
    else {
      if (now < previous.at) return fail('Chưa tới giờ phát quà.');
      if (now - previous.at > MAX_CAMPAIGN_LATE_MS) {
        row = { ...previous, status: 'failed', completedAt: now, errorVi: 'Đã quá thời hạn phát quà.' };
      } else {
        const launch = await prepareGiftCampaign({
          ...options,
          command: {
            ...command,
            type: 'LAUNCH_GIFT_CAMPAIGN',
            payload: previous.request,
          },
        });
        if (launch.ok) {
          row = { ...previous, status: 'sent', completedAt: now };
          gifts = launch.gifts;
          nextProfile = launch.profile;
          nextWorld = launch.world;
        } else row = { ...previous, status: 'failed', completedAt: now, errorVi: launch.errorVi };
      }
    }
  } else return fail('Thao tác lịch chiến dịch không hợp lệ.');
  const summary = campaignScheduleSummary(row);
  return {
    ok: true as const,
    previous,
    row,
    gifts,
    profile: {
      ...nextProfile,
      campaignSchedules: [summary, ...schedules.filter((entry) => entry.id !== row.id)].slice(0, 100),
    },
    world: {
      ...nextWorld,
      auditLogs: [
        ...nextWorld.auditLogs,
        {
          id: JSON.stringify(['campaign-schedule', sender.id, command.idempotencyKey]),
          timestamp: now,
          actorId: sender.id,
          action: `gift-campaign.${input.action}`,
          detail: JSON.stringify(summary),
        },
      ].slice(-250),
    },
  };
}
