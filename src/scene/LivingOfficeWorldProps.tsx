import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getLocalDateKey } from '../engine/economyEngine';
import { getDailyHiddenObjects, getSeasonalWorldProps } from '../engine/livingOfficeEngine';
import { getVoxelAssetBoxes, transformVoxelBoxesToWorld } from '../engine/voxelAssetFactory';
import { useEconomyStore } from '../store/useEconomyStore';
import type { HiddenObjectSpawn } from '../types/v2';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import { getSharedBasicMaterial, UNIT_BOX_GEO, UNIT_RING_THIN_GEO } from './voxelMaterials';

function FloatingHiddenObject({ item, index }: { item: HiddenObjectSpawn; index: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const ringMat = useMemo(() => getSharedBasicMaterial(item.color, 0.75, true, false), [item.color]);

  useFrame(({ clock }) => {
    const g = groupRef.current;
    if (!g) return;
    const t = clock.getElapsedTime();
    g.position.y = 0.28 + Math.sin(t * 2.8 + index * 1.3) * 0.08;
    g.rotation.y = t * 1.4 + index;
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
        <mesh geometry={UNIT_BOX_GEO} scale={[0.22, 0.22, 0.22]}>
          <meshStandardMaterial
            color={item.color}
            emissive={item.color}
            emissiveIntensity={0.85}
            roughness={0.28}
          />
        </mesh>
        <mesh geometry={UNIT_BOX_GEO} position={[0, 0.14, 0]} scale={[0.1, 0.08, 0.1]}>
          <meshStandardMaterial
            color={item.accentColor}
            emissive={item.accentColor}
            emissiveIntensity={1.1}
            roughness={0.2}
          />
        </mesh>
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
  const activeSeasonalEvent = useEconomyStore((s) => s.world.activeSeasonalEvent);
  const collectedHiddenIds = useEconomyStore((s) => s.profile.collectedHiddenIds);
  const collectedDateKey = useEconomyStore((s) => s.profile.collectedHiddenIdsDateKey);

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

  const remainingHiddenObjects = useMemo(() => {
    const todayKey = getLocalDateKey();
    const all = getDailyHiddenObjects(todayKey);
    if (collectedDateKey !== todayKey) return all;
    const set = new Set(collectedHiddenIds);
    return all.filter((o) => !set.has(o.id));
  }, [collectedHiddenIds, collectedDateKey]);

  return (
    <group name="v2-living-office-world-props">
      {seasonalBoxes.length > 0 && (
        <VoxelInstancedGroup boxes={seasonalBoxes} roughness={0.62} metalness={0.12} />
      )}

      {remainingHiddenObjects.map((obj, idx) => (
        <FloatingHiddenObject key={obj.id} item={obj} index={idx} />
      ))}
    </group>
  );
}
