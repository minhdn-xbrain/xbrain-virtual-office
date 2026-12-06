import type { CatalogItem, InventoryEntry } from './inventory';

export const ASSET_KINDS = ['stack', 'instance', 'entitlement', 'legacy'] as const;
export const ASSET_SOURCES = [
  'legacy',
  'starter',
  'shop',
  'craft',
  'gift',
  'market',
  'trade',
  'refund',
  'pickup',
  'recycle',
  'admin',
  'other',
] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
export type AssetSource = (typeof ASSET_SOURCES)[number];

export interface ItemDefinition extends CatalogItem {
  ownershipKind: Exclude<AssetKind, 'legacy'>;
  definitionVersion: number;
  lifecycle: 'draft' | 'active' | 'retired';
  collectionIds?: string[];
  binding: 'account' | 'unbound';
  capabilities: {
    drop: boolean;
    enhance: boolean;
    recycle: boolean;
    shop: boolean;
    gift: boolean;
    trade: boolean;
    consume: boolean;
    equip: boolean;
    place: boolean;
    craft: boolean;
    showcase: boolean;
  };
}

export interface AssetSelection {
  assetId: string;
  expectedLevel: number;
}

export interface InventoryAsset extends InventoryEntry {
  assetId: string;
  kind: AssetKind;
  source: AssetSource;
  definitionVersion: number;
  enhancement: number;
}
