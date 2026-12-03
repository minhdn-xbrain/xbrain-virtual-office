export type VoxelBaseModelId =
  | 'plant_cactus'
  | 'plant_bonsai'
  | 'plant_monstera'
  | 'lamp_modern'
  | 'lamp_retro'
  | 'figure_robot'
  | 'figure_cat'
  | 'mug_artisan'
  | 'book_stack'
  | 'photo_frame'
  | 'mini_speaker'
  | 'globe'
  | 'pet_corgi'
  | 'pet_cat'
  | 'pet_shiba'
  | 'pet_duck'
  | 'seasonal_lantern'
  | 'seasonal_tree'
  | 'seasonal_banner'
  | 'gift_box';

export interface VoxelModelPalette {
  primary: string;
  secondary: string;
  accent: string;
}

export interface VoxelBoxSpecData {
  pos: [number, number, number];
  scale: [number, number, number];
  rotY?: number;
  color: string;
}
