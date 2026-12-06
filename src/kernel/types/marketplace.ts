import type { AssetSelection, InventoryAsset } from './inventoryAsset';

export const MARKET_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export const MARKET_MAX_PRICE = 100_000;
export const MARKET_FEE_PERCENT = 5;
export const MARKET_MAX_OPEN_PER_SELLER = 20;
export const MARKET_RESULT_LIMIT = 100;

export type MarketStatus = 'open' | 'sold' | 'cancelled' | 'expired';
export type MarketDecision = 'buy' | 'cancel' | 'reclaim-expired';
export interface MarketListRequest {
  itemId: string;
  quantity: number;
  price: number;
  instance?: AssetSelection;
  partial?: boolean;
}
export interface MarketSettlementRequest {
  listingId: string;
  decision: MarketDecision;
  purchase?: { quantity: number; revision: number };
}

export interface MarketListing extends Omit<MarketListRequest, 'instance' | 'partial'> {
  partial?: { originalQuantity: number; originalPrice: number; revision: number } | null;
  heldAsset?: InventoryAsset | null;
  enhancement?: number | null;
  feePercent?: number;
  id: string;
  sellerId: string;
  sellerName: string;
  itemName: string;
  status: MarketStatus;
  createdAt: number;
  expiresAt: number;
  settledAt: number | null;
}

export function quoteMarketQuantity(listing: MarketListing, quantity: number) {
  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > listing.quantity ||
    (!listing.partial && quantity !== listing.quantity)
  )
    return null;
  const total = Math.floor((listing.price * quantity) / listing.quantity);
  return total >= quantity || !listing.partial ? total : null;
}
