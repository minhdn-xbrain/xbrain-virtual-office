import type { SeasonalEventId } from './activity';
import type { VoxelBaseModelId, VoxelModelPalette } from './voxel';

import type { ItemId } from './actor';
export type CatalogCategory =
  | 'desk_decor'
  | 'pets'
  | 'pet_accessory'
  | 'avatar_style'
  | 'gift'
  | 'seasonal';

export interface CatalogItem {
  id: string;
  nameVi: string;
  descriptionVi: string;
  category: CatalogCategory;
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

export type PetBehaviorMode = 'follow' | 'rest';

export interface EquippedPetLoadout {
  petId: string;
  accessoryId: string | null;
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
