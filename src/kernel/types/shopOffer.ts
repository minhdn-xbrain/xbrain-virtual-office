import type { SeasonalEventId } from './activity';
import { getLocalDateKey } from './dateKeys';

export const SHOP_ROTATIONS = ['permanent', 'once', 'weekend', 'month-start'] as const;
export type ShopRotation = (typeof SHOP_ROTATIONS)[number];
export const SHOP_OFFER_EVENTS = ['tet', 'christmas', 'birthday'] as const;
export type ShopOfferEvent = (typeof SHOP_OFFER_EVENTS)[number];

export function shopOfferIsOpen(offer: ShopOffer, at: number, timeZone?: string, event: SeasonalEventId = 'normal') {
  if (!offer.active || at < offer.startsAt || at >= offer.endsAt || (offer.eventId && offer.eventId !== event))
    return false;
  if (!offer.rotation || offer.rotation === 'once' || offer.rotation === 'permanent') return true;
  const date = getLocalDateKey(at, timeZone);
  if (offer.rotation === 'month-start') return Number(date.slice(-2)) <= 7;
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 6 || day === 0;
}

export const SHOP_OFFER_SECTIONS = ['featured', 'seasonal', 'collection'] as const;
export type ShopOfferSection = (typeof SHOP_OFFER_SECTIONS)[number];
export const SHOP_OFFER_MAX_PRICE = 100_000;
export const SHOP_OFFER_MAX_STOCK = 100_000;
export const SHOP_OFFER_MAX_DURATION_MINUTES = 43_200;
export const SHOP_OFFER_LIST_LIMIT = 100;

export const SHOP_OFFER_MAX_BUNDLE_LINES = 8;
export interface ShopOfferBundleLine {
  itemId: string;
  quantity: number;
  unitPrice: number;
}
export function shopBundlePrice(lines: readonly ShopOfferBundleLine[]): number {
  return lines.reduce((total, line) => total + line.quantity * line.unitPrice, 0);
}

export interface PublishShopOffer {
  edit?: { offerId: string; revision: number };
  rotation?: ShopRotation;
  eventId?: ShopOfferEvent | null;
  bundleLines?: ShopOfferBundleLine[];
  itemId: string;
  section: ShopOfferSection;
  unitPrice: number;
  stockLimit: number;
  perBuyerLimit: number;
  startsInMinutes: number;
  lastsMinutes: number;
}
export interface ShopOffer {
  rotation?: ShopRotation | null;
  eventId?: ShopOfferEvent | null;
  bundleLines?: ShopOfferBundleLine[] | null;
  id: string;
  itemId: string;
  section: ShopOfferSection;
  unitPrice: number;
  stockLimit: number;
  perBuyerLimit: number;
  sold: number;
  startsAt: number;
  endsAt: number;
  revision: number;
  active: boolean;
}
