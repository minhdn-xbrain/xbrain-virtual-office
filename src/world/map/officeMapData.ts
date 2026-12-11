import type {
  AABB,
  ChairData,
  DeskLampData,
  DeskUnit,
  OfficeMapData,
  PropItem,
  SnapSlotData,
  WallSegment,
  WorldInteractableAnchor,
  ZoneData,
  ZoneNavAnchor,
} from '../types/worldTypes';
import type { ZoneId } from '../../kernel/types/zone';

/**
 * XBrain Office map for 60 people (32.0m East-West x 24.0m North-South = 768 m², Ceiling 3.0m)
 * Deterministic spatial plan aligned strictly to 0.125m standard voxels (0.0625m detail voxels)
 * and 0.5m A* navigation grid cells.
 *
 * Coordinate system (Three.js Y-up, centered at origin):
 * - X in [-16.0, +16.0] (West Wing: [-16, -6], Central Spine: [-6, -4], East Wing: [-4, +16])
 * - Z in [-12.0, +12.0] (North = -12.0, South = +12.0)
 *
 * Non-Overlapping Zone Partition (768 m² total):
 * - A05 Manager Office:      10m x  7m =  70 m²  (X: [-16, -6], Z: [-12,  -5])  ->  4 seats
 * - A04 Coffee Corner:       10m x  8m =  80 m²  (X: [-16, -6], Z: [ -5,   3])  ->  8 seats
 * - A03 Meeting Room:        10m x  9m =  90 m²  (X: [-16, -6], Z: [  3,  12])  -> 12 seats
 * - Central Spine Corridor:   2m x 24m =  48 m²  (X: [ -6, -4], Z: [-12,  12])  -> Clear 2m spine
 * - A02 Open Workspace:      20m x 17m = 340 m²  (X: [ -4, 16], Z: [-12,   5])  -> 50 desks / 50 seats
 * - A06 Social Zone:         10m x  7m =  70 m²  (X: [ -4,  6], Z: [  5,  12])  ->  4 seats
 * - A01 Reception:           10m x  7m =  70 m²  (X: [  6, 16], Z: [  5,  12])  ->  3 seats
 * Total seats = 81 (50 dedicated desks in A02 + 31 meeting/pantry/lounge/exec/reception seats)
 */

export const WORLD_WIDTH = 32.0;
export const WORLD_DEPTH = 24.0;
export const HALF_WORLD_WIDTH = WORLD_WIDTH / 2; // 16.0
export const HALF_WORLD_DEPTH = WORLD_DEPTH / 2; // 12.0
export const VOXEL_SIZE = 0.125;
export const DETAIL_VOXEL_SIZE = 0.0625;

export const WORLD_BOUNDS = {
  minX: -HALF_WORLD_WIDTH,
  maxX: HALF_WORLD_WIDTH,
  minZ: -HALF_WORLD_DEPTH,
  maxZ: HALF_WORLD_DEPTH,
} as const;

export const CENTRAL_SPINE_CORRIDOR = {
  minX: -6.0,
  maxX: -4.0,
  minZ: -12.0,
  maxZ: 12.0,
  width: 2.0,
} as const;

const BLACK_MESH_CHAIR = '#282c30';
const PALE_FRAME_CHAIR = '#c9c7c1';
const CAFE_CHAIR_COLOR = '#b87a4b';
const LOUNGE_SOFA_COLOR = '#c9c7c1';

const ZONES: ZoneData[] = [
  {
    id: 'A01',
    code: 'A01',
    nameVi: 'Lễ tân',
    minX: 6.0,
    maxX: 16.0,
    minZ: 5.0,
    maxZ: 12.0,
    accentColor: '#df7138',
  },
  {
    id: 'A02',
    code: 'A02',
    nameVi: 'Khu làm việc',
    minX: -4.0,
    maxX: 16.0,
    minZ: -12.0,
    maxZ: 5.0,
    accentColor: '#3b82f6',
  },
  {
    id: 'A03',
    code: 'A03',
    nameVi: 'Phòng họp',
    minX: -16.0,
    maxX: -6.0,
    minZ: 3.0,
    maxZ: 12.0,
    accentColor: '#ea580c',
  },
  {
    id: 'A04',
    code: 'A04',
    nameVi: 'Góc cà phê',
    minX: -16.0,
    maxX: -6.0,
    minZ: -5.0,
    maxZ: 3.0,
    accentColor: '#d97706',
  },
  {
    id: 'A05',
    code: 'A05',
    nameVi: 'Phòng quản lý',
    minX: -16.0,
    maxX: -6.0,
    minZ: -12.0,
    maxZ: -5.0,
    accentColor: '#1e293b',
  },
  {
    id: 'A06',
    code: 'A06',
    nameVi: 'Khu giao lưu',
    minX: -4.0,
    maxX: 6.0,
    minZ: 5.0,
    maxZ: 12.0,
    accentColor: '#16a34a',
  },
];

// ============================================================================
// STRUCTURAL WALLS, GLAZED EXTERIOR FACADES, PARTITIONS & PRIVACY SCREENS
// ============================================================================

