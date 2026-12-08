import {
  OFFICE_AREA_IDS,
  type ZoneBounds,
  type ZoneBuildableRegion,
  type ZoneDefinition,
  type ZoneDefinitionId,
  type ZoneInstance,
  type ZoneInstanceId,
  type ZoneProtectedRegion,
} from '../../src/kernel/types/zone';

export const DEFAULT_OFFICE_ZONE_DEFINITION_ID: ZoneDefinitionId = 'office-hq-template';
export const DEFAULT_OFFICE_ZONE_INSTANCE_ID: ZoneInstanceId = 'zone:office-main';

export const DEFAULT_OFFICE_ZONE_BOUNDS: ZoneBounds = {
  minX: -16.0,
  maxX: 16.0,
  minY: 0,
  maxY: 3.0,
  minZ: -12.0,
  maxZ: 12.0,
};

/**
 * Explicitly bounded buildable regions inside the finite XBrain Office.
 * Ordinary players may only place/move world objects inside these zones, keeping
 * public hallways, entrance thresholds, workstations, and static architecture safe.
 */
export const DEFAULT_OFFICE_BUILDABLE_REGIONS: readonly ZoneBuildableRegion[] = [
  {
    id: 'build-a01-showcase',
    labelVi: 'Khu trưng bày Lễ tân (A01)',
    areaId: 'A01',
    minX: 12.5,
    maxX: 14.5,
    minZ: 6.0,
    maxZ: 10.0,
    allowObjects: true,
    allowBlocks: true,
  },
  {
    id: 'build-a06-lounge',
    labelVi: 'Góc sáng tạo Giao lưu (A06)',
    areaId: 'A06',
    minX: 1.0,
    maxX: 4.5,
    minZ: 5.5,
    maxZ: 7.5,
    allowObjects: true,
    allowBlocks: true,
  },
  {
    id: 'build-a02-collab',
    labelVi: 'Khu trang trí A02',
    areaId: 'A02',
    minX: 9.0,
    maxX: 14.5,
    minZ: 3.0,
    maxZ: 4.5,
    allowObjects: true,
    allowBlocks: true,
  },
] as const;

/**
 * Protected corridors, doorways, and entrance zones that must remain unobstructed.
 */
export const DEFAULT_OFFICE_PROTECTED_REGIONS: readonly ZoneProtectedRegion[] = [
  {
    id: 'protected-central-spine',
    labelVi: 'Hành lang trục chính',
    minX: -6.0,
    maxX: -4.0,
    minZ: -12.0,
    maxZ: 12.0,
  },
  {
    id: 'protected-south-entrance',
    labelVi: 'Cửa ra vào chính A01',
    minX: 10.5,
    maxX: 13.5,
    minZ: 10.5,
    maxZ: 12.0,
  },
  {
    id: 'protected-meeting-doorway',
    labelVi: 'Cửa phòng họp A03',
    minX: -6.75,
    maxX: -5.25,
    minZ: 5.25,
    maxZ: 7.75,
  },
  {
    id: 'protected-manager-doorway',
    labelVi: 'Cửa phòng quản lý A05',
    minX: -6.75,
    maxX: -5.25,
    minZ: -8.75,
    maxZ: -6.25,
  },
] as const;

export const DEFAULT_OFFICE_ZONE_DEFINITION: ZoneDefinition = {
  id: DEFAULT_OFFICE_ZONE_DEFINITION_ID,
  kind: 'office',
  nameVi: 'Văn phòng XBrain',
  descriptionVi: 'Không gian văn phòng 3D hữu hạn gồm 6 phân khu A01–A06 và các khu vực trưng bày có thể xây dựng.',
  bounds: DEFAULT_OFFICE_ZONE_BOUNDS,
  areaIds: OFFICE_AREA_IDS,
  buildableRegions: DEFAULT_OFFICE_BUILDABLE_REGIONS,
  protectedRegions: DEFAULT_OFFICE_PROTECTED_REGIONS,
  rules: {
    buildGridSize: 0.5,
    maxObjects: 120,
    maxObjectsPerPlayer: 24,
    maxBlocks: 256,
    maxItems: 100,
    maxInteractDistance: 2.5,
    maxPlacementDistance: 7.5,
    allowBuilding: true,
    allowVoxelBlocks: true,
  },
  accessPolicy: {
    visibility: 'public',
    allowGuests: true,
    buildRequiresEmployee: true,
    adminBypassOwnership: true,
  },
  requiredAssetPacks: ['plants', 'lighting', 'electronics', 'decor', 'pets', 'seasonal'],
};

