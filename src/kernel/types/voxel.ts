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
  | 'mini_fan'
  | 'digital_clock'
  | 'aquarium'
  | 'desk_radio'
  | 'living_plant'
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

export type VoxelPrimitive = 'box' | 'chamfer' | 'bevel' | 'soft' | 'panel' | 'cylinder' | 'cone';

export type VoxelMaterial =
  | 'oak'
  | 'walnut'
  | 'paintedWood'
  | 'powderCoat'
  | 'brushedMetal'
  | 'mattePlastic'
  | 'glossyPlastic'
  | 'fabric'
  | 'ceramic'
  | 'stone'
  | 'paper'
  | 'foliage'
  | 'soil'
  | 'screen'
  | 'glass'
  | 'frostedGlass'
  | 'leather'
  | 'fur';

export interface VoxelBoxSpecData {
  pos: [number, number, number];
  scale: [number, number, number];
  rotY?: number;
  color: string;
  primitive?: VoxelPrimitive;
  material?: VoxelMaterial;
  detail?: boolean;
  rotX?: number;
  rotZ?: number;
}
