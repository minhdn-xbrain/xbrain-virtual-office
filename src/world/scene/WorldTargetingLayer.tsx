import { useShallow } from 'zustand/react/shallow';
import { getPlacedItemTargets } from '../engine/interaction/placedItemTargets';
import { useWorldProjection } from '../store/useWorldProjection';
import { worldBindings } from '../store/worldBindings';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { ARCADE_STATIONS } from '../config/arcadeStations';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import { inputManager } from '../engine/input/InputManager';
import {
  clearWorldTargetHover,
  ensureOfficeInteractionRuntimeInitialized,
  handleFloorWalkClick,
  handleWorldTargetClick,
  handleWorldTargetHover,
} from '../engine/interaction/officeInteractionRuntime';
import { useWorldHoverStore } from '../engine/interaction/worldHoverStore';
import { movementCoordinator } from '../engine/movement/MovementCoordinator';
import { A01_ANNOUNCEMENT_BOARD, A03_MEETING_PROJECTOR, OFFICE_MAP_DATA } from '../map/officeMapData';
import { useBuildModeStore } from '../store/useBuildModeStore';
import { useWorldStore } from '../store/useWorldStore';
import {
  getSharedBasicMaterial,
  INVISIBLE_HITBOX_MAT,
  UNIT_BOX_GEO,
  UNIT_PLANE_GEO,
  UNIT_RING_GEO,
} from './voxelMaterials';