const ZONE_DEFINITIONS: Readonly<Record<ZoneDefinitionId, ZoneDefinition>> = {
  [DEFAULT_OFFICE_ZONE_DEFINITION_ID]: DEFAULT_OFFICE_ZONE_DEFINITION,
};

export function getZoneDefinitionById(definitionId: ZoneDefinitionId): ZoneDefinition | undefined {
  return ZONE_DEFINITIONS[definitionId];
}

export function createDefaultOfficeZoneInstance(now = Date.now()): ZoneInstance {
  return {
    id: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    definitionId: DEFAULT_OFFICE_ZONE_DEFINITION_ID,
    nameVi: DEFAULT_OFFICE_ZONE_DEFINITION.nameVi,
    revision: 0,
    createdAt: now,
    updatedAt: now,
    accessPolicy: DEFAULT_OFFICE_ZONE_DEFINITION.accessPolicy,
  };
}

export function resolveZoneInstanceId(zoneInstanceId?: string | null): ZoneInstanceId {
  return zoneInstanceId && zoneInstanceId.trim().length > 0 ? zoneInstanceId : DEFAULT_OFFICE_ZONE_INSTANCE_ID;
}

export function isSupportedZoneInstanceId(zoneInstanceId: string): boolean {
  return zoneInstanceId === DEFAULT_OFFICE_ZONE_INSTANCE_ID;
}

export interface FootprintRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export function isWithinZoneBounds(
  point: { x: number; y: number; z: number },
  bounds: ZoneBounds = DEFAULT_OFFICE_ZONE_BOUNDS,
  marginXZ = 0,
): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) return false;
  return (
    point.x >= bounds.minX + marginXZ &&
    point.x <= bounds.maxX - marginXZ &&
    point.z >= bounds.minZ + marginXZ &&
    point.z <= bounds.maxZ - marginXZ &&
    point.y >= bounds.minY &&
    point.y <= bounds.maxY
  );
}

export function isFootprintWithinZoneBounds(
  rect: FootprintRect,
  yMin: number,
  yMax: number,
  bounds: ZoneBounds = DEFAULT_OFFICE_ZONE_BOUNDS,
  wallInset = 0.25,
): boolean {
  return (
    Number.isFinite(rect.minX) &&
    Number.isFinite(rect.maxX) &&
    Number.isFinite(rect.minZ) &&
    Number.isFinite(rect.maxZ) &&
    rect.minX >= bounds.minX + wallInset &&
    rect.maxX <= bounds.maxX - wallInset &&
    rect.minZ >= bounds.minZ + wallInset &&
    rect.maxZ <= bounds.maxZ - wallInset &&
    yMin >= bounds.minY - 1e-4 &&
    yMax <= bounds.maxY
  );
}

export function findBuildableRegionForFootprint(
  rect: FootprintRect,
  zone: ZoneDefinition = DEFAULT_OFFICE_ZONE_DEFINITION,
  kind: 'object' | 'block' = 'object',
): ZoneBuildableRegion | null {
  const eps = 1e-4;
  for (const region of zone.buildableRegions) {
    if (kind === 'object' && !region.allowObjects) continue;
    if (kind === 'block' && !region.allowBlocks) continue;
    if (
      rect.minX >= region.minX - eps &&
      rect.maxX <= region.maxX + eps &&
      rect.minZ >= region.minZ - eps &&
      rect.maxZ <= region.maxZ + eps
    ) {
      return region;
    }
  }
  return null;
}

export function isFootprintInProtectedRegion(
  rect: FootprintRect,
  zone: ZoneDefinition = DEFAULT_OFFICE_ZONE_DEFINITION,
): ZoneProtectedRegion | null {
  const eps = 1e-4;
  for (const region of zone.protectedRegions) {
    if (
      rect.minX < region.maxX - eps &&
      rect.maxX > region.minX + eps &&
      rect.minZ < region.maxZ - eps &&
      rect.maxZ > region.minZ + eps
    ) {
      return region;
    }
  }
  return null;
}