const WALLS: WallSegment[] = [
  // --- Exterior Perimeter Walls (32m x 24m) ---
  {
    id: 'wall-north-glass',
    x: 0.0,
    z: -11.875,
    width: 32.0,
    depth: 0.25,
    height: 3.0,
    kind: 'solid',
    hasWindow: true,
    windowAxis: 'x',
  },
  {
    id: 'wall-west-glass',
    x: -15.875,
    z: 0.0,
    width: 0.25,
    depth: 24.0,
    height: 3.0,
    kind: 'solid',
    hasWindow: true,
    windowAxis: 'z',
  },
  {
    id: 'wall-east-cutaway',
    x: 15.875,
    z: 0.0,
    width: 0.25,
    depth: 24.0,
    height: 1.35,
    kind: 'cutaway',
  },
  // South perimeter: cutaway under A03 + Spine + A06, glazed entrance at SE Reception A01
  {
    id: 'wall-south-cutaway',
    x: -5.0,
    z: 11.875,
    width: 22.0,
    depth: 0.25,
    height: 1.35,
    kind: 'cutaway',
  },
  {
    id: 'wall-south-reception-west',
    x: 8.5,
    z: 11.875,
    width: 5.0,
    depth: 0.25,
    height: 1.45,
    kind: 'solid',
    hasWindow: true,
    windowAxis: 'x',
  },
  {
    id: 'wall-south-entrance-a19',
    x: 12.0,
    z: 11.875,
    width: 2.0,
    depth: 0.25,
    height: 2.6,
    kind: 'entrance',
    windowAxis: 'x',
  },
  {
    id: 'wall-south-reception-east',
    x: 14.5,
    z: 11.875,
    width: 3.0,
    depth: 0.25,
    height: 2.6,
    kind: 'solid',
    hasWindow: true,
    windowAxis: 'x',
  },

  // --- West Wing Interior Partitions (all doorways >= 2.0m clear width) ---
  // A05 / A04 divider at Z = -5.0 (Burnt-orange accent panel on North A05 face)
  {
    id: 'part-a05-a04',
    x: -11.0,
    z: -5.0,
    width: 9.75,
    depth: 0.25,
    height: 2.4,
    kind: 'solid',
    accentNorthColor: '#df7138',
  },
  // A04 / A03 divider at Z = +3.0
  {
    id: 'part-a04-a03',
    x: -11.0,
    z: 3.0,
    width: 9.75,
    depth: 0.25,
    height: 2.4,
    kind: 'solid',
  },
  // A05 East glass partition at X = -6.0 (2.0m clear doorway at Z in [-8.5, -6.5])
  {
    id: 'part-a05-east-north',
    x: -6.0,
    z: -10.125,
    width: 0.25,
    depth: 3.25,
    height: 2.4,
    kind: 'glass',
  },
  {
    id: 'part-a05-east-south',
    x: -6.0,
    z: -5.75,
    width: 0.25,
    depth: 1.5,
    height: 2.4,
    kind: 'glass',
  },
  // A04 East framing walls at X = -6.0 (wide 4.0m open archway at Z in [-3.0, +1.0])
  {
    id: 'part-a04-east-north',
    x: -6.0,
    z: -4.0,
    width: 0.25,
    depth: 2.0,
    height: 2.4,
    kind: 'solid',
  },
  {
    id: 'part-a04-east-south',
    x: -6.0,
    z: 2.0,
    width: 0.25,
    depth: 2.0,
    height: 2.4,
    kind: 'solid',
  },
  // A03 East glass partition at X = -6.0 (2.0m clear doorway at Z in [5.5, 7.5])
  {
    id: 'part-a03-east-north',
    x: -6.0,
    z: 4.25,
    width: 0.25,
    depth: 2.5,
    height: 2.4,
    kind: 'glass',
  },
  {
    id: 'part-a03-east-south',
    x: -6.0,
    z: 9.625,
    width: 0.25,
    depth: 4.25,
    height: 2.4,
    kind: 'glass',
  },

  // --- Reception Privacy Divider Screening A02 Open Workspace (Z = 5.0) ---
  {
    id: 'part-reception-divider',
    x: 10.5,
    z: 5.0,
    width: 5.75,
    depth: 0.25,
    height: 1.65,
    kind: 'solid',
    color: '#17191b',
  },

  // --- Vertical Timber-Slat Accent Dividers ---
  {
    id: 'slat-a06-north',
    x: 0.0,
    z: 5.0,
    width: 2.5,
    depth: 0.125,
    height: 2.15,
    kind: 'slats',
  },
  {
    id: 'slat-a02-west-accent',
    x: -3.75,
    z: -8.75,
    width: 0.125,
    depth: 1.5,
    height: 2.35,
    kind: 'slats',
  },
];

// ============================================================================
// DETERMINISTIC A02 WORKSPACE POD GENERATOR (5 PODS x 10 DESKS = 50 DESKS)
// ============================================================================

export const WORKSPACE_POD_SPEC = {
  deskWidth: 1.25, // 10 voxels
  deskDepth: 0.75, // 6 voxels
  dividerDepth: 0.125, // 1 voxel central pod divider
  desksPerRow: 5,
  podWidth: 6.25, // 5 * 1.25m
  podDepth: 1.625, // 0.75 + 0.125 + 0.75
  rowPitchZ: 5.0, // Center-to-center row pitch -> 3.375m desk-to-desk aisle, 2.25m chair-back-to-chair-back aisle
  colGapX: 3.0, // 3.0m central cross-aisle between Col 0 and Col 1
} as const;

interface PodAnchorSpec {
  id: string;
  podNumber: number;
  centerX: number;
  centerZ: number;
}

const WORKSPACE_PODS: readonly PodAnchorSpec[] = [
  { id: 'p1', podNumber: 1, centerX: 1.125, centerZ: -8.75 },
  { id: 'p2', podNumber: 2, centerX: 10.375, centerZ: -8.75 },
  { id: 'p3', podNumber: 3, centerX: 1.125, centerZ: -3.75 },
  { id: 'p4', podNumber: 4, centerX: 10.375, centerZ: -3.75 },
  { id: 'p5', podNumber: 5, centerX: 1.125, centerZ: 1.25 },
];

