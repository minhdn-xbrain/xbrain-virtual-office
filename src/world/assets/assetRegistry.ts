import type { ZoneDefinition } from '../../kernel/types/zone';
import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../kernel/types/voxel';
import {
  ALL_ASSET_PACK_IDS,
  type AssetDefinition,
  type AssetPackId,
  type AssetPackModule,
  type AssetRegistryStats,
} from './assetTypes';

export const ASSET_DEFINITIONS: Readonly<Record<VoxelBaseModelId, AssetDefinition>> = {
  plant_cactus: {
    id: 'plant_cactus',
    packId: 'plants',
    displayLabel: 'Xương rồng chậu gốm',
    boundingSize: [0.18, 0.3, 0.14],
    defaultFinish: { primitive: 'bevel', material: 'foliage' },
    supportsEnhancement: true,
  },
  plant_bonsai: {
    id: 'plant_bonsai',
    packId: 'plants',
    displayLabel: 'Bonsai để bàn',
    boundingSize: [0.24, 0.29, 0.16],
    defaultFinish: { primitive: 'bevel', material: 'foliage' },
    supportsEnhancement: true,
  },
  plant_monstera: {
    id: 'plant_monstera',
    packId: 'plants',
    displayLabel: 'Monstera nhiệt đới',
    boundingSize: [0.24, 0.3, 0.22],
    defaultFinish: { primitive: 'bevel', material: 'foliage' },
    supportsEnhancement: true,
  },
  living_plant: {
    id: 'living_plant',
    packId: 'plants',
    displayLabel: 'Cây xanh văn phòng',
    boundingSize: [0.18, 0.24, 0.18],
    defaultFinish: { primitive: 'bevel', material: 'foliage' },
    supportsEnhancement: true,
  },
  lamp_modern: {
    id: 'lamp_modern',
    packId: 'lighting',
    displayLabel: 'Đèn bàn hiện đại',
    boundingSize: [0.16, 0.3, 0.22],
    defaultFinish: { primitive: 'chamfer', material: 'powderCoat' },
    supportsEnhancement: true,
  },
  lamp_retro: {
    id: 'lamp_retro',
    packId: 'lighting',
    displayLabel: 'Đèn bàn cổ điển',
    boundingSize: [0.18, 0.32, 0.18],
    defaultFinish: { primitive: 'chamfer', material: 'brushedMetal' },
    supportsEnhancement: true,
  },
  mini_fan: {
    id: 'mini_fan',
    packId: 'electronics',
    displayLabel: 'Quạt mini để bàn',
    boundingSize: [0.2, 0.29, 0.18],
    defaultFinish: { primitive: 'chamfer', material: 'powderCoat' },
    supportsEnhancement: true,
  },
  digital_clock: {
    id: 'digital_clock',
    packId: 'electronics',
    displayLabel: 'Đồng hồ LED để bàn',
    boundingSize: [0.25, 0.15, 0.11],
    defaultFinish: { primitive: 'bevel', material: 'oak' },
    supportsEnhancement: true,
  },
  aquarium: {
    id: 'aquarium',
    packId: 'electronics',
    displayLabel: 'Bể cá mini',
    boundingSize: [0.3, 0.26, 0.19],
    defaultFinish: { primitive: 'chamfer', material: 'powderCoat' },
    supportsEnhancement: true,
  },
  desk_radio: {
    id: 'desk_radio',
    packId: 'electronics',
    displayLabel: 'Radio cổ điển',
    boundingSize: [0.25, 0.25, 0.14],
    defaultFinish: { primitive: 'bevel', material: 'paintedWood' },
    supportsEnhancement: true,
  },
  mini_speaker: {
    id: 'mini_speaker',
    packId: 'electronics',
    displayLabel: 'Loa mini để bàn',
    boundingSize: [0.19, 0.16, 0.12],
    defaultFinish: { primitive: 'bevel', material: 'mattePlastic' },
    supportsEnhancement: true,
  },
  figure_robot: {
    id: 'figure_robot',
    packId: 'decor',
    displayLabel: 'Mô hình Robot',
    boundingSize: [0.18, 0.33, 0.12],
    defaultFinish: { primitive: 'chamfer', material: 'powderCoat' },
    supportsEnhancement: true,
  },
  figure_cat: {
    id: 'figure_cat',
    packId: 'decor',
    displayLabel: 'Mèo thần tài',
    boundingSize: [0.16, 0.26, 0.16],
    defaultFinish: { primitive: 'bevel', material: 'ceramic' },
    supportsEnhancement: true,
  },
  mug_artisan: {
    id: 'mug_artisan',
    packId: 'decor',
    displayLabel: 'Cốc gốm thủ công',
    boundingSize: [0.16, 0.14, 0.14],
    defaultFinish: { primitive: 'bevel', material: 'ceramic' },
    supportsEnhancement: true,
  },
  book_stack: {
    id: 'book_stack',
    packId: 'decor',
    displayLabel: 'Chồng sách nghệ thuật',
    boundingSize: [0.2, 0.13, 0.16],
    defaultFinish: { primitive: 'chamfer', material: 'fabric' },
    supportsEnhancement: true,
  },
  photo_frame: {
    id: 'photo_frame',
    packId: 'decor',
    displayLabel: 'Khung ảnh để bàn',
    boundingSize: [0.17, 0.2, 0.1],
    defaultFinish: { primitive: 'chamfer', material: 'paintedWood' },
    supportsEnhancement: true,
  },
  globe: {
    id: 'globe',
    packId: 'decor',
    displayLabel: 'Quả địa cầu',
    boundingSize: [0.18, 0.24, 0.14],
    defaultFinish: { primitive: 'chamfer', material: 'mattePlastic' },
    supportsEnhancement: true,
  },
  gift_box: {
    id: 'gift_box',
    packId: 'decor',
    displayLabel: 'Hộp quà kỷ niệm',
    boundingSize: [0.18, 0.21, 0.18],
    defaultFinish: { primitive: 'bevel', material: 'paper' },
    supportsEnhancement: true,
  },
  pet_corgi: {
    id: 'pet_corgi',
    packId: 'pets',
    displayLabel: 'Corgi văn phòng',
    boundingSize: [0.28, 0.42, 0.44],
    supportsEnhancement: false,
  },
  pet_cat: {
    id: 'pet_cat',
    packId: 'pets',
    displayLabel: 'Mèo tam thể',
    boundingSize: [0.26, 0.42, 0.4],
    supportsEnhancement: false,
  },
  pet_shiba: {
    id: 'pet_shiba',
    packId: 'pets',
    displayLabel: 'Shiba Inu',
    boundingSize: [0.28, 0.46, 0.44],
    supportsEnhancement: false,
  },
  pet_duck: {
    id: 'pet_duck',
    packId: 'pets',
    displayLabel: 'Vịt vàng vui vẻ',
    boundingSize: [0.24, 0.42, 0.34],
    supportsEnhancement: false,
  },
  seasonal_lantern: {
    id: 'seasonal_lantern',
    packId: 'seasonal',
    displayLabel: 'Đèn lồng lễ hội',
    boundingSize: [0.18, 0.33, 0.18],
    defaultFinish: { primitive: 'bevel', material: 'paper' },
    supportsEnhancement: true,
  },
  seasonal_tree: {
    id: 'seasonal_tree',
    packId: 'seasonal',
    displayLabel: 'Cây trang trí mùa lễ',
    boundingSize: [0.25, 0.48, 0.25],
    defaultFinish: { primitive: 'bevel', material: 'foliage' },
    supportsEnhancement: true,
  },
  seasonal_banner: {
    id: 'seasonal_banner',
    packId: 'seasonal',
    displayLabel: 'Biểu ngữ lễ hội',
    boundingSize: [0.24, 0.33, 0.1],
    defaultFinish: { primitive: 'bevel', material: 'fabric' },
    supportsEnhancement: true,
  },
};

