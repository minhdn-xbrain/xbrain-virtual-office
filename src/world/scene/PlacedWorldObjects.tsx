import { useEffect, useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import {
  getObjectDefinitionById,
  getWallMountDimensions,
  type ObjectDefinition,
  type PlacementSurfaceKind,
  type WorldObject,
} from '../../../shared/world/objects';
import { DEFAULT_OFFICE_ZONE_DEFINITION } from '../../../shared/world/zone';
import type { VoxelBoxSpecData } from '../../kernel/types/voxel';
import { voxelAssetRegistry } from '../assets/assetRegistry';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import { enhancedVoxelParts } from '../engine/enhancedVoxelAssets';
import { handleWorldTargetClick } from '../engine/interaction/officeInteractionRuntime';
import { voxelBox } from '../engine/voxelStyle';
import { renderBindings } from '../store/renderBindings';
import { useBuildModeStore } from '../store/useBuildModeStore';
import { useWorldProjection } from '../store/useWorldProjection';
import { VoxelInstancedGroup } from './VoxelInstancedGroup';
import { OFFICE_PALETTE } from './voxelMaterials';

const PLINTH_CACHE = new Map<string, readonly VoxelBoxSpecData[]>();

function buildDisplayPlinthBoxes(width: number, depth: number, height: number): readonly VoxelBoxSpecData[] {
  const key = `${width.toFixed(2)}:${depth.toFixed(2)}:${height.toFixed(2)}`;
  const cached = PLINTH_CACHE.get(key);
  if (cached) return cached;

  const baseW = Math.max(0.38, width * 0.92);
  const baseD = Math.max(0.38, depth * 0.92);
  const shaftW = baseW * 0.78;
  const shaftD = baseD * 0.78;
  const boxes: VoxelBoxSpecData[] = [
    // Stepped walnut foot pad flush at y = 0
    voxelBox(0, 0.025, 0, baseW, 0.05, baseD, '#75563b', { primitive: 'chamfer', material: 'walnut' }),
    // Oak display column
    voxelBox(0, height * 0.5, 0, shaftW, Math.max(0.12, height - 0.1), shaftD, OFFICE_PALETTE.woodOak, {
      primitive: 'bevel',
      material: 'oak',
    }),
    // Upper recessed showcase tray & warm brass trim strip
    voxelBox(0, height - 0.03, 0, baseW, 0.06, baseD, '#d7b587', { primitive: 'chamfer', material: 'oak' }),
    voxelBox(0, height - 0.065, 0, baseW * 0.9, 0.016, baseD * 0.9, '#c8a363', {
      primitive: 'box',
      material: 'brushedMetal',
      detail: true,
    }),
  ];
  PLINTH_CACHE.set(key, boxes);
  return boxes;
}

export interface WorldObjectVoxelModel {
  readonly body: readonly VoxelBoxSpecData[];
  readonly effects: readonly VoxelBoxSpecData[];
  readonly pedestalHeight: number;
}

/**
 * Shared voxel assembly builder for both placed WorldObjects and BuildPlacementOverlay ghost previews.
 * Ensures floor plinths and flush wall-mount transforms remain visually identical.
 */
export function buildWorldObjectVoxelModel(params: {
  readonly itemId: string;
  readonly definition: ObjectDefinition | undefined;
  readonly itemDefinitionVersion?: number;
  readonly itemEnhancement?: number;
  readonly scale?: number;
  readonly placementSurface?: PlacementSurfaceKind;
}): WorldObjectVoxelModel | null {
  const appearance = renderBindings.getItemAppearance(params.itemId, params.itemDefinitionVersion);
  if (!appearance) return null;
  const parts = enhancedVoxelParts(appearance, params.itemEnhancement);
  const scale = params.scale ?? 1;
  const surface = params.placementSurface ?? 'floor';

  if (surface === 'wall') {
    const visualScale = Math.max(0.5, scale * 1.12);
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    for (const b of parts.body) {
      const y0 = (b.pos[1] - b.scale[1] / 2) * visualScale;
      const y1 = (b.pos[1] + b.scale[1] / 2) * visualScale;
      const z0 = (b.pos[2] - b.scale[2] / 2) * visualScale;
      if (y0 < minY) minY = y0;
      if (y1 > maxY) maxY = y1;
      if (z0 < minZ) minZ = z0;
    }
    const yShift = Number.isFinite(minY) && Number.isFinite(maxY) ? -(minY + maxY) / 2 : 0;
    const zShift = Number.isFinite(minZ) ? -minZ + 0.024 : 0.06;

    const wallDims = params.definition
      ? getWallMountDimensions(params.definition, scale)
      : { width: 0.36, height: 0.28, depth: 0.16 };
    const mountPlate = voxelBox(
      0,
      0,
      0.012,
      Math.max(0.16, wallDims.width * 0.62),
      Math.max(0.14, wallDims.height * 0.52),
      0.024,
      '#6f5239',
      { primitive: 'chamfer', material: 'walnut' },
    );

    const mountedBody: VoxelBoxSpecData[] = parts.body.map((b) => ({
      ...b,
      pos: [b.pos[0] * visualScale, yShift + b.pos[1] * visualScale, zShift + b.pos[2] * visualScale],
      scale: [b.scale[0] * visualScale, b.scale[1] * visualScale, b.scale[2] * visualScale],
    }));
    const mountedEffects: VoxelBoxSpecData[] = parts.effects.map((b) => ({
      ...b,
      pos: [b.pos[0] * visualScale, yShift + b.pos[1] * visualScale, zShift + b.pos[2] * visualScale],
      scale: [b.scale[0] * visualScale, b.scale[1] * visualScale, b.scale[2] * visualScale],
    }));

    return {
      body: [mountPlate, ...mountedBody],
      effects: mountedEffects,
      pedestalHeight: 0,
    };
  }

  const pedestalHeight = params.definition?.pedestalHeight ?? 0;
  const visualScale = Math.max(0.5, scale * (pedestalHeight > 0 ? 1.18 : 1.12));

  const liftedBody: VoxelBoxSpecData[] = parts.body.map((b) => ({
    ...b,
    pos: [b.pos[0] * visualScale, pedestalHeight + b.pos[1] * visualScale, b.pos[2] * visualScale],
    scale: [b.scale[0] * visualScale, b.scale[1] * visualScale, b.scale[2] * visualScale],
  }));

  const plinth =
    pedestalHeight > 0
      ? buildDisplayPlinthBoxes(
          params.definition?.dimensions.width ?? 0.5,
          params.definition?.dimensions.depth ?? 0.5,
          pedestalHeight,
        )
      : [];

  const liftedEffects: VoxelBoxSpecData[] = parts.effects.map((b) => ({
    ...b,
    pos: [b.pos[0] * visualScale, pedestalHeight + b.pos[1] * visualScale, b.pos[2] * visualScale],
    scale: [b.scale[0] * visualScale, b.scale[1] * visualScale, b.scale[2] * visualScale],
  }));

  return {
    body: [...plinth, ...liftedBody],
    effects: liftedEffects,
    pedestalHeight,
  };
}

function PlacedWorldObjectItem({ object }: { object: WorldObject }) {
  const catalogVisualRevision = useWorldProjection((s) => s.catalogVisualRevision);
  const buildActive = useBuildModeStore((s) => s.active);
  const selectedObjectId = useBuildModeStore((s) => s.selectedObjectId);

  const def = useMemo(
    () => getObjectDefinitionById(object.definitionId, undefined, object.itemDefinitionVersion),
    [object.definitionId, object.itemDefinitionVersion, catalogVisualRevision],
  );

  const modelData = useMemo(() => {
    const itemId = object.itemId ?? def?.itemId;
    if (!itemId) return null;
    const assembled = buildWorldObjectVoxelModel({
      itemId,
      definition: def,
      itemDefinitionVersion: object.itemDefinitionVersion,
      itemEnhancement: object.itemEnhancement,
      scale: object.scale,
      placementSurface: object.placementSurface ?? 'floor',
    });
    if (!assembled) return null;
    return {
      ...assembled,
      isPowered: object.behaviorState.power === true || object.behaviorState.playing === true,
    };
  }, [
    object.itemId,
    object.itemDefinitionVersion,
    object.itemEnhancement,
    object.scale,
    object.placementSurface,
    object.behaviorState,
    def,
    catalogVisualRevision,
  ]);

  if (!modelData || modelData.body.length === 0) return null;

  const isSelected = buildActive && selectedObjectId === object.id;

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
    event.stopPropagation();
    if (buildActive) {
      useBuildModeStore.getState().selectPlacedObject(object.id);
      return;
    }
    if (def?.interaction.interactive) {
      handleWorldTargetClick(object.id);
    }
  };

  return (
    <group
      name={`world-object-${object.id}`}
      position={[object.x, object.y, object.z]}
      rotation={[0, object.rotationY, 0]}
      onClick={handleClick}
    >
      <VoxelInstancedGroup
        boxes={modelData.body}
        primitive="bevel"
        emissive={isSelected ? '#d97706' : modelData.isPowered ? '#f59e0b' : '#000000'}
        emissiveIntensity={isSelected ? 0.24 : modelData.isPowered ? 0.14 : 0}
      />
      {modelData.effects.length > 0 && (
        <VoxelInstancedGroup
          boxes={modelData.effects}
          roughness={0.36}
          emissive="#9271b3"
          emissiveIntensity={0.2}
          castShadow={false}
        />
      )}
    </group>
  );
}

/**
 * Renders all replicated zone-scoped WorldObjects using shared instanced voxel geometry
 * and preloads the zone's required asset packs on mount.
 */
export function PlacedWorldObjects() {
  const objects = useWorldProjection((state) => state.replicatedWorld.objects);

  useEffect(() => {
    void voxelAssetRegistry.preloadZoneAssets(DEFAULT_OFFICE_ZONE_DEFINITION);
  }, []);

  if (objects.length === 0) return null;

  return (
    <group name="placed-world-objects-group">
      {objects.map((obj) => (
        <PlacedWorldObjectItem key={obj.id} object={obj} />
      ))}
    </group>
  );
}