// Designated A02 desks with interactive pickupable laptops or open coffee/laptop snap-slots
const INTERACTIVE_LAPTOP_DESKS: Record<string, { slotId: string; initialItem: 'laptop' | null; labelVi: string }> = {
  'desk-p1-s-2': {
    slotId: 'slot-a02-p1-laptop',
    initialItem: 'laptop',
    labelVi: 'Bàn A02 Cụm 1 (Laptop)',
  },
  'desk-p2-s-2': {
    slotId: 'slot-a02-p2-laptop',
    initialItem: 'laptop',
    labelVi: 'Bàn A02 Cụm 2 (Laptop)',
  },
  'desk-p3-s-1': {
    slotId: 'slot-a02-p3-laptop',
    initialItem: 'laptop',
    labelVi: 'Bàn A02 Cụm 3 (Laptop)',
  },
  'desk-p5-s-2': {
    slotId: 'slot-a02-p5-laptop',
    initialItem: 'laptop',
    labelVi: 'Bàn A02 Cụm 5 (Laptop)',
  },
  'desk-p3-s-4': {
    slotId: 'slot-a02-p3-coffee',
    initialItem: null,
    labelVi: 'Bàn A02 Cụm 3 (Đặt ly / Laptop)',
  },
  'desk-p4-s-2': {
    slotId: 'slot-a02-p4-coffee',
    initialItem: null,
    labelVi: 'Bàn A02 Cụm 4 (Đặt ly / Laptop)',
  },
};

function generateWorkspacePods(): {
  desks: DeskUnit[];
  chairs: ChairData[];
  podDividerWalls: WallSegment[];
  snapSlots: SnapSlotData[];
  deskLamps: DeskLampData[];
  trashBins: PropItem[];
} {
  const desks: DeskUnit[] = [];
  const chairs: ChairData[] = [];
  const podDividerWalls: WallSegment[] = [];
  const snapSlots: SnapSlotData[] = [];
  const deskLamps: DeskLampData[] = [];
  const trashBins: PropItem[] = [];

  const { deskWidth, deskDepth, dividerDepth, desksPerRow, podWidth } = WORKSPACE_POD_SPEC;
  const rowOffsetZ = dividerDepth / 2 + deskDepth / 2; // 0.4375m
  const chairOffsetZ = rowOffsetZ + deskDepth / 2 + 0.375; // 1.1875m

  for (const pod of WORKSPACE_PODS) {
    // Low central acoustic pod divider (1 voxel thick = 0.125m, height 1.08m)
    podDividerWalls.push({
      id: `part-pod-divider-${pod.id}`,
      x: pod.centerX,
      z: pod.centerZ,
      width: podWidth,
      depth: dividerDepth,
      height: 1.08,
      kind: 'solid',
      color: '#cfd4dc',
    });

    for (const side of ['n', 's'] as const) {
      const isNorth = side === 'n';
      const deskZ = pod.centerZ + (isNorth ? -rowOffsetZ : rowOffsetZ);
      const chairZ = pod.centerZ + (isNorth ? -chairOffsetZ : chairOffsetZ);
      const deskRotY = isNorth ? Math.PI : 0;
      const chairFacingYaw = isNorth ? 0 : Math.PI;

      for (let col = 0; col < desksPerRow; col += 1) {
        const deskX = pod.centerX + (col - 2) * deskWidth;
        const deskId = `desk-${pod.id}-${side}-${col}`;
        const chairId = `chair-${pod.id}-${side}-${col}`;
        const slotSpec = INTERACTIVE_LAPTOP_DESKS[deskId];
        const isPickupLaptopDesk = slotSpec?.initialItem === 'laptop';

        desks.push({
          id: deskId,
          zoneId: 'A02',
          x: deskX,
          z: deskZ,
          width: deskWidth,
          depth: deskDepth,
          rotationY: deskRotY,
          hasLaptop: !isPickupLaptopDesk,
          hasMonitor: !isPickupLaptopDesk,
          interactiveLaptopSlotId: isPickupLaptopDesk ? slotSpec.slotId : undefined,
        });

        chairs.push({
          id: chairId,
          zoneId: 'A02',
          kind: 'office',
          x: deskX,
          z: chairZ,
          seatY: 0.46,
          facingYaw: chairFacingYaw,
          standOffset: -0.625,
          interactRadius: 1.35,
          color: BLACK_MESH_CHAIR,
          renderMesh: true,
          workstationDeskId: deskId,
          workstationSlotIndex: 0,
        });

        if (slotSpec) {
          snapSlots.push({
            slotId: slotSpec.slotId,
            zoneId: 'A02',
            labelVi: slotSpec.labelVi,
            position: {
              x: isPickupLaptopDesk ? deskX : deskX + 0.375,
              y: 0.76,
              z: deskZ + (isNorth ? -0.0625 : 0.0625),
            },
            rotationY: deskRotY,
            acceptedItems: ['laptop', 'coffee'],
            initialItem: slotSpec.initialItem,
            interactRadius: 1.75,
          });
        }

        // 2 interactive desk lamps per pod (10 total in A02)
        if ((isNorth && col === 0) || (!isNorth && col === 4)) {
          deskLamps.push({
            id: `lamp-${pod.id}-${side}`,
            deskId,
            zoneId: 'A02',
            x: deskX + (isNorth ? -0.4375 : 0.4375),
            y: 0.75,
            z: deskZ + (isNorth ? 0.1875 : -0.1875),
            interactRadius: 1.75,
          });
        }

        // 2 neat under-desk waste bins per pod (non-collidable)
        if ((isNorth && col === 1) || (!isNorth && col === 3)) {
          trashBins.push({
            id: `prop-bin-${pod.id}-${side}`,
            kind: 'trash-bin',
            x: deskX + 0.375,
            z: deskZ + (isNorth ? 0.125 : -0.125),
            width: 0.25,
            depth: 0.25,
            height: 0.34,
            collidable: false,
          });
        }
      }
    }
  }

  return { desks, chairs, podDividerWalls, snapSlots, deskLamps, trashBins };
}

