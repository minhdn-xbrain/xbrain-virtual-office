import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR } from '../map/officeMapData';

const door = OFFICE_MEETING_DOOR;
const closedDoorMap = {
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

export function officeMapWithDoor(closed: boolean) {
  return closed ? closedDoorMap : OFFICE_MAP_DATA;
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

const openPetMap = {
  ...OFFICE_MAP_DATA,
  colliders: [...OFFICE_MAP_DATA.colliders, ...petChairColliders],
};
const closedPetMap = {
  ...closedDoorMap,
  colliders: [...closedDoorMap.colliders, ...petChairColliders],
};

export function petMapWithDoor(closed: boolean) {
  return closed ? closedPetMap : openPetMap;
}
