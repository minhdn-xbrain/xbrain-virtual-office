import { FunctionalDeskItem, OfficeRadioPlayback } from './FunctionalDeskItems';
import { Fragment } from 'react';
import { renderBindings } from '../store/renderBindings';
import { useWorldProjection } from '../store/useWorldProjection';
import { useMemo } from 'react';
import { enhancedVoxelParts } from '../engine/enhancedVoxelAssets';
import { transformVoxelBoxesToWorld } from '../engine/voxelAssetFactory';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';

/**
 * Batched 3D renderer for all placed My Desk decorations across A02 claimed desks,
 * plus a compact wooden/brass voxel desk nameplate stand on each claimed desk.
 * Recomputes geometry strictly when `world.deskLayouts` changes (zero per-frame React overhead).
 */
export function VoxelDeskDecorations() {
  const catalogVisualRevision = useWorldProjection((s) => s.catalogVisualRevision);
  const layoutComposition = useWorldProjection((state) =>
    JSON.stringify(
      Object.values(state.deskLayouts).map((layout) => [
        layout.deskId,
        layout.slots,
        layout.slotDefinitionVersions,
        layout.slotEnhancements,
      ]),
    ),
  );

  const deskById = useMemo(() => new Map(OFFICE_MAP_DATA.desks.map((d) => [d.id, d])), []);

  const { decorBoxes, effectBoxes, nameplateBoxes } = useMemo(() => {
    const decor: VoxelBoxSpec[] = [];
    const plates: VoxelBoxSpec[] = [];
    const effects: VoxelBoxSpec[] = [];

    for (const layout of Object.values(useWorldProjection.getState().deskLayouts)) {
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
          pos: [px, renderBindings.deskSurfaceY + 0.014, pz],
          scale: [0.22, 0.028, 0.06],
          rotY: desk.rotationY,
          color: '#80614a',
          material: 'walnut',
        },
        {
          pos: [px, renderBindings.deskSurfaceY + 0.048, pz],
          scale: [0.2, 0.055, 0.024],
          rotY: desk.rotationY,
          color: '#bd9c67',
        },
      );

      // Render each populated slot via cached VoxelAssetFactory recipes
      for (const slotId of renderBindings.deskSlotIds) {
        const itemId = layout.slots[slotId];
        if (!itemId) continue;
        const item = renderBindings.getItemAppearance(itemId, layout.slotDefinitionVersions?.[slotId]);
        if (!item) continue;

        const tf = renderBindings.getDeskSlotWorldTransform(desk, slotId);
        const { body, effects: extras } = enhancedVoxelParts(item, layout.slotEnhancements?.[slotId]);
        if (extras.length) effects.push(...transformVoxelBoxesToWorld(extras, tf.x, tf.y, tf.z, tf.rotationY));
        const worldBoxes = transformVoxelBoxesToWorld(body, tf.x, tf.y, tf.z, tf.rotationY);
        for (const wb of worldBoxes) {
          decor.push(wb);
        }
      }
    }

    return { decorBoxes: decor, effectBoxes: effects, nameplateBoxes: plates };
  }, [layoutComposition, deskById, catalogVisualRevision]);

  if (decorBoxes.length === 0 && nameplateBoxes.length === 0) {
    return null;
  }

  return (
    <group name="my-desk-decorations">
      <DeskItemEffects />
      {decorBoxes.length > 0 && <VoxelInstancedGroup boxes={decorBoxes} primitive="bevel" />}
      {effectBoxes.length > 0 && (
        <VoxelInstancedGroup
          boxes={effectBoxes}
          roughness={0.36}
          metalness={0.18}
          emissive="#9271b3"
          emissiveIntensity={0.18}
          castShadow={false}
        />
      )}
      {nameplateBoxes.length > 0 && (
        <VoxelInstancedGroup boxes={nameplateBoxes} primitive="chamfer" material="brushedMetal" />
      )}
    </group>
  );
}

function DeskItemEffects() {
  const layouts = useWorldProjection((state) => state.deskLayouts);
  useWorldProjection((state) => state.catalogVisualRevision);
  return (
    <>
      <OfficeRadioPlayback />
      {OFFICE_MAP_DATA.desks.map((desk) => {
        const layout = layouts[desk.id];
        if (!layout) return null;
        return (
          <Fragment key={desk.id}>
            {renderBindings.deskSlotIds.map((slot) => {
              const id = layout.slots[slot];
              const state = layout.slotInstances?.[slot];
              if (!id) return null;
              const item = renderBindings.getItemAppearance(
                id,
                state?.definitionVersion ?? layout.slotDefinitionVersions?.[slot],
              );
              if (!item?.behaviors?.length) return null;
              const tf = renderBindings.getDeskSlotWorldTransform(desk, slot);
              return (
                <FunctionalDeskItem
                  key={state?.id ?? slot}
                  model={item.baseModel}
                  state={state?.behaviors}
                  palette={item.palette}
                  scale={item.scale}
                  position={[tf.x, tf.y, tf.z]}
                  yaw={tf.rotationY}
                />
              );
            })}
          </Fragment>
        );
      })}
    </>
  );
}