const generatedPods = generateWorkspacePods();

// ============================================================================
// ALL DESKS (50 IN A02 + 1 EXECUTIVE DESK IN A05 = 51 DESKS TOTAL)
// ============================================================================

const DESKS: DeskUnit[] = [
  ...generatedPods.desks,
  // A05 Manager Executive Desk
  {
    id: 'desk-a05-exec',
    zoneId: 'A05',
    x: -11.25,
    z: -9.5,
    width: 2.0,
    depth: 1.0,
    rotationY: Math.PI,
    hasLaptop: true,
    hasMonitor: true,
    isExecutive: true,
    laptopOffsets: [{ x: 0, z: 0.125, facingYaw: Math.PI }],
  },
];

// ============================================================================
// ALL CHAIRS (50 A02 + 12 A03 + 8 A04 + 4 A05 + 4 A06 + 3 A01 = 81 SEATS)
// ============================================================================

const MEETING_NORTH_XS = [-13.0, -12.0, -11.0, -10.0, -9.0];

const CHAIRS: ChairData[] = [
  // --- A02: 50 Dedicated Workstation Chairs ---
  ...generatedPods.chairs,

  // --- A03: 12 Meeting Room Chairs around 5.5m x 1.5m Conference Table ---
  ...MEETING_NORTH_XS.map<ChairData>((cx, idx) => ({
    id: `chair-meeting-north-${idx + 1}`,
    zoneId: 'A03',
    kind: 'office',
    x: cx,
    z: 6.375,
    seatY: 0.46,
    facingYaw: 0,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: PALE_FRAME_CHAIR,
    renderMesh: true,
  })),
  ...MEETING_NORTH_XS.map<ChairData>((cx, idx) => ({
    id: `chair-meeting-south-${idx + 1}`,
    zoneId: 'A03',
    kind: 'office',
    x: cx,
    z: 8.625,
    seatY: 0.46,
    facingYaw: Math.PI,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: PALE_FRAME_CHAIR,
    renderMesh: true,
  })),
  {
    id: 'chair-meeting-west-1',
    zoneId: 'A03',
    kind: 'office',
    x: -14.25,
    z: 7.5,
    seatY: 0.46,
    facingYaw: Math.PI / 2,
    standOffset: -0.625,
    interactRadius: 1.5,
    color: PALE_FRAME_CHAIR,
    renderMesh: true,
  },
  {
    id: 'chair-meeting-east-1',
    zoneId: 'A03',
    kind: 'office',
    x: -7.75,
    z: 7.5,
    seatY: 0.46,
    facingYaw: -Math.PI / 2,
    standOffset: -0.625,
    interactRadius: 1.5,
    color: PALE_FRAME_CHAIR,
    renderMesh: true,
  },

  // --- A04: 8 Coffee Corner Café Chairs (4 around each of 2 café tables) ---
  {
    id: 'chair-cafe-1',
    zoneId: 'A04',
    kind: 'cafe',
    x: -13.0,
    z: -1.125,
    seatY: 0.45,
    facingYaw: 0,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: CAFE_CHAIR_COLOR,
    renderMesh: true,
  },
  {
    id: 'chair-cafe-2',
    zoneId: 'A04',
    kind: 'cafe',
    x: -13.0,
    z: 0.625,
    seatY: 0.45,
    facingYaw: Math.PI,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: CAFE_CHAIR_COLOR,
    renderMesh: true,
  },
  {
    id: 'chair-cafe-3',
    zoneId: 'A04',
    kind: 'cafe',
    x: -14.125,
    z: -0.25,
    seatY: 0.45,
    facingYaw: Math.PI / 2,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: CAFE_CHAIR_COLOR,
    renderMesh: true,
  },
  {
    id: 'chair-cafe-4',
    zoneId: 'A04',
    kind: 'cafe',
    x: -11.875,
    z: -0.25,
    seatY: 0.45,
    facingYaw: -Math.PI / 2,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: CAFE_CHAIR_COLOR,
    renderMesh: true,
  },
  {
    id: 'chair-cafe-5',
    zoneId: 'A04',
    kind: 'cafe',
    x: -8.75,
    z: -1.125,
    seatY: 0.45,
    facingYaw: 0,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: CAFE_CHAIR_COLOR,
    renderMesh: true,
  },
  {
    id: 'chair-cafe-6',
    zoneId: 'A04',
    kind: 'cafe',
    x: -8.75,
    z: 0.625,
    seatY: 0.45,
    facingYaw: Math.PI,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: CAFE_CHAIR_COLOR,
    renderMesh: true,
  },
  {
    id: 'chair-cafe-7',
    zoneId: 'A04',
    kind: 'cafe',
    x: -9.875,
    z: -0.25,
    seatY: 0.45,
    facingYaw: Math.PI / 2,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: CAFE_CHAIR_COLOR,
    renderMesh: true,
  },
  {
    id: 'chair-cafe-8',
    zoneId: 'A04',
    kind: 'cafe',
    x: -7.625,
    z: -0.25,
    seatY: 0.45,
    facingYaw: -Math.PI / 2,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: CAFE_CHAIR_COLOR,
    renderMesh: true,
  },

  // --- A05: 4 Manager Office Seats (1 Executive + 2 Sofa + 1 Armchair) ---
  {
    id: 'chair-manager-exec',
    zoneId: 'A05',
    kind: 'executive',
    x: -11.25,
    z: -10.5,
    seatY: 0.48,
    facingYaw: 0,
    standOffset: -0.625,
    interactRadius: 1.55,
    color: PALE_FRAME_CHAIR,
    renderMesh: true,
    workstationDeskId: 'desk-a05-exec',
    workstationSlotIndex: 0,
  },
  {
    id: 'chair-a05-sofa-1',
    zoneId: 'A05',
    kind: 'sofa',
    x: -11.75,
    z: -5.875,
    seatY: 0.42,
    facingYaw: Math.PI,
    standOffset: 0.875,
    interactRadius: 1.65,
    color: LOUNGE_SOFA_COLOR,
    renderMesh: false,
  },
  {
    id: 'chair-a05-sofa-2',
    zoneId: 'A05',
    kind: 'sofa',
    x: -10.75,
    z: -5.875,
    seatY: 0.42,
    facingYaw: Math.PI,
    standOffset: 0.875,
    interactRadius: 1.65,
    color: LOUNGE_SOFA_COLOR,
    renderMesh: false,
  },
  {
    id: 'chair-a05-armchair',
    zoneId: 'A05',
    kind: 'armchair',
    x: -8.5,
    z: -6.5,
    seatY: 0.42,
    facingYaw: -Math.PI * 0.7,
    standOffset: 0.75,
    interactRadius: 1.55,
    color: PALE_FRAME_CHAIR,
    renderMesh: true,
  },

  // --- A06: 4 Social Zone Seats (2 Gomoku Game Chairs + 2 Lounge Sofa Seats) ---
  {
    id: 'chair-gomoku-west',
    zoneId: 'A06',
    kind: 'cafe',
    x: -2.0,
    z: 8.5,
    seatY: 0.45,
    facingYaw: Math.PI / 2,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: '#3b6ea5',
    renderMesh: true,
  },
  {
    id: 'chair-gomoku-east',
    zoneId: 'A06',
    kind: 'cafe',
    x: 0.0,
    z: 8.5,
    seatY: 0.45,
    facingYaw: -Math.PI / 2,
    standOffset: -0.625,
    interactRadius: 1.45,
    color: '#3b6ea5',
    renderMesh: true,
  },
  {
    id: 'chair-lounge-sofa-1',
    zoneId: 'A06',
    kind: 'sofa',
    x: 2.75,
    z: 10.625,
    seatY: 0.42,
    facingYaw: Math.PI,
    standOffset: 0.875,
    interactRadius: 1.65,
    color: LOUNGE_SOFA_COLOR,
    renderMesh: false,
  },
  {
    id: 'chair-lounge-sofa-2',
    zoneId: 'A06',
    kind: 'sofa',
    x: 3.75,
    z: 10.625,
    seatY: 0.42,
    facingYaw: Math.PI,
    standOffset: 0.875,
    interactRadius: 1.65,
    color: LOUNGE_SOFA_COLOR,
    renderMesh: false,
  },

  // --- A01: 3 Reception Seats (1 Counter Chair + 2 Waiting Lounge Seats) ---
  {
    id: 'chair-reception-1',
    zoneId: 'A01',
    kind: 'office',
    x: 10.5,
    z: 6.25,
    seatY: 0.46,
    facingYaw: 0,
    standOffset: -0.5,
    interactRadius: 1.45,
    color: BLACK_MESH_CHAIR,
    renderMesh: true,
  },
  {
    id: 'chair-reception-wait-1',
    zoneId: 'A01',
    kind: 'sofa',
    x: 7.0,
    z: 10.625,
    seatY: 0.42,
    facingYaw: Math.PI,
    standOffset: 0.875,
    interactRadius: 1.65,
    color: LOUNGE_SOFA_COLOR,
    renderMesh: false,
  },
  {
    id: 'chair-reception-wait-2',
    zoneId: 'A01',
    kind: 'sofa',
    x: 8.0,
    z: 10.625,
    seatY: 0.42,
    facingYaw: Math.PI,
    standOffset: 0.875,
    interactRadius: 1.65,
    color: LOUNGE_SOFA_COLOR,
    renderMesh: false,
  },
];

