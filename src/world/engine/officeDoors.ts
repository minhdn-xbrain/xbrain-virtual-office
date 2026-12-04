import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR } from '../map/officeMapData';

const door = OFFICE_MEETING_DOOR;
const closedDoorMap = {
  ...OFFICE_MAP_DATA,
  colliders: [...OFFICE_MAP_DATA.colliders, {
    minX: door.x - door.width / 2, maxX: door.x + door.width / 2,
    minZ: door.z - door.depth / 2, maxZ: door.z + door.depth / 2, id: door.id, label: door.id,
  }],
};

export function officeMapWithDoor(closed: boolean) {
  return closed ? closedDoorMap : OFFICE_MAP_DATA;
}