interface StaticHitboxEntry {
  targetId: string;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

const _dummy = new THREE.Object3D();

/**
 * Centralized 3D World Targeting, Hover Highlight & Floor Click-to-Walk layer.
 *
 * Performance architecture:
 * - ONE InstancedMesh proxy collider serves all ~160 static world targets
 *   (81 chairs, 50+ desks, snap-slots, fixtures, coffee machine, boards, projector, gomoku, arcades).
 * - O(1) lookup from `e.instanceId` -> `targetId`.
 * - Single floor plane for Click-to-Walk (guarded against drags via PointerGestureManager).
 * - Single reusable #DF7138 hover ring + single floor destination pulse ring (zero per-frame allocations).
 */
export function WorldTargetingLayer() {
  const screen = useWorldStore((s) => s.screen);
  const collectedIds = useWorldProjection((s) => s.collectedHiddenIds);
  const getRemainingDailyHiddenObjects = worldBindings.getRemainingDailyHiddenObjects;
  const hovered = useWorldHoverStore((s) => s.hovered);

  const instancedRef = useRef<THREE.InstancedMesh>(null);
  const hoverRingRef = useRef<THREE.Mesh>(null);
  const destRingRef = useRef<THREE.Mesh>(null);
  const destInnerRingRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    ensureOfficeInteractionRuntimeInitialized();
    return () => {
      clearWorldTargetHover();
    };
  }, []);

  // Build compact raycast proxy list for all static interactive world objects
  const staticHitboxes = useMemo<StaticHitboxEntry[]>(() => {
    const list: StaticHitboxEntry[] = [];

    // 1. Functional interactables (placed first for priority hitboxes)
    for (const anchor of OFFICE_MAP_DATA.interactables) {
      if (anchor.kind === 'announcement-board') {
        const board = A01_ANNOUNCEMENT_BOARD;
        // The board spans Z in world space. Its local X edge follows the rotated frame.
        list.push({
          targetId: anchor.id,
          x: board.x,
          y: board.y,
          z: board.z,
          sx: board.depth + 0.08,
          sy: board.height + 0.08,
          sz: board.width,
          rotY: board.rotationY,
        });
        continue;
      }
      if (anchor.kind === 'meeting-projector') {
        const projector = A03_MEETING_PROJECTOR;
        list.push({
          targetId: anchor.id,
          x: projector.x,
          y: projector.y,
          z: projector.z,
          sx: projector.width + 0.08,
          sy: projector.height + 0.08,
          sz: projector.depth,
          rotY: projector.rotationY,
        });
        continue;
      }
      const dims =
        anchor.kind === 'coffee-machine'
          ? { sx: 0.75, sy: 0.9, sz: 0.65, y: 1.1 }
          : { sx: 1.15, sy: 0.72, sz: 1.15, y: 0.45 }; // gomoku-table
      list.push({
        targetId: anchor.id,
        x: anchor.x,
        y: dims.y,
        z: anchor.z,
        sx: dims.sx,
        sy: dims.sy,
        sz: dims.sz,
        rotY: 0,
      });
    }

    // 2. Arcade stations
    for (const station of ARCADE_STATIONS) {
      list.push({
        targetId: station.id,
        x: station.x,
        y: 0.9,
        z: station.z,
        sx: 0.85,
        sy: 1.75,
        sz: 0.85,
        rotY: station.rotationY,
      });
    }

    // 3. Snap slots (compact tabletop zones above desks/counters)
    for (const slot of OFFICE_MAP_DATA.snapSlots) {
      list.push({
        targetId: slot.slotId,
        x: slot.position.x,
        y: slot.position.y + 0.16,
        z: slot.position.z,
        sx: 0.52,
        sy: 0.34,
        sz: 0.48,
        rotY: slot.rotationY,
      });
    }

    // 5. Chairs (81 seats)
    for (const chair of OFFICE_MAP_DATA.chairs) {
      list.push({
        targetId: chair.id,
        x: chair.x,
        y: chair.seatY + 0.12,
        z: chair.z,
        sx: 0.62,
        sy: 0.92,
        sz: 0.62,
        rotY: chair.facingYaw,
      });
    }

    // 6. Claimable A02 Desks (50 desks)
    for (const desk of OFFICE_MAP_DATA.desks) {
      if (desk.zoneId !== 'A02' || desk.isExecutive || desk.isReception) continue;
      list.push({
        targetId: desk.id,
        x: desk.x,
        y: 0.42,
        z: desk.z,
        sx: desk.width * 0.96,
        sy: 0.78,
        sz: desk.depth * 0.94,
        rotY: desk.rotationY,
      });
    }

    return list;
  }, []);

  const itemGeometry = useWorldProjection(
    useShallow((state) =>
      getPlacedItemTargets(state).map((target) =>
        JSON.stringify([
          target.id,
          target.worldX,
          target.worldY,
          target.worldZ,
          target.metadata?.placedItem?.rotationY,
          target.metadata?.placedItem?.scale,
          target.metadata?.placedItem?.ownerId !== undefined,
        ]),
      ),
    ),
  );
  const hitboxes = useMemo(
    () => [
      ...itemGeometry.map((geometry): StaticHitboxEntry => {
        const [targetId, x, y, z, rotY, scale, owned] = JSON.parse(geometry) as [
          string,
          number,
          number,
          number,
          number,
          number,
          boolean,
        ];
        const size = owned ? Math.max(0.2, 0.32 * scale) : 0.4;
        return { targetId, x, y: y + size * 0.54, z, rotY, sx: size, sy: size * 1.15, sz: size };
      }),
      ...staticHitboxes,
    ],
    [itemGeometry, staticHitboxes],
  );

  useLayoutEffect(() => {
    const mesh = instancedRef.current;
    if (!mesh) return;
    for (let i = 0; i < hitboxes.length; i += 1) {
      const h = hitboxes[i];
      _dummy.position.set(h.x, h.y, h.z);
      _dummy.rotation.set(0, h.rotY, 0);
      _dummy.scale.set(h.sx, h.sy, h.sz);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [hitboxes, screen]);

  const remainingHidden = useMemo(() => {
    void collectedIds;
    return getRemainingDailyHiddenObjects();
  }, [collectedIds, getRemainingDailyHiddenObjects]);

  const hoverRingMat = useMemo(() => getSharedBasicMaterial('#DF7138', 0.88, true, false), []);
  const hoverBlockedMat = useMemo(() => getSharedBasicMaterial('#94a3b8', 0.7, true, false), []);
  const destRingMat = useMemo(() => getSharedBasicMaterial('#DF7138', 0.85, true, false), []);

  // Animate hover ring & Click-to-Walk floor destination ring without React re-renders
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();

    const hRing = hoverRingRef.current;
    if (hRing) {
      const currentHover = useWorldHoverStore.getState().hovered;
      if (currentHover && screen === 'playing') {
        hRing.visible = true;
        hRing.position.set(currentHover.worldX, 0.042, currentHover.worldZ);
        const pulse = 1 + Math.sin(t * 5.2) * 0.05;
        const baseScale =
          currentHover.targetType === 'desk' ? 0.72 : currentHover.targetType === 'gomoku-table' ? 0.78 : 0.48;
        hRing.scale.set(baseScale * pulse, baseScale * pulse, 1);
        hRing.material = currentHover.available ? hoverRingMat : hoverBlockedMat;
      } else {
        hRing.visible = false;
      }
    }

    const dRing = destRingRef.current;
    const dInner = destInnerRingRef.current;
    if (dRing && dInner) {
      const mv = movementCoordinator.getState();
      if (mv.active && mv.destination && screen === 'playing') {
        const pulse = 0.34 + ((t * 0.9) % 1) * 0.24;
        dRing.visible = true;
        dRing.position.set(mv.destination.x, 0.036, mv.destination.z);
        dRing.scale.set(pulse, pulse, 1);

        dInner.visible = true;
        dInner.position.set(mv.destination.x, 0.038, mv.destination.z);
        dInner.scale.set(0.22, 0.22, 1);
      } else {
        dRing.visible = false;
        dInner.visible = false;
      }
    }
  });

  if (screen !== 'playing') return null;

  const handleInstancedMove = (e: ThreeEvent<PointerEvent>) => {
    if (useBuildModeStore.getState().active) return;
    if (!inputManager.contextManager.isWorldPointerAllowed()) return;
    if (sharedPointerGesture.isCameraRotating) return;
    if (e.instanceId === undefined) return;
    const entry = hitboxes[e.instanceId];
    if (!entry) return;
    e.stopPropagation();
    handleWorldTargetHover(entry.targetId, e.clientX, e.clientY);
  };

  const handleInstancedClick = (e: ThreeEvent<MouseEvent>) => {
    if (useBuildModeStore.getState().active) return;
    if (!inputManager.contextManager.isWorldPointerAllowed()) return;
    if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
    if (e.instanceId === undefined) return;
    const entry = hitboxes[e.instanceId];
    if (!entry) return;
    e.stopPropagation();
    handleWorldTargetClick(entry.targetId);
  };

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (useBuildModeStore.getState().active) return;
    if (!inputManager.contextManager.isWorldPointerAllowed()) return;
    if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
    // Only primary click (button 0) without Shift
    if (e.button !== 0 || e.shiftKey) return;
    e.stopPropagation();
    handleFloorWalkClick(e.point.x, e.point.z);
  };

  return (
    <group name="world-targeting-layer">
      {/* 1. Single InstancedMesh raycast proxy for ~160 static world targets */}
      <instancedMesh
        ref={instancedRef}
        args={[UNIT_BOX_GEO, INVISIBLE_HITBOX_MAT, hitboxes.length]}
        frustumCulled={false}
        onPointerMove={handleInstancedMove}
        onPointerOut={() => {
          clearWorldTargetHover();
        }}
        onClick={handleInstancedClick}
      />

      {/* 2. Dynamic uncollected daily hidden objects */}
      {remainingHidden.map((obj) => (
        <mesh
          key={`hit-hidden-${obj.id}`}
          geometry={UNIT_BOX_GEO}
          material={INVISIBLE_HITBOX_MAT}
          position={[obj.x, 0.35, obj.z]}
          scale={[0.55, 0.55, 0.55]}
          onPointerMove={(e) => {
            if (!inputManager.contextManager.isWorldPointerAllowed()) return;
            e.stopPropagation();
            handleWorldTargetHover(obj.id, e.clientX, e.clientY);
          }}
          onPointerOut={() => clearWorldTargetHover()}
          onClick={(e) => {
            if (!inputManager.contextManager.isWorldPointerAllowed()) return;
            if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
            e.stopPropagation();
            handleWorldTargetClick(obj.id);
          }}
        />
      ))}

      {/* 3. Walkable Floor Click-to-Walk plane (strictly below furniture hitboxes) */}
      <mesh
        name="floor-click-walk-plane"
        geometry={UNIT_PLANE_GEO}
        material={INVISIBLE_HITBOX_MAT}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        scale={[OFFICE_MAP_DATA.width, OFFICE_MAP_DATA.depth, 1]}
        onPointerMove={() => {
          if (hovered !== null) {
            clearWorldTargetHover();
          }
        }}
        onClick={handleFloorClick}
      />

      {/* 4. Subtle #DF7138 World Hover Highlight Ring */}
      <mesh
        ref={hoverRingRef}
        visible={false}
        geometry={UNIT_RING_GEO}
        material={hoverRingMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.042, 0]}
        raycast={() => null}
      />

      {/* 5. Click-to-Walk Floor Destination Marker (outer pulse + inner core) */}
      <mesh
        ref={destRingRef}
        visible={false}
        geometry={UNIT_RING_GEO}
        material={destRingMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.036, 0]}
        raycast={() => null}
      />
      <mesh
        ref={destInnerRingRef}
        visible={false}
        geometry={UNIT_RING_GEO}
        material={destRingMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.038, 0]}
        raycast={() => null}
      />
    </group>
  );
}