// ============================================================================
// RICH VOXEL OFFICE PROPS (ALL SNAPPED TO 0.125m, ZERO CORRIDOR BLOCKING)
// ============================================================================

export const A01_ANNOUNCEMENT_BOARD = {
  id: 'prop-announcement-board',
  kind: 'announcement-board',
  x: 15.5,
  y: 1.62,
  z: 8.0,
  width: 0.125,
  depth: 2.0,
  height: 1.25,
  rotationY: -Math.PI / 2,
  collidable: false,
} satisfies PropItem;

export const A03_MEETING_PROJECTOR = {
  id: 'prop-a03-projector',
  kind: 'meeting-projector',
  x: -11.0,
  y: 1.52,
  z: 3.25,
  width: 2.75,
  depth: 0.125,
  height: 1.3,
  rotationY: 0,
  collidable: false,
} satisfies PropItem;

const PROPS: PropItem[] = [
  // --- A01 Reception ---
  {
    id: 'prop-reception-counter',
    kind: 'reception-counter',
    x: 10.5,
    z: 7.25,
    width: 3.25,
    depth: 0.75,
    height: 1.05,
    collidable: true,
  },
  {
    id: 'prop-reception-sofa',
    kind: 'sofa-3seat',
    x: 7.5,
    z: 10.625,
    width: 2.25,
    depth: 0.875,
    height: 0.82,
    collidable: true,
  },
  A01_ANNOUNCEMENT_BOARD,
  {
    id: 'prop-welcome-mat',
    kind: 'welcome-mat',
    x: 12.0,
    z: 11.125,
    width: 1.75,
    depth: 0.875,
    height: 0.025,
    collidable: false,
  },
  {
    id: 'prop-plant-a01-se',
    kind: 'plant-tall',
    x: 15.125,
    z: 11.0,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },
  {
    id: 'prop-plant-a01-ne',
    kind: 'plant-tall',
    x: 15.125,
    z: 5.75,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },

  // --- A02 Shared Utility & Collab Hub (6th Grid Slot: Col 1, Row 2) ---
  {
    id: 'prop-rug-a02-hub',
    kind: 'rug',
    x: 10.5,
    z: 1.5,
    width: 5.75,
    depth: 3.5,
    color: '#d9dde3',
    collidable: false,
  },
  {
    id: 'prop-printer-a02',
    kind: 'printer',
    x: 8.25,
    z: 1.25,
    width: 0.875,
    depth: 0.75,
    height: 0.96,
    collidable: true,
  },
  {
    id: 'prop-kanban-a02',
    kind: 'kanban-board',
    x: 10.75,
    z: 0.25,
    width: 2.5,
    depth: 0.375,
    height: 1.85,
    rotationY: 0,
    collidable: true,
  },
  {
    id: 'prop-bookshelf-a02',
    kind: 'bookshelf',
    x: 13.125,
    z: 1.25,
    width: 0.625,
    depth: 2.25,
    height: 1.85,
    rotationY: -Math.PI / 2,
    collidable: true,
  },
  {
    id: 'prop-plant-a02-hub',
    kind: 'plant-small',
    x: 8.25,
    z: 2.75,
    width: 0.5,
    depth: 0.5,
    height: 0.9,
    collidable: true,
  },
  // A02 perimeter plants, wall fans & voxel paintings
  {
    id: 'prop-plant-a02-nw',
    kind: 'plant-tall',
    x: -3.25,
    z: -11.125,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },
  {
    id: 'prop-plant-a02-ne',
    kind: 'plant-tall',
    x: 15.125,
    z: -11.125,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },
  {
    id: 'prop-plant-a02-se',
    kind: 'plant-tall',
    x: 15.125,
    z: 4.125,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },
  {
    id: 'prop-fan-a02-1',
    kind: 'wall-fan',
    x: 1.125,
    y: 2.38,
    z: -11.625,
    width: 0.5,
    depth: 0.25,
    height: 2.38,
    collidable: false,
  },
  {
    id: 'prop-fan-a02-2',
    kind: 'wall-fan',
    x: 10.375,
    y: 2.38,
    z: -11.625,
    width: 0.5,
    depth: 0.25,
    height: 2.38,
    collidable: false,
  },
  {
    id: 'prop-painting-a02-east',
    kind: 'wall-painting',
    x: 15.625,
    z: -6.25,
    width: 0.125,
    depth: 1.75,
    height: 0.9,
    rotationY: -Math.PI / 2,
    variant: 'sunset-hills',
    collidable: false,
  },
  ...generatedPods.trashBins,

  // --- A03 Meeting Room ---
  {
    id: 'prop-meeting-table',
    kind: 'conference-table',
    x: -11.0,
    z: 7.5,
    width: 5.5,
    depth: 1.5,
    height: 0.76,
    collidable: true,
  },
  A03_MEETING_PROJECTOR,
  {
    id: 'prop-a03-kanban',
    kind: 'kanban-board',
    x: -14.125,
    z: 3.375,
    width: 1.75,
    depth: 0.375,
    height: 1.85,
    rotationY: 0,
    collidable: true,
  },
  {
    id: 'prop-plant-a03-sw',
    kind: 'plant-tall',
    x: -15.0,
    z: 11.0,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },

  // --- A04 Coffee Corner / Pantry ---
  {
    id: 'prop-pantry-counter',
    kind: 'pantry-counter',
    x: -11.5,
    z: -4.375,
    width: 5.5,
    depth: 0.75,
    height: 0.9,
    collidable: true,
  },
  {
    id: 'prop-a04-fridge',
    kind: 'fridge',
    x: -15.0,
    z: -4.25,
    width: 0.875,
    depth: 0.875,
    height: 1.95,
    collidable: true,
  },
  {
    id: 'prop-water-dispenser',
    kind: 'water-dispenser',
    x: -7.875,
    z: -4.375,
    width: 0.625,
    depth: 0.625,
    height: 1.25,
    collidable: true,
  },
  {
    id: 'prop-cafe-table-1',
    kind: 'cafe-table',
    x: -13.0,
    z: -0.25,
    width: 1.5,
    depth: 1.0,
    height: 0.76,
    collidable: true,
  },
  {
    id: 'prop-cafe-table-2',
    kind: 'cafe-table',
    x: -8.75,
    z: -0.25,
    width: 1.5,
    depth: 1.0,
    height: 0.76,
    collidable: true,
  },
  {
    id: 'prop-plant-a04-sw',
    kind: 'plant-tall',
    x: -15.0,
    z: 2.125,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },

  // --- A05 Manager Office ---
  {
    id: 'prop-rug-a05',
    kind: 'rug',
    x: -11.0,
    z: -8.25,
    width: 6.5,
    depth: 4.5,
    color: '#d4dce4',
    collidable: false,
  },
  {
    id: 'prop-a05-sofa',
    kind: 'sofa-3seat',
    x: -11.25,
    z: -5.875,
    width: 2.25,
    depth: 0.875,
    height: 0.82,
    collidable: true,
  },
  {
    id: 'prop-a05-coffee-table',
    kind: 'coffee-table',
    x: -11.25,
    z: -7.625,
    width: 1.375,
    depth: 0.75,
    height: 0.46,
    collidable: true,
  },
  {
    id: 'prop-a05-bookshelf',
    kind: 'bookshelf',
    x: -15.25,
    z: -8.5,
    width: 0.5,
    depth: 2.25,
    height: 2.0,
    rotationY: Math.PI / 2,
    collidable: true,
  },
  {
    id: 'prop-a05-painting',
    kind: 'wall-painting',
    x: -13.5,
    z: -5.25,
    width: 1.5,
    depth: 0.125,
    height: 0.9,
    rotationY: Math.PI,
    variant: 'geometric-blue',
    collidable: false,
  },
  {
    id: 'prop-plant-a05-nw',
    kind: 'plant-tall',
    x: -15.0,
    z: -11.0,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },

  // --- A06 Social Zone ---
  {
    id: 'prop-rug-a06',
    kind: 'rug',
    x: 1.0,
    z: 8.75,
    width: 8.0,
    depth: 5.0,
    color: '#dde5dc',
    collidable: false,
  },
  {
    id: 'prop-gomoku-table',
    kind: 'gomoku-table',
    x: -1.0,
    z: 8.5,
    width: 1.25,
    depth: 1.25,
    height: 0.74,
    collidable: true,
  },
  {
    id: 'prop-a06-sofa',
    kind: 'sofa-3seat',
    x: 3.25,
    z: 10.625,
    width: 2.25,
    depth: 0.875,
    height: 0.82,
    collidable: true,
  },
  {
    id: 'prop-a06-coffee-table',
    kind: 'coffee-table',
    x: 3.25,
    z: 8.75,
    width: 1.375,
    depth: 0.75,
    height: 0.46,
    collidable: true,
  },
  {
    id: 'prop-a06-bookshelf',
    kind: 'bookshelf',
    x: 5.375,
    z: 8.5,
    width: 0.5,
    depth: 2.25,
    height: 1.85,
    rotationY: -Math.PI / 2,
    collidable: true,
  },
  {
    id: 'prop-plant-a06-sw',
    kind: 'plant-tall',
    x: -3.25,
    z: 11.0,
    width: 0.5,
    depth: 0.5,
    height: 1.35,
    collidable: true,
  },
  {
    id: 'prop-plant-a06-ne',
    kind: 'plant-small',
    x: 5.125,
    z: 6.25,
    width: 0.5,
    depth: 0.5,
    height: 0.9,
    collidable: true,
  },
];

