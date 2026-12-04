import { useWorldProjection } from '../store/useWorldProjection';
import { worldBindings } from '../store/worldBindings';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getSeasonalWorldProps } from '../config/seasonalProps';
import { getVoxelAssetBoxes, transformVoxelBoxesToWorld } from '../engine/voxelAssetFactory';
import { getAmbientAnimationScale } from '../engine/visualLod';
import type { HiddenObjectSpawn } from '../../kernel/types/activity';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import { SoftVoxelMesh } from './SoftVoxelMesh';
import { getSharedBasicMaterial, UNIT_RING_THIN_GEO } from './voxelMaterials';

function FloatingHiddenObject({ item, index }: { item: HiddenObjectSpawn; index: number }) {
  const quality = useWorldProjection((s) => s.graphicsQuality);
  const motion = getAmbientAnimationScale(quality, 'collectible');
  const time = useRef(index * 1.3);
  const groupRef = useRef<THREE.Group>(null);
  const ringMat = useMemo(() => getSharedBasicMaterial(item.color, 0.75, true, false), [item.color]);

  useFrame((_state, dt) => {
    const g = groupRef.current;
    if (!g) return;
    time.current += Math.min(dt, 0.1) * (0.28 + motion * 0.45);
    g.position.y = 0.28 + Math.sin(time.current * 2.2) * (0.024 + motion * 0.041);
    g.rotation.y = time.current;
  });

  return (
    <group name={`hidden-object-${item.id}`} position={[item.x, 0, item.z]}>
      {/* Ground sparkle ring */}
      <mesh
        geometry={UNIT_RING_THIN_GEO}
        material={ringMat}
        position={[0, 0.025, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[0.3, 0.3, 1]}
      />

      {/* Spinning glowing voxel crystal / parcel */}
      <group ref={groupRef} position={[0, 0.28, 0]}>
        <SoftVoxelMesh primitive="bevel" scale={[0.22, 0.22, 0.22]}>
          <meshStandardMaterial
            color={item.color}
            emissive={item.color}
            emissiveIntensity={0.54}
            roughness={0.28}
          />
        </SoftVoxelMesh>
        <SoftVoxelMesh primitive="bevel" position={[0, 0.14, 0]} scale={[0.1, 0.08, 0.1]}>
          <meshStandardMaterial
            color={item.accentColor}
            emissive={item.accentColor}
            emissiveIntensity={0.78}
            roughness={0.2}
          />
        </SoftVoxelMesh>
      </group>
    </group>
  );
}

/**
 * Renders:
 * 1. Batched instanced 3D Seasonal Event decorations (Tết, Giáng Sinh, Sinh nhật Công ty)
 * 2. Remaining uncollected Daily Hidden Objects (5 walkable spots across A01–A06)
 */
export function LivingOfficeWorldProps() {
  const activeSeasonalEvent = useWorldProjection((s) => s.activeSeasonalEvent);
  const collectedHiddenIds = useWorldProjection((s) => s.collectedHiddenIds);
  const collectedDateKey = useWorldProjection((s) => s.collectedHiddenIdsDateKey);

  const seasonalBoxes = useMemo(() => {
    const placements = getSeasonalWorldProps(activeSeasonalEvent);
    const all: VoxelBoxSpec[] = [];
    for (const p of placements) {
      const local = getVoxelAssetBoxes({
        id: p.id,
        baseModel: p.baseModel,
        scale: p.scale,
        palette: p.palette,
      });
      const world = transformVoxelBoxesToWorld(local, p.x, p.y, p.z, p.rotY);
      for (const wb of world) all.push(wb);
    }
    return all;
  }, [activeSeasonalEvent]);

  const remainingHiddenObjects = useMemo(
    () => worldBindings.getRemainingDailyHiddenObjects(),
    [collectedHiddenIds, collectedDateKey],
  );

  return (
    <group name="living-office-world-props">
      {seasonalBoxes.length > 0 && (
        <VoxelInstancedGroup boxes={seasonalBoxes} roughness={0.62} metalness={0.12} />
      )}

      {remainingHiddenObjects.map((obj, idx) => (
        <FloatingHiddenObject key={obj.id} item={obj} index={idx} />
      ))}
    </group>
  );
}
