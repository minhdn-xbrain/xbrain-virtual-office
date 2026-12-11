import {
  ASSET_GIFT_MESSAGE_LIMIT,
  ASSET_GIFT_WRAPPINGS,
  GIFT_CAMPAIGN_ID,
  GIFT_CAMPAIGN_MAX_QUANTITY,
  GIFT_CAMPAIGN_MAX_RECIPIENTS,
  type GiftCampaignRequest,
} from './assetGift';

export const CAMPAIGN_STATUSES = ['scheduled', 'sent', 'cancelled', 'failed'] as const;
export const CAMPAIGN_TEMPLATES = {
  celebration: { labelVi: 'Lễ kỷ niệm', wrapping: 'celebration', message: 'Chúc cả nhóm có một ngày thật vui!' },
  appreciation: { labelVi: 'Cảm ơn đồng đội', wrapping: 'classic', message: 'Cảm ơn bạn đã đóng góp cho cả nhóm.' },
  milestone: { labelVi: 'Cột mốc dự án', wrapping: 'celebration', message: 'Chúc mừng cột mốc của dự án!' },
} as const;
export const MAX_PENDING_CAMPAIGNS = 20;
// Cadence of the scheduled Worker in wrangler.jsonc.
export const GIFT_CAMPAIGN_SCHEDULE_CHECK_MINUTES = 15;
export const MAX_CAMPAIGN_DELAY_MS = 30 * 86_400_000;
export const MAX_CAMPAIGN_LATE_MS = 24 * 60 * 60 * 1000;

export type ManageGiftCampaign =
  { action: 'schedule'; at: number; request: GiftCampaignRequest } | { action: 'cancel' | 'deliver'; id: string };

export interface GiftCampaignScheduleSummary {
  id: string;
  at: number;
  createdAt: number;
  recipientCount: number;
  status: (typeof CAMPAIGN_STATUSES)[number];
  completedAt: number | null;
  errorVi: string | null;
}
export interface GiftCampaignSchedule extends GiftCampaignScheduleSummary {
  ownerId: string;
  request: GiftCampaignRequest;
}

export function validCampaignRequest(value: unknown): value is GiftCampaignRequest {
  if (!value || typeof value !== 'object') return false;
  const input = value as GiftCampaignRequest;
  return (
    typeof input.campaignId === 'string' &&
    GIFT_CAMPAIGN_ID.test(input.campaignId) &&
    typeof input.itemId === 'string' &&
    input.itemId.length > 0 &&
    input.itemId.length <= 80 &&
    Number.isInteger(input.quantity) &&
    input.quantity >= 1 &&
    input.quantity <= GIFT_CAMPAIGN_MAX_QUANTITY &&
    ASSET_GIFT_WRAPPINGS.includes(input.wrapping) &&
    typeof input.message === 'string' &&
    input.message.length <= ASSET_GIFT_MESSAGE_LIMIT &&
    Array.isArray(input.usernames) &&
    input.usernames.length > 0 &&
    input.usernames.length <= GIFT_CAMPAIGN_MAX_RECIPIENTS &&
    input.usernames.every((name) => typeof name === 'string' && /^[\w.-]{1,80}$/.test(name.trim())) &&
    new Set(input.usernames.map((name) => name.trim().toLowerCase())).size === input.usernames.length
  );
}

export function campaignScheduleSummary(row: GiftCampaignSchedule): GiftCampaignScheduleSummary {
  const { id, at, createdAt, recipientCount, status, completedAt, errorVi } = row;
  return { id, at, createdAt, recipientCount, status, completedAt, errorVi };
}