export interface AssetDescriptorInput {
  readonly id: string;
  readonly baseModel: VoxelBaseModelId;
  readonly scale: number;
  readonly palette: VoxelModelPalette;
}

type PackLoader = () => Promise<AssetPackModule>;

const PACK_LOADERS: Readonly<Record<AssetPackId, PackLoader>> = {
  plants: () => import('./packs/plantsPack').then((m) => m.plantsAssetPack),
  lighting: () => import('./packs/lightingPack').then((m) => m.lightingAssetPack),
  electronics: () => import('./packs/electronicsPack').then((m) => m.electronicsAssetPack),
  decor: () => import('./packs/decorPack').then((m) => m.decorAssetPack),
  pets: () => import('./packs/petsPack').then((m) => m.petsAssetPack),
  seasonal: () => import('./packs/seasonalPack').then((m) => m.seasonalAssetPack),
};

const MAX_CACHE_ENTRIES = 384;

function isAssetPackId(value: string): value is AssetPackId {
  return (ALL_ASSET_PACK_IDS as readonly string[]).includes(value);
}

/**
 * Modular, lazy-loadable Voxel Asset Registry.
 * Separates lightweight AssetDefinition metadata from dynamic pack builders and scaled box caches.
 */
export class VoxelAssetRegistry {
  private readonly loadedPacks = new Map<AssetPackId, AssetPackModule>();
  private readonly inflightLoads = new Map<AssetPackId, Promise<AssetPackModule>>();
  private readonly boxCache = new Map<string, { packId: AssetPackId; boxes: readonly VoxelBoxSpecData[] }>();

  getDefinition(assetId: VoxelBaseModelId): AssetDefinition {
    return ASSET_DEFINITIONS[assetId];
  }

  getAllDefinitions(): readonly AssetDefinition[] {
    return Object.values(ASSET_DEFINITIONS);
  }

