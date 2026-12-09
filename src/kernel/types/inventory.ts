import type { ItemRank } from './itemRank';
import type { SeasonalEventId } from './activity';
import type { VoxelBaseModelId, VoxelModelPalette } from './voxel';

import type { ItemId } from './actor';
export const MAX_SHOP_PURCHASE_QUANTITY = 20;
export const MAX_PRIVATE_WISHLIST_ITEMS = 100;
export const MAX_INVENTORY_FAVORITES = 100;
export const MAX_SHOP_CART_LINES = 20;
export const MAX_RECENT_SHOP_ORDERS = 20;

export interface ShopCartLine {
  itemId: ItemId;
  quantity: number;
}

export interface QuotedShopCartLine extends ShopCartLine {
  expectedUnitPrice?: number;
}

export interface ShopOrderLine extends ShopCartLine {
  nameVi: string;
  unitPrice: number;
}

export interface ShopOrder {
  id: string;
  createdAt: number;
  total: number;
  lines: ShopOrderLine[];
}

export const CATALOG_CATEGORIES = [
  'desk_decor',
  'furniture',
  'electronics',
  'avatar_style',
  'avatar_accessory',
  'pets',
  'pet_accessory',
  'pet_supplies',
  'emote',
  'profile_cosmetic',
  'visual_effect',
  'gift',
  'consumable',
  'collectible',
  'material',
  'blueprint',
  'seasonal',
] as const;
export type CatalogCategory = (typeof CATALOG_CATEGORIES)[number];

import type { ItemBehaviorDefinition } from './itemBehavior';

export const MAX_INVENTORY_QUICKBAR = 8;

export interface CatalogItem {
  behaviors?: readonly ItemBehaviorDefinition[];
  id: string;
  nameVi: string;
  descriptionVi: string;
  nameEn?: string;
  descriptionEn?: string;
  edition?: string;
  tags?: string[];
  category: CatalogCategory;
  rank: ItemRank;
  price: number;
  consumable: boolean;
  deskPlaceable?: boolean;
  baseModel: VoxelBaseModelId;
  scale: number;
  palette: VoxelModelPalette;
  /** Optional seasonal event tag */
  seasonalEventId?: SeasonalEventId;
  /** For avatar_style items: optional clothingColorId or accessory unlock */
  avatarStylePayload?: {
    clothingColorId?: string;
    clothingPrimary?: string;
    clothingAccent?: string;
    unlockHeadphones?: boolean;
    unlockGlasses?: boolean;
  };
  /** For pet_accessory items */
  petAccessoryStyle?: PetAccessoryStyle;
}

export interface InventoryEntry {
  itemId: ItemId;
  quantity: number;
  acquiredAt: number;
}

export type PetAccessoryStyle = 'bow' | 'sunglasses' | 'party_hat' | 'scarf' | 'bell';

export type PetBehaviorMode = 'follow' | 'rest' | 'play' | 'happy';

export interface EquippedPetLoadout {
  petId: string;
  petAssetId?: string;
  accessoryId: string | null;
  accessoryAssetId?: string;
  nickname: string;
}

export interface EquippedPetNetworkSnapshot {
  petId: string;
  accessoryId?: string | null;
  nickname?: string;
  behavior: PetBehaviorMode;
  position?: [number, number, number];
  yaw?: number;
}

export interface DeskOwnerRecord {
  ownerId: string;
  ownerName: string;
}
