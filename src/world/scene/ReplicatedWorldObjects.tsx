import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { blockKey, type WorldAction } from '../../../shared/multiplayer/types/world';
import { OFFICE_MEETING_DOOR, VOXEL_SIZE } from '../map/officeMapData';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import { getVoxelAssetBoxes } from '../engine/voxelAssetFactory';
import { renderBindings } from '../store/renderBindings';
import { useWorldProjection } from '../store/useWorldProjection';
import { networkAdapter, worldBindings } from '../store/worldBindings';
import { VoxelInstancedGroup } from './VoxelInstancedGroup';
import { OFFICE_PALETTE, UNIT_BOX_GEO } from './voxelMaterials';

const MATERIAL_COLORS = { oak: OFFICE_PALETTE.woodOak, carpet: OFFICE_PALETTE.carpetGrey, metal: OFFICE_PALETTE.metalSecondary };

function handleAction(event: ThreeEvent<MouseEvent>, action: WorldAction): void {
  if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
  event.stopPropagation();
  void networkAdapter.submitWorldAction?.(action).then((result) => {
    if (!result.ok) worldBindings.notify('Không thể tương tác với vật thể này.', 'warning');
  });
}

function DroppedItem({ itemId, id, x, y, z, yaw, owned }: {
  itemId: string; id: string; x: number; y: number; z: number; yaw: number; owned: boolean;
}) {
  const boxes = useMemo(() => {
    const item = renderBindings.getItemAppearance(itemId);
    return item ? [...getVoxelAssetBoxes(item)] : [];
  }, [itemId]);
  if (!boxes.length) return null;
  return (
    <group position={[x, y, z]} rotation={[0, yaw, 0]} onClick={owned ? (event) => handleAction(event, { type: 'pickup', entityId: id }) : undefined}>
      <VoxelInstancedGroup boxes={boxes} roughness={0.8} metalness={0.05} />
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
            <mesh key={blockKey(block)} geometry={UNIT_BOX_GEO}
              position={[block.x * VOXEL_SIZE, (block.y + 0.5) * VOXEL_SIZE, block.z * VOXEL_SIZE]}
              rotation={[0, block.rotation * Math.PI / 2, 0]} scale={VOXEL_SIZE}>
              <meshStandardMaterial color={MATERIAL_COLORS[block.material]} roughness={0.9} emissive={block.active ? '#271909' : '#000000'} />
            </mesh>
          ))}
        </group>
      ))}
      {entities.map((entity) => entity.kind === 'item' && entity.itemId ? (
        <DroppedItem key={entity.id} id={entity.id} itemId={entity.itemId} x={entity.x} y={entity.y} z={entity.z}
          yaw={entity.rotationY} owned={!entity.ownerId || entity.ownerId === networkAdapter.localPlayerId} />
      ) : null)}
      {doorState && (
        <group position={[door.x, door.y, door.z - door.depth / 2]} rotation={[0, doorState.rotationY, 0]}>
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0, door.depth / 2]} scale={[door.width, door.height, door.depth]}
            onClick={(event) => handleAction(event, { type: 'interact', entityId: door.id, active: !doorState.active })}>
            <meshStandardMaterial color="#96bcca" transparent opacity={0.55} roughness={0.23} />
          </mesh>
        </group>
      )}
    </group>
  );
}