  getDefinitionsByPack(packId: AssetPackId): readonly AssetDefinition[] {
    return Object.values(ASSET_DEFINITIONS).filter((def) => def.packId === packId);
  }

  isPackLoaded(packId: AssetPackId): boolean {
    return this.loadedPacks.has(packId);
  }

  getLoadedPacks(): AssetPackId[] {
    return [...this.loadedPacks.keys()];
  }

  registerPackSync(pack: AssetPackModule): void {
    this.loadedPacks.set(pack.packId, pack);
  }

  async preloadAssetPack(packId: AssetPackId): Promise<AssetPackModule> {
    const existing = this.loadedPacks.get(packId);
    if (existing) return existing;

    const inflight = this.inflightLoads.get(packId);
    if (inflight) return inflight;

    const promise = PACK_LOADERS[packId]()
      .then((mod) => {
        this.loadedPacks.set(packId, mod);
        this.inflightLoads.delete(packId);
        return mod;
      })
      .catch((error) => {
        this.inflightLoads.delete(packId);
        throw error;
      });

    this.inflightLoads.set(packId, promise);
    return promise;
  }

  async preloadZoneAssets(zone: Pick<ZoneDefinition, 'requiredAssetPacks'>): Promise<AssetPackId[]> {
    const validPacks = zone.requiredAssetPacks.filter(isAssetPackId);
    await Promise.all(validPacks.map((packId) => this.preloadAssetPack(packId)));
    return validPacks;
  }

  buildBaseBoxesIfLoaded(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] | null {
    const def = ASSET_DEFINITIONS[baseModel];
    const pack = this.loadedPacks.get(def.packId);
    if (!pack) return null;
    const raw = pack.buildModel(baseModel, palette);
    if (!raw) return null;
    return def.defaultFinish ? raw.map((part) => ({ ...def.defaultFinish, ...part })) : raw;
  }

  async resolveAssetBoxes(descriptor: AssetDescriptorInput): Promise<readonly VoxelBoxSpecData[]> {
    const key = this.cacheKey(descriptor);
    const cached = this.boxCache.get(key);
    if (cached) return cached.boxes;

    const def = ASSET_DEFINITIONS[descriptor.baseModel];
    const pack = await this.preloadAssetPack(def.packId);
    const raw = pack.buildModel(descriptor.baseModel, descriptor.palette) ?? [];
    const finished = def.defaultFinish ? raw.map((part) => ({ ...def.defaultFinish, ...part })) : raw;
    return this.storeScaledVariant(key, def.packId, finished, descriptor.scale);
  }

  getCachedOrBuildSync(
    descriptor: AssetDescriptorInput,
    fallbackBuilder: (baseModel: VoxelBaseModelId, palette: VoxelModelPalette) => VoxelBoxSpecData[],
  ): readonly VoxelBoxSpecData[] {
    const key = this.cacheKey(descriptor);
    const cached = this.boxCache.get(key);
    if (cached) return cached.boxes;

    const def = ASSET_DEFINITIONS[descriptor.baseModel];
    const raw =
      this.buildBaseBoxesIfLoaded(descriptor.baseModel, descriptor.palette) ??
      fallbackBuilder(descriptor.baseModel, descriptor.palette);
    return this.storeScaledVariant(key, def.packId, raw, descriptor.scale);
  }

  disposeAssetPack(packId: AssetPackId): void {
    this.loadedPacks.delete(packId);
    for (const [key, entry] of this.boxCache.entries()) {
      if (entry.packId === packId) {
        this.boxCache.delete(key);
      }
    }
  }

  clearCache(): void {
    this.boxCache.clear();
  }

  getStats(): AssetRegistryStats {
    return {
      loadedPacks: this.getLoadedPacks(),
      cachedVariants: this.boxCache.size,
      definitionCount: Object.keys(ASSET_DEFINITIONS).length,
    };
  }

  private cacheKey(descriptor: AssetDescriptorInput): string {
    return `${descriptor.id}|${descriptor.baseModel}|${descriptor.scale}|${descriptor.palette.primary}|${descriptor.palette.secondary}|${descriptor.palette.accent}`;
  }

  private storeScaledVariant(
    key: string,
    packId: AssetPackId,
    raw: readonly VoxelBoxSpecData[],
    scale: number,
  ): readonly VoxelBoxSpecData[] {
    const scaled: VoxelBoxSpecData[] = raw.map((b) => ({
      ...b,
      pos: [b.pos[0] * scale, b.pos[1] * scale, b.pos[2] * scale],
      scale: [b.scale[0] * scale, b.scale[1] * scale, b.scale[2] * scale],
    }));

    if (this.boxCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.boxCache.keys().next().value;
      if (oldest !== undefined) this.boxCache.delete(oldest);
    }
    this.boxCache.set(key, { packId, boxes: scaled });
    return scaled;
  }
}

export const voxelAssetRegistry = new VoxelAssetRegistry();
