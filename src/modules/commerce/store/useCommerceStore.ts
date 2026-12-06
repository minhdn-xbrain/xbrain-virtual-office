import {
  DEFAULT_COMMERCE_POLICY,
  type CommerceMetrics,
  type CommerceEconomyPolicy,
} from '../../../kernel/types/economy';
import type { ShowcaseCard, ShowcasePreference } from '../../../kernel/types/showcase';
import { create } from 'zustand';
import type { ShopOffer } from '../../../kernel/types/shopOffer';
import type { MarketListing } from '../../../kernel/types/marketplace';
import type { ShopOrder } from '../../../kernel/types/inventory';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import { createCommerceActions } from '../services/clientActions';

export type ShopTabId = 'shop' | 'inventory' | 'pets' | 'collections' | 'crafting' | 'gifts' | 'market' | 'history';

let officeClient: OfficeClientPort;

export function connectCommerceClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface CommerceState extends ReturnType<typeof createCommerceActions> {
  activeShopTab: ShopTabId;
  commerceMetrics: CommerceMetrics | null;
  commercePolicy: CommerceEconomyPolicy;
  showcase: ShowcasePreference | null;
  publicShowcases: readonly ShowcaseCard[];
  wishlistItemIds: readonly string[];
  recentShopOrders: readonly ShopOrder[];
  discoveredCatalogItemIds: readonly string[];
  claimedCollectionIds: readonly string[];
  marketListings: readonly MarketListing[];
  shopOffers: readonly ShopOffer[];
  setActiveShopTab: (tab: ShopTabId) => void;
}

export const useCommerceStore = create<CommerceState>((set) => ({
  activeShopTab: 'inventory',
  commerceMetrics: null,
  commercePolicy: DEFAULT_COMMERCE_POLICY,
  showcase: null,
  publicShowcases: [],
  wishlistItemIds: [],
  recentShopOrders: [],
  discoveredCatalogItemIds: [],
  claimedCollectionIds: [],
  marketListings: [],
  shopOffers: [],

  setActiveShopTab: (tab) => set({ activeShopTab: tab }),
  ...createCommerceActions(() => officeClient),
}));
