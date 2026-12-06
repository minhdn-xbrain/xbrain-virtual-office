import { ITEM_RANKS, type ItemRank } from './itemRank';
import { CATALOG_CATEGORIES, type CatalogCategory } from './inventory';

export const MAX_VERSIONED_CATALOG_CHANGES = 300;
export const CATALOG_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export interface CatalogPublishRequest {
  itemId: string;
  templateId: string;
  expectedVersion: number;
  nameVi: string;
  descriptionVi: string;
  nameEn?: string;
  descriptionEn?: string;
  edition?: string;
  category?: CatalogCategory;
  rank: ItemRank;
  price: number;
  primary: string;
  secondary: string;
  accent: string;
  shop: boolean;
  allowEnhance?: boolean;
  allowRecycle?: boolean;
  allowGift?: boolean;
  allowTrade?: boolean;
  allowDrop?: boolean;
  collectionIds?: string[];
  retired: boolean;
}
export const MAX_CATALOG_DRAFTS = 20;
export type CatalogDraftRequest = { itemId: string; definition: CatalogPublishRequest | null };
export type CatalogRevision = Omit<CatalogPublishRequest, 'expectedVersion'> & { version: number };
const isHex = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const optionalText = (value: unknown, length: number) =>
  value === undefined || (typeof value === 'string' && value.trim().length > 0 && value.length <= length);
export function isCatalogPublishRequest(value: unknown): value is CatalogPublishRequest {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<CatalogPublishRequest>;
  return (
    typeof row.itemId === 'string' &&
    CATALOG_ID_PATTERN.test(row.itemId) &&
    typeof row.templateId === 'string' &&
    CATALOG_ID_PATTERN.test(row.templateId) &&
    typeof row.expectedVersion === 'number' &&
    Number.isSafeInteger(row.expectedVersion) &&
    row.expectedVersion >= 0 &&
    typeof row.nameVi === 'string' &&
    row.nameVi.trim().length > 0 &&
    row.nameVi.length <= 80 &&
    typeof row.descriptionVi === 'string' &&
    row.descriptionVi.trim().length > 0 &&
    row.descriptionVi.length <= 500 &&
    optionalText(row.nameEn, 80) &&
    optionalText(row.descriptionEn, 500) &&
    optionalText(row.edition, 40) &&
    (row.category === undefined || CATALOG_CATEGORIES.includes(row.category)) &&
    ITEM_RANKS.includes(row.rank as ItemRank) &&
    typeof row.price === 'number' &&
    Number.isSafeInteger(row.price) &&
    row.price >= 0 &&
    row.price <= 100_000 &&
    [row.primary, row.secondary, row.accent].every(isHex) &&
    typeof row.shop === 'boolean' &&
    typeof row.retired === 'boolean' &&
    [row.allowGift, row.allowTrade, row.allowDrop].every(
      (value) => value === undefined || typeof value === 'boolean',
    ) &&
    (row.allowEnhance === undefined || typeof row.allowEnhance === 'boolean') &&
    (row.allowRecycle === undefined || typeof row.allowRecycle === 'boolean') &&
    (row.collectionIds === undefined ||
      (Array.isArray(row.collectionIds) &&
        row.collectionIds.length <= 8 &&
        row.collectionIds.every((id) => typeof id === 'string' && CATALOG_ID_PATTERN.test(id)) &&
        new Set(row.collectionIds).size === row.collectionIds.length))
  );
}
export function isCatalogRevisionHistory(value: unknown): value is CatalogRevision[] {
  if (!Array.isArray(value) || value.length > MAX_VERSIONED_CATALOG_CHANGES) return false;
  const head = new Map<string, CatalogRevision>();
  for (const entry of value) {
    if (
      !entry ||
      !Number.isSafeInteger(entry.version) ||
      entry.version < 1 ||
      !isCatalogPublishRequest({ ...entry, expectedVersion: entry.version - 1 })
    )
      return false;
    const previous = head.get(entry.itemId);
    if (previous && (previous.version + 1 !== entry.version || previous.templateId !== entry.templateId)) return false;
    head.set(entry.itemId, entry);
  }
  return true;
}