// ============================================================================
// GENERIC SNAP-TO-SLOT SYSTEM (A02 DESKS, A03 MEETING, A04 CAFE, A05/A06 LOUNGE)
// ============================================================================

const SNAP_SLOTS: SnapSlotData[] = [
  ...generatedPods.snapSlots,
  {
    slotId: 'slot-a03-meeting-laptop',
    zoneId: 'A03',
    labelVi: 'Bàn họp A03 (Laptop / Cà phê)',
    position: { x: -10.0, y: 0.76, z: 7.25 },
    rotationY: 0,
    acceptedItems: ['laptop', 'coffee'],
    initialItem: null,
    interactRadius: 1.85,
  },
  {
    slotId: 'slot-a03-meeting-coffee',
    zoneId: 'A03',
    labelVi: 'Bàn họp A03 (Đặt ly cà phê)',
    position: { x: -12.0, y: 0.76, z: 7.75 },
    rotationY: Math.PI,
    acceptedItems: ['coffee'],
    initialItem: null,
    interactRadius: 1.85,
  },
  {
    slotId: 'slot-a04-cafe-1',
    zoneId: 'A04',
    labelVi: 'Bàn cà phê A04 (1)',
    position: { x: -13.0, y: 0.76, z: -0.25 },
    rotationY: 0,
    acceptedItems: ['laptop', 'coffee'],
    initialItem: null,
    interactRadius: 1.85,
  },
  {
    slotId: 'slot-a04-cafe-2',
    zoneId: 'A04',
    labelVi: 'Bàn cà phê A04 (2)',
    position: { x: -8.75, y: 0.76, z: -0.25 },
    rotationY: 0,
    acceptedItems: ['coffee', 'laptop'],
    initialItem: null,
    interactRadius: 1.85,
  },
  {
    slotId: 'slot-a05-coffee',
    zoneId: 'A05',
    labelVi: 'Bàn khách A05 (Cà phê / Laptop)',
    position: { x: -11.25, y: 0.47, z: -7.625 },
    rotationY: 0,
    acceptedItems: ['coffee', 'laptop'],
    initialItem: null,
    interactRadius: 1.8,
  },
  {
    slotId: 'slot-a06-lounge-coffee',
    zoneId: 'A06',
    labelVi: 'Bàn giao lưu A06 (Cà phê / Laptop)',
    position: { x: 3.25, y: 0.47, z: 8.75 },
    rotationY: 0,
    acceptedItems: ['coffee', 'laptop'],
    initialItem: null,
    interactRadius: 1.8,
  },
];

