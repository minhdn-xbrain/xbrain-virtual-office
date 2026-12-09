import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  computeObjectAABB,
  getObjectDefinitionById,
  getObjectDefinitionByItemId,
  getWallMountDimensions,
  quarterTurnsToRadians,
  supportsWallPlacement,
  wallNormalToQuarterTurns,
} from '../../../shared/world/objects';
import { DEFAULT_OFFICE_ZONE_DEFINITION } from '../../../shared/world/zone';
import type { ZoneWallSurface } from '../../kernel/types/zone';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { evaluateLiveBuildPlacement, useBuildModeStore } from '../store/useBuildModeStore';
import { useWorldProjection } from '../store/useWorldProjection';
import { useWorldStore } from '../store/useWorldStore';
import { buildWorldObjectVoxelModel } from './PlacedWorldObjects';
import { VoxelInstancedGroup } from './VoxelInstancedGroup';
import { INVISIBLE_HITBOX_MAT, UNIT_BOX_GEO, UNIT_PLANE_GEO } from './voxelMaterials';

const GRID_STEP = DEFAULT_OFFICE_ZONE_DEFINITION.rules.buildGridSize;

function createBuildableGridGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const y = 0.026;
  for (const region of DEFAULT_OFFICE_ZONE_DEFINITION.buildableRegions) {
    for (let x = region.minX; x <= region.maxX + 1e-4; x += GRID_STEP) {
      vertices.push(x, y, region.minZ, x, y, region.maxZ);
    }
    for (let z = region.minZ; z <= region.maxZ + 1e-4; z += GRID_STEP) {
      vertices.push(region.minX, y, z, region.maxX, y, z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geo;
}

function wallSurfaceTransform(surface: ZoneWallSurface): {
  position: [number, number, number];
  rotationY: number;
  width: number;
  height: number;
} {
  const spanCenter = (surface.minSpan + surface.maxSpan) / 2;
  const spanLength = surface.maxSpan - surface.minSpan;
  const heightCenter = (surface.minY + surface.maxY) / 2;
  const heightSpan = surface.maxY - surface.minY;
  const offset = 0.014;
  const position: [number, number, number] =
    surface.plane === 'z'
      ? [spanCenter, heightCenter, surface.planeCoord + surface.normal[2] * offset]
      : [surface.planeCoord + surface.normal[0] * offset, heightCenter, spanCenter];
  const rotationY = quarterTurnsToRadians(wallNormalToQuarterTurns(surface.normal));
  return { position, rotationY, width: spanLength, height: heightSpan };
}

/**
 * 3D Build Mode spatial overlay:
 * - Highlights finite buildable floor regions, 0.5m snap grid, and mountable wall regions when supported.
 * - Captures floor and wall pointer hover/click for live placement & move previews.
 * - Renders the actual voxel model ghost tinted emerald (valid) or crimson (invalid) with orientation indicator.
 */
export function BuildPlacementOverlay() {
  const screen = useWorldStore((s) => s.screen);
  const active = useBuildModeStore((s) => s.active);
  const tool = useBuildModeStore((s) => s.tool);
  const selectedItemId = useBuildModeStore((s) => s.selectedItemId);
  const selectedObjectId = useBuildModeStore((s) => s.selectedObjectId);
  const previewPosition = useBuildModeStore((s) => s.previewPosition);
  const previewSurface = useBuildModeStore((s) => s.previewSurface);
  const previewWallSurfaceId = useBuildModeStore((s) => s.previewWallSurfaceId);
  const previewNormal = useBuildModeStore((s) => s.previewNormal);
  const rotationQuarterTurns = useBuildModeStore((s) => s.rotationQuarterTurns);
  const objects = useWorldProjection((s) => s.replicatedWorld.objects);
  const catalogVisualRevision = useWorldProjection((s) => s.catalogVisualRevision);
  const lastMoveTsRef = useRef(0);

  const gridGeometry = useMemo(() => createBuildableGridGeometry(), []);
  const gridMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#0f766e',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    [],
  );

  const regionFillMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#14b8a6',
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    [],
  );

  const wallSurfaceFillMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    [],
  );

  const wallSurfaceActiveMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#10b981',
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    [],
  );

  const validGhostMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#10b981',
        emissive: '#059669',
        emissiveIntensity: 0.4,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        roughness: 0.5,
      }),
    [],
  );

  const invalidGhostMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#dc2626',
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        roughness: 0.5,
      }),
    [],
  );

  const selectFrameMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        wireframe: true,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      gridGeometry.dispose();
      gridMaterial.dispose();
      regionFillMaterial.dispose();
      wallSurfaceFillMaterial.dispose();
      wallSurfaceActiveMaterial.dispose();
      validGhostMat.dispose();
      invalidGhostMat.dispose();
      selectFrameMat.dispose();
    };
  }, [
    gridGeometry,
    gridMaterial,
    regionFillMaterial,
    wallSurfaceFillMaterial,
    wallSurfaceActiveMaterial,
    validGhostMat,
    invalidGhostMat,
    selectFrameMat,
  ]);

  const selectedObject = useMemo(
    () => (selectedObjectId ? objects.find((obj) => obj.id === selectedObjectId) : undefined),
    [objects, selectedObjectId],
  );

  const activeDef = useMemo(() => {
    if (tool === 'place' && selectedItemId) {
      return getObjectDefinitionByItemId(selectedItemId);
    }
    if ((tool === 'move' || tool === 'select') && selectedObject) {
      return getObjectDefinitionById(selectedObject.definitionId, undefined, selectedObject.itemDefinitionVersion);
    }
    return undefined;
  }, [tool, selectedItemId, selectedObject]);

  const activeItemId = tool === 'place' ? selectedItemId : (selectedObject?.itemId ?? activeDef?.itemId ?? null);

  const ghostModel = useMemo(() => {
    if (!active || !activeItemId || (tool !== 'place' && tool !== 'move')) return null;
    return buildWorldObjectVoxelModel({
      itemId: activeItemId,
      definition: activeDef,
      itemDefinitionVersion: tool === 'move' ? selectedObject?.itemDefinitionVersion : undefined,
      itemEnhancement: tool === 'move' ? selectedObject?.itemEnhancement : undefined,
      scale: tool === 'move' ? (selectedObject?.scale ?? 1) : 1,
      placementSurface: previewSurface,
    });
  }, [
    active,
    activeItemId,
    activeDef,
    tool,
    selectedObject?.itemDefinitionVersion,
    selectedObject?.itemEnhancement,
    selectedObject?.scale,
    previewSurface,
    catalogVisualRevision,
  ]);

  const validation = useMemo(() => {
    if (!active) return null;
    void objects;
    return evaluateLiveBuildPlacement({
      tool,
      selectedItemId,
      selectedObjectId,
      previewPosition,
      previewSurface,
      previewWallSurfaceId,
      previewNormal,
      rotationQuarterTurns,
    });
  }, [
    active,
    tool,
    selectedItemId,
    selectedObjectId,
    previewPosition,
    previewSurface,
    previewWallSurfaceId,
    previewNormal,
    rotationQuarterTurns,
    objects,
  ]);

  const selectedObjectHighlight = useMemo(() => {
    if (!selectedObject || !activeDef || tool === 'move') return null;
    const box = computeObjectAABB(
      selectedObject.id,
      activeDef,
      selectedObject,
      selectedObject.rotationQuarterTurns,
      selectedObject.scale,
      selectedObject.placementSurface ?? 'floor',
      selectedObject.surfaceNormal,
    );
    return {
      center: [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2] as [
        number,
        number,
        number,
      ],
      size: [box.maxX - box.minX + 0.06, box.maxY - box.minY + 0.06, box.maxZ - box.minZ + 0.06] as [
        number,
        number,
        number,
      ],
    };
  }, [selectedObject, activeDef, tool]);

  if (!active || screen !== 'playing') return null;

  const showGhost = (tool === 'place' || tool === 'move') && Boolean(activeDef);
  const canPlaceOnWalls = showGhost && supportsWallPlacement(activeDef);
  const wallSurfaces = DEFAULT_OFFICE_ZONE_DEFINITION.wallSurfaces ?? [];

  const handleFloorPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (sharedPointerGesture.isCameraRotating) return;
    if (tool !== 'place' && tool !== 'move') return;
    const now = performance.now();
    if (now - lastMoveTsRef.current < 32) return;
    lastMoveTsRef.current = now;
    e.stopPropagation();
    useBuildModeStore.getState().setPreviewPosition(e.point.x, e.point.z, 0);
  };

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
    if (e.button !== 0 || e.shiftKey) return;
    e.stopPropagation();
    const store = useBuildModeStore.getState();
    if (store.tool === 'place' && store.selectedItemId) {
      store.setPreviewPosition(e.point.x, e.point.z, 0);
      void store.placeCurrentObject();
      return;
    }
    if (store.tool === 'move' && store.selectedObjectId) {
      store.setPreviewPosition(e.point.x, e.point.z, 0);
      void store.moveSelectedObject();
      return;
    }
    store.selectPlacedObject(null);
  };

  const handleWallPointerMove = (surface: ZoneWallSurface, e: ThreeEvent<PointerEvent>) => {
    if (!canPlaceOnWalls || sharedPointerGesture.isCameraRotating) return;
    const now = performance.now();
    if (now - lastMoveTsRef.current < 32) return;
    lastMoveTsRef.current = now;
    e.stopPropagation();
    useBuildModeStore.getState().setWallPreview(surface, e.point.x, e.point.y, e.point.z);
  };

  const handleWallClick = (surface: ZoneWallSurface, e: ThreeEvent<MouseEvent>) => {
    if (!canPlaceOnWalls || sharedPointerGesture.shouldIgnoreWorldClick()) return;
    if (e.button !== 0 || e.shiftKey) return;
    e.stopPropagation();
    const store = useBuildModeStore.getState();
    store.setWallPreview(surface, e.point.x, e.point.y, e.point.z);
    if (store.tool === 'place' && store.selectedItemId) {
      void store.placeCurrentObject();
      return;
    }
    if (store.tool === 'move' && store.selectedObjectId) {
      void store.moveSelectedObject();
    }
  };

  const isValid = validation?.ok ?? false;
  const ghostMat = isValid ? validGhostMat : invalidGhostMat;
  const ghostWidth = activeDef?.dimensions.width ?? 0.5;
  const ghostDepth = activeDef?.dimensions.depth ?? 0.5;
  const ghostHeight = activeDef?.dimensions.height ?? 0.85;
  const wallDims = activeDef ? getWallMountDimensions(activeDef, 1) : { width: 0.44, height: 0.34, depth: 0.2 };
  const ghostYaw = quarterTurnsToRadians(rotationQuarterTurns);
  const ghostTintColor = isValid ? '#10b981' : '#ef4444';

  const tintedGhostBoxes = ghostModel
    ? ghostModel.body.map((box) => ({
        ...box,
        color: isValid ? box.color : '#fca5a5',
      }))
    : null;

  return (
    <group name="build-placement-overlay">
      {/* 1. Highlighted finite buildable floor regions */}
      {DEFAULT_OFFICE_ZONE_DEFINITION.buildableRegions.map((region) => (
        <mesh
          key={region.id}
          geometry={UNIT_PLANE_GEO}
          material={regionFillMaterial}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[(region.minX + region.maxX) / 2, 0.023, (region.minZ + region.maxZ) / 2]}
          scale={[region.maxX - region.minX, region.maxZ - region.minZ, 1]}
          raycast={() => null}
        />
      ))}

      {/* 2. 0.5m floor placement snap grid */}
      <lineSegments geometry={gridGeometry} material={gridMaterial} raycast={() => null} />

      {/* 3. Mountable solid wall zones (shown and raycastable only when selected object supports wall placement) */}
      {canPlaceOnWalls &&
        wallSurfaces.map((surface) => {
          const { position, rotationY, width, height } = wallSurfaceTransform(surface);
          const isHoveredWall = previewSurface === 'wall' && previewWallSurfaceId === surface.id;
          return (
            <mesh
              key={surface.id}
              name={`build-wall-surface-${surface.id}`}
              geometry={UNIT_PLANE_GEO}
              material={isHoveredWall ? wallSurfaceActiveMaterial : wallSurfaceFillMaterial}
              position={position}
              rotation={[0, rotationY, 0]}
              scale={[width, height, 1]}
              onPointerMove={(e) => handleWallPointerMove(surface, e)}
              onClick={(e) => handleWallClick(surface, e)}
            />
          );
        })}

      {/* 4. Build mode floor pointer capture plane (above regular floor click-walk plane) */}
      <mesh
        name="build-mode-floor-plane"
        geometry={UNIT_PLANE_GEO}
        material={INVISIBLE_HITBOX_MAT}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.028, 0]}
        scale={[OFFICE_MAP_DATA.width, OFFICE_MAP_DATA.depth, 1]}
        onPointerMove={handleFloorPointerMove}
        onClick={handleFloorClick}
      />

      {/* 5. Live voxel ghost placement/move preview */}
      {showGhost && (
        <group
          name="build-ghost-preview"
          position={[previewPosition.x, previewPosition.y, previewPosition.z]}
          rotation={[0, ghostYaw, 0]}
        >
          {/* Surface contact pad (floor footprint or wall mount backdrop) */}
          {previewSurface === 'wall' ? (
            <mesh
              geometry={UNIT_PLANE_GEO}
              material={ghostMat}
              position={[0, 0, 0.018]}
              scale={[wallDims.width + 0.08, wallDims.height + 0.08, 1]}
              raycast={() => null}
            />
          ) : (
            <mesh
              geometry={UNIT_PLANE_GEO}
              material={ghostMat}
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, 0.032, 0]}
              scale={[ghostWidth + 0.1, ghostDepth + 0.1, 1]}
              raycast={() => null}
            />
          )}

          {/* Actual voxel model ghost with translucent green/red validity feedback */}
          {tintedGhostBoxes && tintedGhostBoxes.length > 0 ? (
            <VoxelInstancedGroup
              boxes={tintedGhostBoxes}
              primitive="bevel"
              transparent
              opacity={isValid ? 0.68 : 0.56}
              depthWrite={false}
              emissive={ghostTintColor}
              emissiveIntensity={isValid ? 0.42 : 0.55}
              castShadow={false}
              receiveShadow={false}
              renderOrder={12}
            />
          ) : (
            <mesh
              geometry={UNIT_BOX_GEO}
              material={ghostMat}
              position={[0, previewSurface === 'wall' ? 0 : ghostHeight / 2, previewSurface === 'wall' ? 0.1 : 0]}
              scale={
                previewSurface === 'wall'
                  ? [wallDims.width, wallDims.height, wallDims.depth]
                  : [ghostWidth, ghostHeight, ghostDepth]
              }
              raycast={() => null}
            />
          )}

          {/* Clear front-facing orientation indicator */}
          {previewSurface === 'floor' ? (
            <group position={[0, 0.045, ghostDepth / 2 + 0.1]}>
              <mesh geometry={UNIT_BOX_GEO} material={ghostMat} scale={[0.16, 0.035, 0.1]} raycast={() => null} />
              <mesh
                geometry={UNIT_BOX_GEO}
                material={ghostMat}
                position={[0, 0, 0.075]}
                scale={[0.08, 0.035, 0.07]}
                raycast={() => null}
              />
            </group>
          ) : (
            <mesh
              geometry={UNIT_BOX_GEO}
              material={ghostMat}
              position={[0, 0, wallDims.depth + 0.06]}
              scale={[0.06, 0.06, 0.09]}
              raycast={() => null}
            />
          )}
        </group>
      )}

      {/* 6. Amber wireframe highlight around selected WorldObject (floor or wall) */}
      {selectedObjectHighlight && (
        <mesh
          name="build-selection-highlight"
          geometry={UNIT_BOX_GEO}
          material={selectFrameMat}
          position={selectedObjectHighlight.center}
          scale={selectedObjectHighlight.size}
          raycast={() => null}
        />
      )}
    </group>
  );
}
