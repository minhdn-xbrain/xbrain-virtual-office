import { create } from 'zustand';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import { createCommerceActions } from '../services/clientActions';

export type ShopTabId = 'shop' | 'inventory' | 'pets' | 'history';

let officeClient: OfficeClientPort;

export function connectCommerceClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface CommerceState extends ReturnType<typeof createCommerceActions> {
  activeShopTab: ShopTabId;
  setActiveShopTab: (tab: ShopTabId) => void;
}

export const useCommerceStore = create<CommerceState>((set) => ({
  activeShopTab: 'shop',

  setActiveShopTab: (tab) => set({ activeShopTab: tab }),
  ...createCommerceActions(() => officeClient),
}));