// ============================================================================
// INTERACTIVE DESK LAMPS (10 IN A02 + 1 IN A05 = 11 TOGGLEABLE LAMPS)
// ============================================================================

const DESK_LAMPS: DeskLampData[] = [
  ...generatedPods.deskLamps,
  {
    id: 'lamp-a05-exec',
    deskId: 'desk-a05-exec',
    zoneId: 'A05',
    x: -10.5,
    y: 0.76,
    z: -9.625,
    interactRadius: 1.85,
  },
];

// ============================================================================
// FUNCTIONAL WORLD INTERACTABLE ANCHORS
// ============================================================================

const INTERACTABLES: WorldInteractableAnchor[] = [
  {
    id: 'inter-a01-announcement',
    kind: 'announcement-board',
    zoneId: 'A01',
    x: 15.125,
    y: 1.4,
    z: 8.0,
    interactRadius: 2.2,
    labelVi: 'Bảng thông báo công ty (A01)',
  },
  {
    id: 'inter-a03-projector',
    kind: 'meeting-projector',
    zoneId: 'A03',
    x: -11.0,
    y: 1.5,
    z: 3.5,
    interactRadius: 2.4,
    labelVi: 'Máy chiếu ghi chú phòng họp (A03)',
  },
  {
    id: 'inter-a04-coffee-machine',
    kind: 'coffee-machine',
    zoneId: 'A04',
    x: -9.5,
    y: 1.0,
    z: -4.25,
    interactRadius: 2.1,
    labelVi: 'Máy pha cà phê (A04)',
  },
  {
    id: 'inter-a06-gomoku',
    kind: 'gomoku-table',
    zoneId: 'A06',
    x: -1.0,
    y: 0.74,
    z: 8.5,
    interactRadius: 2.0,
    labelVi: 'Bàn chơi Cờ Caro 9x9 (A06)',
  },
];

