import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { blockKey, type WorldAction } from '../../../shared/multiplayer/types/world';
import { OFFICE_MEETING_DOOR, VOXEL_SIZE } from '../map/officeMapData';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import { enhancedVoxelParts } from '../engine/enhancedVoxelAssets';
import { renderBindings } from '../store/renderBindings';
import { useWorldProjection } from '../store/useWorldProjection';
import { networkAdapter, worldBindings } from '../store/worldBindings';
import { SoftVoxelMesh } from './SoftVoxelMesh';
import { VoxelInstancedGroup } from './VoxelInstancedGroup';
import { getSharedStandardMaterial, OFFICE_PALETTE, UNIT_BOX_GEO } from './voxelMaterials';

const MATERIAL_COLORS = {
  oak: OFFICE_PALETTE.woodOak,
  carpet: OFFICE_PALETTE.carpetGrey,
  metal: OFFICE_PALETTE.metalSecondary,
};

function handleAction(event: ThreeEvent<MouseEvent>, action: WorldAction): void {
  if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
  event.stopPropagation();
  void networkAdapter.submitWorldAction?.(action).then((result) => {
    if (!result.ok) worldBindings.notify('Không thể tương tác với vật thể này.', 'warning');
  });
}

function DroppedItem({
  itemId,
  id,
  x,
  y,
  z,
  yaw,
  owned,
  level,
  version,
}: {
  itemId: string;
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  owned: boolean;
  level?: number;
  version?: number;
}) {
  const catalogVisualRevision = useWorldProjection((s) => s.catalogVisualRevision);
  const parts = useMemo(() => {
    const item = renderBindings.getItemAppearance(itemId, version);
    return item ? enhancedVoxelParts(item, level) : null;
  }, [itemId, level, version, catalogVisualRevision]);
  if (!parts?.body.length) return null;
  return (
    <group
      position={[x, y, z]}
      rotation={[0, yaw, 0]}
      onClick={owned ? (event) => handleAction(event, { type: 'pickup', entityId: id }) : undefined}
    >
      <VoxelInstancedGroup boxes={parts.body} primitive="bevel" />
      {parts.effects.length > 0 && (
        <VoxelInstancedGroup
          boxes={parts.effects}
          roughness={0.36}
          emissive="#9271b3"
          emissiveIntensity={0.18}
          castShadow={false}
        />
      )}
    </group>
  );
}

function OfficeFixture({ entity }: { entity: import('../../../shared/multiplayer/types/world').WorldEntity }) {
  const item = entity.itemId && renderBindings.getItemAppearance(entity.itemId, entity.itemDefinitionVersion);
  if (!item) return null;
  const on = entity.instance?.behaviors.power === true;
  const brass = getSharedStandardMaterial('#b89154', 0.34, 0.68);
  const brassDark = getSharedStandardMaterial('#8d6c3b', 0.4, 0.62);
  return (
    <group position={[entity.x, entity.y, entity.z]} rotation={[0, entity.rotationY, 0]}>
      {/* Stepped brass pedestal */}
      <SoftVoxelMesh primitive="chamfer" material={brassDark} position={[0, 0.012, 0]} scale={[0.19, 0.024, 0.19]} />
      <SoftVoxelMesh primitive="chamfer" material={brass} position={[0, 0.032, 0]} scale={[0.15, 0.02, 0.15]} />
      {/* Vertical stem + elbow collar + reach arm */}
      <SoftVoxelMesh primitive="chamfer" material={brass} position={[0, 0.21, 0]} scale={[0.036, 0.36, 0.036]} />
      <SoftVoxelMesh primitive="chamfer" material={brassDark} position={[0, 0.39, 0]} scale={[0.056, 0.044, 0.056]} />
      <SoftVoxelMesh primitive="chamfer" material={brass} position={[0.04, 0.415, 0.04]} scale={[0.14, 0.028, 0.034]} />
      {/* Layered blocky lamp shade with brass rim trim */}
      <SoftVoxelMesh
        primitive="chamfer"
        material={brassDark}
        position={[0.06, 0.445, 0.06]}
        scale={[0.16, 0.022, 0.16]}
      />
      <SoftVoxelMesh primitive="bevel" position={[0.06, 0.388, 0.06]} scale={[0.205, 0.095, 0.205]}>
        <meshStandardMaterial
          color={on ? '#fff2d0' : '#d5cfc2'}
          roughness={0.55}
          emissive={on ? '#ffca6e' : '#000000'}
          emissiveIntensity={on ? 0.92 : 0}
          flatShading
        />
      </SoftVoxelMesh>
      <SoftVoxelMesh primitive="chamfer" material={brass} position={[0.06, 0.34, 0.06]} scale={[0.212, 0.014, 0.212]} />
    </group>
  );
}

export function ReplicatedWorldObjects() {
  const { entities, chunks } = useWorldProjection((state) => state.replicatedWorld);
  const door = OFFICE_MEETING_DOOR;
  const doorState = entities.find((entity) => entity.id === door.id);
  return (
    <group name="replicated-world">
      {Object.entries(chunks).map(([key, chunk]) => (
        <group key={key}>
          {chunk.blocks.map((block) => (
            <mesh
              key={blockKey(block)}
              geometry={UNIT_BOX_GEO}
              position={[block.x * VOXEL_SIZE, (block.y + 0.5) * VOXEL_SIZE, block.z * VOXEL_SIZE]}
              rotation={[0, (block.rotation * Math.PI) / 2, 0]}
              scale={VOXEL_SIZE}
            >
              <meshStandardMaterial
                color={MATERIAL_COLORS[block.material]}
                roughness={0.9}
                emissive={block.active ? '#271909' : '#000000'}
              />
            </mesh>
          ))}
        </group>
      ))}
      {entities
        .filter((entity) => entity.kind === 'fixture')
        .map((entity) => (
          <OfficeFixture key={entity.id} entity={entity} />
        ))}
      {entities.map((entity) =>
        entity.kind === 'item' && entity.itemId ? (
          <DroppedItem
            key={entity.id}
            id={entity.id}
            itemId={entity.itemId}
            x={entity.x}
            y={entity.y}
            z={entity.z}
            yaw={entity.rotationY}
            level={entity.itemEnhancement}
            version={entity.itemDefinitionVersion}
            owned={!entity.ownerId || entity.ownerId === networkAdapter.localPlayerId}
          />
        ) : null,
      )}
      {doorState && (
        <group position={[door.x, door.y, door.z - door.depth / 2]} rotation={[0, doorState.rotationY, 0]}>
          <group
            onClick={(event) => handleAction(event, { type: 'interact', entityId: door.id, active: !doorState.active })}
          >
            <SoftVoxelMesh
              primitive="panel"
              position={[0, 0, door.depth / 2]}
              scale={[door.width, door.height, door.depth]}
            >
              <meshStandardMaterial color="#aac5c8" transparent opacity={0.47} roughness={0.39} depthWrite={false} />
            </SoftVoxelMesh>
            <SoftVoxelMesh position={[door.width * 0.35, -0.12, door.depth + 0.018]} scale={[0.034, 0.2, 0.032]}>
              <meshStandardMaterial color="#a68b65" roughness={0.36} metalness={0.65} />
            </SoftVoxelMesh>
          </group>
        </group>
      )}
    </group>
  );
}
