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

const isAssetIdentifier = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= 180;
const isNonnegativeSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function isInventoryAsset(value: unknown): value is InventoryAsset {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const asset = value as Record<string, unknown>;
  return (
    isAssetIdentifier(asset.itemId) &&
    isAssetIdentifier(asset.assetId) &&
    typeof asset.kind === 'string' &&
    (ASSET_KINDS as readonly string[]).includes(asset.kind) &&
    typeof asset.source === 'string' &&
    (ASSET_SOURCES as readonly string[]).includes(asset.source) &&
    isNonnegativeSafeInteger(asset.quantity) &&
    asset.quantity > 0 &&
    isNonnegativeSafeInteger(asset.acquiredAt) &&
    isNonnegativeSafeInteger(asset.definitionVersion) &&
    isNonnegativeSafeInteger(asset.enhancement) &&
    asset.enhancement <= 100 &&
    (asset.kind !== 'instance' || asset.quantity === 1)
  );
}