// ============================================================================
// SAFE COLLISION-FREE ZONE TELEPORT ANCHORS (A01–A06)
// ============================================================================

const ZONE_ANCHORS: ZoneNavAnchor[] = [
  { zoneId: 'A01', x: 12.0, z: 9.5, rotationY: Math.PI },
  { zoneId: 'A02', x: 5.75, z: -1.25, rotationY: 0 },
  { zoneId: 'A03', x: -7.0, z: 6.5, rotationY: -Math.PI / 2 },
  { zoneId: 'A04', x: -9.5, z: -2.75, rotationY: Math.PI },
  { zoneId: 'A05', x: -7.5, z: -7.5, rotationY: -Math.PI / 2 },
  { zoneId: 'A06', x: -1.0, z: 6.875, rotationY: 0 },
];

// ============================================================================
// DERIVED SOLID COLLIDERS (WALLS, POD DIVIDERS, DESKS, COLLIDABLE PROPS)
// ============================================================================

const ALL_WALLS: WallSegment[] = [...WALLS, ...generatedPods.podDividerWalls];

function buildColliders(): AABB[] {
  const list: AABB[] = [];

  for (const wall of ALL_WALLS) {
    list.push({
      id: `col-${wall.id}`,
      minX: wall.x - wall.width / 2,
      maxX: wall.x + wall.width / 2,
      minZ: wall.z - wall.depth / 2,
      maxZ: wall.z + wall.depth / 2,
      label: wall.id,
    });
  }

  for (const desk of DESKS) {
    list.push({
      id: `col-${desk.id}`,
      minX: desk.x - desk.width / 2,
      maxX: desk.x + desk.width / 2,
      minZ: desk.z - desk.depth / 2,
      maxZ: desk.z + desk.depth / 2,
      label: desk.id,
    });
  }

  for (const prop of PROPS) {
    if (!prop.collidable) continue;
    const w = prop.width ?? 0.6;
    const d = prop.depth ?? 0.6;
    list.push({
      id: `col-${prop.id}`,
      minX: prop.x - w / 2,
      maxX: prop.x + w / 2,
      minZ: prop.z - d / 2,
      maxZ: prop.z + d / 2,
      label: prop.id,
    });
  }

  return list;
}

export const OFFICE_MAP_DATA: OfficeMapData = {
  width: WORLD_WIDTH,
  depth: WORLD_DEPTH,
  halfWidth: HALF_WORLD_WIDTH,
  halfDepth: HALF_WORLD_DEPTH,
  voxelSize: VOXEL_SIZE,
  detailVoxelSize: DETAIL_VOXEL_SIZE,
  spawnPoint: { x: 12.0, z: 9.5, rotationY: Math.PI },
  zones: ZONES,
  zoneAnchors: ZONE_ANCHORS,
  walls: ALL_WALLS,
  desks: DESKS,
  chairs: CHAIRS,
  props: PROPS,
  snapSlots: SNAP_SLOTS,
  deskLamps: DESK_LAMPS,
  interactables: INTERACTABLES,
  colliders: buildColliders(),
};

export const OFFICE_CAPACITY_SUMMARY = {
  worldWidth: WORLD_WIDTH,
  worldDepth: WORLD_DEPTH,
  totalAreaSqM: WORLD_WIDTH * WORLD_DEPTH,
  a02DeskCount: DESKS.filter((d) => d.zoneId === 'A02').length,
  a02ChairCount: CHAIRS.filter((c) => c.zoneId === 'A02').length,
  totalDeskCount: DESKS.length,
  totalSeatCount: CHAIRS.length,
  seatsByZone: (['A01', 'A02', 'A03', 'A04', 'A05', 'A06'] as ZoneId[]).reduce(
    (acc, zId) => {
      acc[zId] = CHAIRS.filter((c) => c.zoneId === zId).length;
      return acc;
    },
    {} as Record<ZoneId, number>,
  ),
} as const;

export const OFFICE_MEETING_DOOR = {
  id: 'door-a03-east',
  x: -6,
  y: 1.1,
  z: 6.5,
  rotationY: 0,
  width: 0.12,
  height: 2.2,
  depth: 2,
};
