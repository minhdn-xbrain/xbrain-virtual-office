import {
  OFFICE_AREA_IDS,
  type ZoneBounds,
  type ZoneBuildableRegion,
  type ZoneDefinition,
  type ZoneDefinitionId,
  type ZoneInstance,
  type ZoneInstanceId,
  type ZoneProtectedRegion,
  type ZoneWallSurface,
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

/**
 * Explicitly vetted interior solid wall faces eligible for wall-mounted objects.
 * Excludes perimeter windows, glass partitions, doorways, protected corridors,
 * and existing wall-mounted fixtures (projector, kanban boards, paintings).
 */
export const DEFAULT_OFFICE_WALL_SURFACES: readonly ZoneWallSurface[] = [
  {
    id: 'wall-a02-divider-north',
    labelVi: 'Vách ngăn Khu làm việc (A02)',
    areaId: 'A02',
    plane: 'z',
    planeCoord: 4.875,
    normal: [0, 0, -1],
    minSpan: 8.0,
    maxSpan: 13.0,
    minY: 0.75,
    maxY: 1.5,
    allowObjects: true,
  },
  {
    id: 'wall-a01-divider-south',
    labelVi: 'Vách trưng bày Lễ tân (A01)',
    areaId: 'A01',
    plane: 'z',
    planeCoord: 5.125,
    normal: [0, 0, 1],
    minSpan: 8.0,
    maxSpan: 13.0,
    minY: 0.75,
    maxY: 1.5,
    allowObjects: true,
  },
  {
    id: 'wall-a04-pantry-north',
    labelVi: 'Tường quầy cà phê (A04)',
    areaId: 'A04',
    plane: 'z',
    planeCoord: -4.875,
    normal: [0, 0, 1],
    minSpan: -14.0,
    maxSpan: -8.75,
    minY: 1.25,
    maxY: 2.15,
    allowObjects: true,
  },
  {
    id: 'wall-a04-gallery-south',
    labelVi: 'Tường góc cà phê (A04)',
    areaId: 'A04',
    plane: 'z',
    planeCoord: 2.875,
    normal: [0, 0, -1],
    minSpan: -14.25,
    maxSpan: -6.75,
    minY: 0.9,
    maxY: 2.15,
    allowObjects: true,
  },
  {
    id: 'wall-a05-accent-south',
    labelVi: 'Tường nhấn Phòng quản lý (A05)',
    areaId: 'A05',
    plane: 'z',
    planeCoord: -5.125,
    normal: [0, 0, -1],
    minSpan: -12.25,
    maxSpan: -7.0,
    minY: 1.1,
    maxY: 2.15,
    allowObjects: true,
  },
  {
    id: 'wall-a03-gallery-north',
    labelVi: 'Tường Phòng họp (A03)',
    areaId: 'A03',
    plane: 'z',
    planeCoord: 3.125,
    normal: [0, 0, 1],
    minSpan: -9.25,
    maxSpan: -6.75,
    minY: 1.0,
    maxY: 2.15,
    allowObjects: true,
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
  wallSurfaces: DEFAULT_OFFICE_WALL_SURFACES,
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

export function findWallSurfaceById(
  wallSurfaceId: string | undefined,
  zone: ZoneDefinition = DEFAULT_OFFICE_ZONE_DEFINITION,
): ZoneWallSurface | null {
  if (!wallSurfaceId || !zone.wallSurfaces?.length) return null;
  return zone.wallSurfaces.find((surface) => surface.id === wallSurfaceId) ?? null;
}

export function findWallSurfaceForMount(
  pos: { readonly x: number; readonly y: number; readonly z: number },
  halfWidth: number,
  halfHeight: number,
  zone: ZoneDefinition = DEFAULT_OFFICE_ZONE_DEFINITION,
  preferredId?: string,
  preferredNormal?: readonly [number, number, number],
): ZoneWallSurface | null {
  const surfaces = zone.wallSurfaces;
  if (!surfaces?.length) return null;

  const epsPlane = 0.06;
  const epsSpan = 0.02;

  const matches = (surface: ZoneWallSurface): boolean => {
    if (!surface.allowObjects) return false;
    const planeVal = surface.plane === 'z' ? pos.z : pos.x;
    if (Math.abs(planeVal - surface.planeCoord) > epsPlane) return false;
    if (preferredNormal) {
      const dot =
        preferredNormal[0] * surface.normal[0] +
        preferredNormal[1] * surface.normal[1] +
        preferredNormal[2] * surface.normal[2];
      if (dot < 0.9) return false;
    }
    const spanVal = surface.plane === 'z' ? pos.x : pos.z;
    if (spanVal - halfWidth < surface.minSpan - epsSpan || spanVal + halfWidth > surface.maxSpan + epsSpan) {
      return false;
    }
    if (pos.y - halfHeight < surface.minY - epsSpan || pos.y + halfHeight > surface.maxY + epsSpan) {
      return false;
    }
    return true;
  };

  if (preferredId) {
    const exact = surfaces.find((s) => s.id === preferredId);
    if (exact && matches(exact)) return exact;
    return null;
  }

  for (const surface of surfaces) {
    if (matches(surface)) return surface;
  }
  return null;
}
