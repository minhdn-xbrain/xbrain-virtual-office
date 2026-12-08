import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR } from '../map/officeMapData';
import type { AABB, OfficeMapData } from '../types/worldTypes';

const door = OFFICE_MEETING_DOOR;
const closedDoorMap: OfficeMapData = {
  ...OFFICE_MAP_DATA,
  colliders: [
    ...OFFICE_MAP_DATA.colliders,
    {
      minX: door.x - door.width / 2,
      maxX: door.x + door.width / 2,
      minZ: door.z - door.depth / 2,
      maxZ: door.z + door.depth / 2,
      id: door.id,
      label: door.id,
    },
  ],
};

export function officeMapWithDoor(closed: boolean, dynamicColliders?: readonly AABB[]): OfficeMapData {
  const base = closed ? closedDoorMap : OFFICE_MAP_DATA;
  if (!dynamicColliders || dynamicColliders.length === 0) return base;
  return {
    ...base,
    colliders: [...base.colliders, ...dynamicColliders],
  };
}

// Players can approach their seat anchor. Pets need the furniture footprint
// when selecting a place to settle or passing between workstations.
const petChairColliders = OFFICE_MAP_DATA.chairs
  .filter((chair) => chair.renderMesh)
  .map((chair) => {
    const seat = chair.kind === 'armchair' ? 0.36 : 0.267;
    const extent = seat * (Math.abs(Math.cos(chair.facingYaw)) + Math.abs(Math.sin(chair.facingYaw)));
    return {
      id: chair.id,
      label: chair.id,
      minX: chair.x - extent,
      maxX: chair.x + extent,
      minZ: chair.z - extent,
      maxZ: chair.z + extent,
    };
  });

const openPetMap: OfficeMapData = {
  ...OFFICE_MAP_DATA,
  colliders: [...OFFICE_MAP_DATA.colliders, ...petChairColliders],
};
const closedPetMap: OfficeMapData = {
  ...closedDoorMap,
  colliders: [...closedDoorMap.colliders, ...petChairColliders],
};

export function petMapWithDoor(closed: boolean, dynamicColliders?: readonly AABB[]): OfficeMapData {
  const base = closed ? closedPetMap : openPetMap;
  if (!dynamicColliders || dynamicColliders.length === 0) return base;
  return {
    ...base,
    colliders: [...base.colliders, ...dynamicColliders],
  };
}
