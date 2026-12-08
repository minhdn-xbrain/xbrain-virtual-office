import { useEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getObjectDefinitionById,
  getObjectDefinitionByItemId,
  quarterTurnsToRadians,
} from '../../../shared/world/objects';
import { DEFAULT_OFFICE_ZONE_DEFINITION } from '../../../shared/world/zone';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { evaluateLiveBuildPlacement, useBuildModeStore } from '../store/useBuildModeStore';
import { useWorldProjection } from '../store/useWorldProjection';
import { useWorldStore } from '../store/useWorldStore';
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

/**
 * 3D Build Mode spatial overlay:
 * - Highlights finite buildable regions & 0.5m snap grid without Z-fighting.
 * - Captures floor pointer hover/click for live placement & move previews.
 * - Renders emerald (valid) / crimson (invalid) ghost silhouette & amber selection outline.
 */
export function BuildPlacementOverlay() {
  const screen = useWorldStore((s) => s.screen);
  const active = useBuildModeStore((s) => s.active);
  const tool = useBuildModeStore((s) => s.tool);
  const selectedItemId = useBuildModeStore((s) => s.selectedItemId);
  const selectedObjectId = useBuildModeStore((s) => s.selectedObjectId);
  const previewPosition = useBuildModeStore((s) => s.previewPosition);
  const rotationQuarterTurns = useBuildModeStore((s) => s.rotationQuarterTurns);
  const objects = useWorldProjection((s) => s.replicatedWorld.objects);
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

  const validGhostMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#10b981',
        emissive: '#059669',
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.45,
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
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0.45,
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
      validGhostMat.dispose();
      invalidGhostMat.dispose();
      selectFrameMat.dispose();
    };
  }, [gridGeometry, gridMaterial, regionFillMaterial, validGhostMat, invalidGhostMat, selectFrameMat]);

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

  const validation = useMemo(() => {
    if (!active) return null;
    void objects;
    return evaluateLiveBuildPlacement({
      tool,
      selectedItemId,
      selectedObjectId,
      previewPosition,
      rotationQuarterTurns,
    });
  }, [active, tool, selectedItemId, selectedObjectId, previewPosition, rotationQuarterTurns, objects]);

  if (!active || screen !== 'playing') return null;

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

  const showGhost = (tool === 'place' && Boolean(activeDef)) || (tool === 'move' && Boolean(activeDef));
  const isValid = validation?.ok ?? false;
  const ghostMat = isValid ? validGhostMat : invalidGhostMat;
  const ghostWidth = activeDef?.dimensions.width ?? 0.5;
  const ghostDepth = activeDef?.dimensions.depth ?? 0.5;
  const ghostHeight = activeDef?.dimensions.height ?? 0.85;
  const ghostYaw = quarterTurnsToRadians(rotationQuarterTurns);

  return (
    <group name="build-placement-overlay">
      {/* 1. Highlighted finite buildable regions */}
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

      {/* 2. 0.5m placement snap grid */}
      <lineSegments geometry={gridGeometry} material={gridMaterial} raycast={() => null} />

      {/* 3. Build mode floor pointer capture plane (above regular floor click-walk plane) */}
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

      {/* 4. Live ghost placement/move preview */}
      {showGhost && (
        <group
          name="build-ghost-preview"
          position={[previewPosition.x, previewPosition.y, previewPosition.z]}
          rotation={[0, ghostYaw, 0]}
        >
          {/* Footprint pad */}
          <mesh
            geometry={UNIT_PLANE_GEO}
            material={ghostMat}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.032, 0]}
            scale={[ghostWidth + 0.08, ghostDepth + 0.08, 1]}
            raycast={() => null}
          />
          {/* Volumetric ghost silhouette */}
          <mesh
            geometry={UNIT_BOX_GEO}
            material={ghostMat}
            position={[0, ghostHeight / 2, 0]}
            scale={[ghostWidth, ghostHeight, ghostDepth]}
            raycast={() => null}
          />
          {/* Front-facing orientation indicator */}
          <mesh
            geometry={UNIT_BOX_GEO}
            material={ghostMat}
            position={[0, 0.06, ghostDepth / 2 + 0.09]}
            scale={[0.14, 0.04, 0.12]}
            raycast={() => null}
          />
        </group>
      )}

      {/* 5. Amber wireframe highlight around selected WorldObject */}
      {selectedObject && activeDef && tool !== 'move' && (
        <mesh
          name="build-selection-highlight"
          geometry={UNIT_BOX_GEO}
          material={selectFrameMat}
          position={[selectedObject.x, selectedObject.y + activeDef.dimensions.height / 2, selectedObject.z]}
          rotation={[0, selectedObject.rotationY, 0]}
          scale={[
            activeDef.dimensions.width + 0.08,
            activeDef.dimensions.height + 0.06,
            activeDef.dimensions.depth + 0.08,
          ]}
          raycast={() => null}
        />
      )}
    </group>
  );
}
