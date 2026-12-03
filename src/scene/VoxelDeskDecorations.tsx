import { useMemo } from 'react';
import { getCatalogItemById } from '../config/itemCatalog';
import { DESK_SLOT_IDS, DESK_SURFACE_Y, getDeskSlotWorldTransform } from '../engine/deskSystem';
import { getVoxelAssetBoxes, transformVoxelBoxesToWorld } from '../engine/voxelAssetFactory';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useEconomyStore } from '../store/useEconomyStore';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';

/**
 * Batched 3D renderer for all placed My Desk decorations across A02 claimed desks,
 * plus a compact wooden/brass voxel desk nameplate stand on each claimed desk.
 * Recomputes geometry strictly when `world.deskLayouts` changes (zero per-frame React overhead).
 */
export function VoxelDeskDecorations() {
  const deskLayouts = useEconomyStore((s) => s.world.deskLayouts);

  const deskById = useMemo(
    () => new Map(OFFICE_MAP_DATA.desks.map((d) => [d.id, d])),
    [],
  );

  const { decorBoxes, nameplateBoxes } = useMemo(() => {
    const decor: VoxelBoxSpec[] = [];
    const plates: VoxelBoxSpec[] = [];

    for (const layout of Object.values(deskLayouts)) {
      const desk = deskById.get(layout.deskId);
      if (!desk) continue;

      // Subtle voxel owner nameplate stand at front-center-left edge of claimed desk
      const cos = Math.cos(desk.rotationY);
      const sin = Math.sin(desk.rotationY);
      const lx = -0.22;
      const lz = 0.29;
      const px = desk.x + lx * cos + lz * sin;
      const pz = desk.z - lx * sin + lz * cos;

      plates.push(
        {
          pos: [px, DESK_SURFACE_Y + 0.014, pz],
          scale: [0.22, 0.028, 0.06],
          rotY: desk.rotationY,
          color: '#78350f',
        },
        {
          pos: [px, DESK_SURFACE_Y + 0.048, pz],
          scale: [0.2, 0.055, 0.024],
          rotY: desk.rotationY,
          color: '#f59e0b',
        },
      );

      // Render each populated slot via cached VoxelAssetFactory recipes
      for (const slotId of DESK_SLOT_IDS) {
        const itemId = layout.slots[slotId];
        if (!itemId) continue;
        const item = getCatalogItemById(itemId);
        if (!item) continue;

        const tf = getDeskSlotWorldTransform(desk, slotId);
        const localBoxes = getVoxelAssetBoxes(item);
        const worldBoxes = transformVoxelBoxesToWorld(
          localBoxes,
          tf.x,
          tf.y,
          tf.z,
          tf.rotationY,
        );
        for (const wb of worldBoxes) {
          decor.push(wb);
        }
      }
    }

    return { decorBoxes: decor, nameplateBoxes: plates };
  }, [deskLayouts, deskById]);

  if (decorBoxes.length === 0 && nameplateBoxes.length === 0) {
    return null;
  }

  return (
    <group name="v2-my-desk-decorations">
      {decorBoxes.length > 0 && (
        <VoxelInstancedGroup boxes={decorBoxes} roughness={0.72} metalness={0.08} />
      )}
      {nameplateBoxes.length > 0 && (
        <VoxelInstancedGroup boxes={nameplateBoxes} roughness={0.42} metalness={0.45} />
      )}
    </group>
  );
}
