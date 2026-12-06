import type { AssetSelection, InventoryAsset } from './inventoryAsset';
import type { ShopCartLine } from './inventory';

export const ASSET_GIFT_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
export const giftLifetimeMs = (policyDays?: number) =>
  typeof policyDays === 'number' && Number.isInteger(policyDays) && policyDays >= 1 && policyDays <= 90
    ? policyDays * 86_400_000
    : ASSET_GIFT_LIFETIME_MS;
export const ASSET_GIFT_MAX_LINES = 10;
export const ASSET_GIFT_MAX_PENDING_PER_SENDER = 20;
export const ASSET_TRADE_MAX_COINS = 100_000;
export const ASSET_GIFT_MESSAGE_LIMIT = 240;
export const ASSET_GIFT_STATUSES = ['pending', 'claimed', 'declined', 'cancelled', 'expired'] as const;
export const ASSET_GIFT_WRAPPINGS = ['classic', 'celebration'] as const;
export const GIFT_RECOGNITION = [
  'appreciation',
  'teamwork',
  'innovation',
  'achievement',
  'birthday',
  'anniversary',
  'mentorship',
  'project_launch',
  'celebration',
] as const;
export type GiftRecognition = (typeof GIFT_RECOGNITION)[number];
export const GIFT_RECOGNITION_VI: Record<GiftRecognition, string> = {
  appreciation: 'Tri ân',
  teamwork: 'Đồng đội',
  innovation: 'Đổi mới',
  achievement: 'Thành tựu',
  birthday: 'Sinh nhật',
  anniversary: 'Kỷ niệm',
  mentorship: 'Dìu dắt',
  project_launch: 'Ra mắt dự án',
  celebration: 'Chúc mừng',
};
export type AssetGiftStatus = (typeof ASSET_GIFT_STATUSES)[number];
export type AssetGiftWrapping = (typeof ASSET_GIFT_WRAPPINGS)[number];
export type AssetGiftDecision = 'claim' | 'decline' | 'cancel' | 'reclaim-expired';
export type AssetGiftSource = 'inventory' | 'shop';

export interface AssetGiftSelection extends ShopCartLine {
  instance?: AssetSelection;
  expectedUnitPrice?: number;
}

export interface AssetGiftRequest {
  recipientUsername?: string;
  recipientId?: string;
  source: AssetGiftSource;
  lines: AssetGiftSelection[];
  recognition?: GiftRecognition;
  message: string;
  wrapping: AssetGiftWrapping;
  trade?: { requested: AssetGiftSelection[]; offerCoins: number; requestCoins: number };
}
export interface AssetGiftParty {
  id: string;
  displayName: string;
}
export interface AssetGiftLine extends ShopCartLine {
  instance?: AssetSelection | null;
  unitPrice: number;
  nameVi: string;
  heldAsset?: InventoryAsset | null;
  purchasedAsset?: InventoryAsset | null;
}
export const GIFT_CAMPAIGN_MAX_RECIPIENTS = 10;
export const GIFT_CAMPAIGN_MAX_QUANTITY = 5;
export const GIFT_CAMPAIGN_ID = /^[a-z][a-z0-9-]{2,39}$/;
export interface GiftCampaignRequest {
  campaignId: string;
  usernames: string[];
  itemId: string;
  quantity: number;
  message: string;
  wrapping: AssetGiftWrapping;
}

export interface AssetGift {
  campaignId?: string | null;
  recognition?: GiftRecognition | null;
  thankedAt?: number | null;
  shopOffer?: { id: string; revision: number; units: number } | null;
  id: string;
  sender: AssetGiftParty;
  recipient: AssetGiftParty;
  source: AssetGiftSource;
  lines: AssetGiftLine[];
  message: string;
  wrapping: AssetGiftWrapping;
  status: AssetGiftStatus;
  createdAt: number;
  expiresAt: number;
  settledAt: number | null;
  totalPaid: number;
  trade?: { requested: AssetGiftLine[]; offerCoins: number; requestCoins: number } | null;
}
