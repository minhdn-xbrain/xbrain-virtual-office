/**
 * Internal subarea identifiers within the finite XBrain Office zone (A01–A06).
 * Areas represent named regions inside a ZoneInstance, NOT independent world zones.
 */
export const OFFICE_AREA_IDS = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06'] as const;
export type AreaId = (typeof OFFICE_AREA_IDS)[number];

/**
 * Compatibility alias retained for existing office subarea navigation, chat channel,
 * and map anchor call sites. New world-domain code should prefer `AreaId` for internal
 * subareas and `ZoneDefinitionId` / `ZoneInstanceId` for zones.
 */
export type ZoneId = AreaId;

export type ZoneDefinitionId = string;
export type ZoneInstanceId = string;
export type ZoneKind = 'office';

export interface ZoneBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface ZoneBuildableRegion {
  readonly id: string;
  readonly labelVi: string;
  readonly areaId?: AreaId;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly allowObjects: boolean;
  readonly allowBlocks: boolean;
}

export interface ZoneProtectedRegion {
  readonly id: string;
  readonly labelVi: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface ZoneWallSurface {
  readonly id: string;
  readonly labelVi: string;
  readonly areaId: AreaId;
  /** Axis perpendicular to the wall face ('z' = East-West wall, 'x' = North-South wall). */
  readonly plane: 'x' | 'z';
  /** Exact world coordinate of the mountable interior wall face along `plane`. */
  readonly planeCoord: number;
  /** Unit outward normal pointing from the wall into the room. */
  readonly normal: readonly [number, number, number];
  /** Allowed horizontal span along the axis parallel to the wall (X if plane='z', Z if plane='x'). */
  readonly minSpan: number;
  readonly maxSpan: number;
  /** Allowed vertical mount height range (world Y in meters). */
  readonly minY: number;
  readonly maxY: number;
  readonly allowObjects: boolean;
}

export interface ZoneRules {
  readonly buildGridSize: number;
  readonly maxObjects: number;
  readonly maxObjectsPerPlayer: number;
  readonly maxBlocks: number;
  readonly maxItems: number;
  readonly maxInteractDistance: number;
  readonly maxPlacementDistance: number;
  readonly allowBuilding: boolean;
  readonly allowVoxelBlocks: boolean;
}

export interface ZoneAccessPolicy {
  readonly visibility: 'public' | 'employees-only';
  readonly allowGuests: boolean;
  readonly buildRequiresEmployee: boolean;
  readonly adminBypassOwnership: boolean;
}

/**
 * Immutable environment template describing finite boundaries, rules,
 * buildable/protected regions, wall-mountable surfaces, and required asset packs for a zone archetype.
 */
export interface ZoneDefinition {
  readonly id: ZoneDefinitionId;
  readonly kind: ZoneKind;
  readonly nameVi: string;
  readonly descriptionVi: string;
  readonly bounds: ZoneBounds;
  readonly areaIds: readonly AreaId[];
  readonly buildableRegions: readonly ZoneBuildableRegion[];
  readonly protectedRegions: readonly ZoneProtectedRegion[];
  readonly wallSurfaces?: readonly ZoneWallSurface[];
  readonly rules: ZoneRules;
  readonly accessPolicy: ZoneAccessPolicy;
  readonly requiredAssetPacks: readonly string[];
}

/**
 * Concrete runtime/persistent environment instantiated from a ZoneDefinition.
 * Future multi-zone instances can share one ZoneDefinition without sharing world state.
 */
export interface ZoneInstance {
  readonly id: ZoneInstanceId;
  readonly definitionId: ZoneDefinitionId;
  readonly nameVi: string;
  readonly revision: number;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly accessPolicy: ZoneAccessPolicy;
  readonly rulesOverride?: Partial<ZoneRules>;
}
