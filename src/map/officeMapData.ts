import type {
  AABB,
  ChairData,
  DeskUnit,
  OfficeMapData,
  PropItem,
  WallSegment,
  ZoneData,
} from '../types/game';

/**
 * Provisional 24m x 18m single-floor office layout.
 * World coordinates: X in [-12, 12], Z in [-9, 9].
 * Voxel grid: Standard = 0.125m, Detail = 0.0625m, World unit = 1m.
 *
 * Completely decoupled from rendering so a real company floorplan
 * can replace this data module without changing the 3D engine.
 */

export const VOXEL_UNIT = 0.125;
export const DETAIL_VOXEL_UNIT = 0.0625;

const WORLD_WIDTH = 24;
const WORLD_DEPTH = 18;
const HALF_W = WORLD_WIDTH / 2; // 12
const HALF_D = WORLD_DEPTH / 2; // 9

const ZONES: ZoneData[] = [
  {
    id: 'A01',
    code: 'A01',
    nameVi: 'Lễ tân',
    minX: -12,
    maxX: -4.2,
    minZ: 3.2,
    maxZ: 9,
    accentColor: '#d97706',
  },
  {
    id: 'A02',
    code: 'A02',
    nameVi: 'Không gian làm việc mở',
    minX: -2.4,
    maxX: 12,
    minZ: -9,
    maxZ: 2.4,
    accentColor: '#2563eb',
  },
  {
    id: 'A03',
    code: 'A03',
    nameVi: 'Phòng họp',
    minX: -12,
    maxX: -4.5,
    minZ: -9,
    maxZ: -2.0,
    accentColor: '#0284c7',
  },
  {
    id: 'A04',
    code: 'A04',
    nameVi: 'Góc Cà phê',
    minX: -12,
    maxX: -4.5,
    minZ: -2.0,
    maxZ: 3.2,
    accentColor: '#b45309',
  },
  {
    id: 'A05',
    code: 'A05',
    nameVi: 'Phòng Quản lý',
    minX: 4.5,
    maxX: 12,
    minZ: 3.2,
    maxZ: 9,
    accentColor: '#475569',
  },
  {
    id: 'A06',
    code: 'A06',
    nameVi: 'Khu vực Giao lưu',
    minX: -4.2,
    maxX: 4.5,
    minZ: 3.2,
    maxZ: 9,
    accentColor: '#0d9488',
  },
];

const WALLS: WallSegment[] = [
  // === OUTER PERIMETER WALLS ===
  // North full-height wall with panoramic windows (matching reference image)
  {
    id: 'wall-north-west',
    x: -11.5,
    z: -8.875,
    width: 1.0,
    depth: 0.25,
    height: 2.875,
    kind: 'solid',
  },
  {
    id: 'wall-north-window-meeting',
    x: -8.0,
    z: -8.875,
    width: 6.0,
    depth: 0.25,
    height: 2.875,
    kind: 'solid',
    hasWindow: true,
  },
  {
    id: 'wall-north-pillar',
    x: -4.625,
    z: -8.875,
    width: 0.75,
    depth: 0.25,
    height: 2.875,
    kind: 'solid',
  },
  {
    id: 'wall-north-window-open',
    x: 3.375,
    z: -8.875,
    width: 15.25,
    depth: 0.25,
    height: 2.875,
    kind: 'solid',
    hasWindow: true,
  },
  {
    id: 'wall-north-east',
    x: 11.5,
    z: -8.875,
    width: 1.0,
    depth: 0.25,
    height: 2.875,
    kind: 'solid',
  },

  // West full-height back wall
  {
    id: 'wall-west',
    x: -11.875,
    z: 0,
    width: 0.25,
    depth: 18,
    height: 2.875,
    kind: 'solid',
  },

  // South cutaway front wall (low architectural cutaway so isometric camera never clips)
  {
    id: 'wall-south-left',
    x: -10.25,
    z: 8.875,
    width: 3.5,
    depth: 0.25,
    height: 0.75,
    kind: 'cutaway',
  },
  // Entrance opening at x in [-8.5, -6.25] (2.25m wide main entrance)
  {
    id: 'wall-south-right',
    x: 2.875,
    z: 8.875,
    width: 18.25,
    depth: 0.25,
    height: 0.75,
    kind: 'cutaway',
  },

  // East cutaway front wall
  {
    id: 'wall-east',
    x: 11.875,
    z: 0,
    width: 0.25,
    depth: 18,
    height: 0.75,
    kind: 'cutaway',
  },

  // === INTERIOR PARTITIONS ===
  // A03 Meeting Room: South wall separating from A04 Coffee Corner
  {
    id: 'part-meeting-south',
    x: -8.25,
    z: -2.0,
    width: 7.25,
    depth: 0.25,
    height: 2.625,
    kind: 'solid',
  },
  // A03 Meeting Room: East glass partition (with 1.8m open doorway at z in [-5.1, -3.3])
  {
    id: 'part-meeting-east-top',
    x: -4.625,
    z: -6.95,
    width: 0.125,
    depth: 3.7,
    height: 2.5,
    kind: 'glass',
  },
  {
    id: 'part-meeting-east-bottom',
    x: -4.625,
    z: -2.65,
    width: 0.125,
    depth: 1.3,
    height: 2.5,
    kind: 'glass',
  },

  // Warm oak wood slat divider between central corridor & A04/A02 (signature feature from reference)
  {
    id: 'slat-coffee-accent',
    x: -4.625,
    z: -1.125,
    width: 0.1875,
    depth: 1.5,
    height: 2.25,
    kind: 'slats',
  },
  {
    id: 'slat-workspace-accent',
    x: -2.125,
    z: -6.5,
    width: 0.1875,
    depth: 2.5,
    height: 2.25,
    kind: 'slats',
  },

  // A05 Manager Office: West glass partition & North glass partition (with 2.2m doorway at x in [5.4, 7.6])
  {
    id: 'part-manager-west',
    x: 4.625,
    z: 6.1875,
    width: 0.125,
    depth: 5.125,
    height: 1.75,
    kind: 'glass',
  },
  {
    id: 'part-manager-north-left',
    x: 5.0,
    z: 3.625,
    width: 0.75,
    depth: 0.125,
    height: 1.75,
    kind: 'glass',
  },
  {
    id: 'part-manager-north-right',
    x: 9.6875,
    z: 3.625,
    width: 4.125,
    depth: 0.125,
    height: 1.75,
    kind: 'glass',
  },
];

// Build 3 crisp rows of 4 open workspace desks (12 workstations total, matching reference photo)
const WORKSPACE_ROW_Z = [-6.5, -3.5, -0.5];
const WORKSPACE_COL_X = [1.0, 3.25, 5.5, 7.75];

const workspaceDesks: DeskUnit[] = [];
const workspaceChairs: ChairData[] = [];

WORKSPACE_ROW_Z.forEach((rowZ, rIdx) => {
  WORKSPACE_COL_X.forEach((colX, cIdx) => {
    const idSuffix = `r${rIdx + 1}-c${cIdx + 1}`;
    workspaceDesks.push({
      id: `desk-ws-${idSuffix}`,
      zoneId: 'A02',
      x: colX,
      z: rowZ,
      width: 2.0,
      depth: 0.875,
      rotationY: 0,
      hasLaptop: true,
      hasEndCap: cIdx === 0,
    });

    workspaceChairs.push({
      id: `chair-ws-${idSuffix}`,
      zoneId: 'A02',
      kind: 'office',
      x: colX,
      z: rowZ + 0.875,
      seatY: 0.46,
      facingYaw: Math.PI, // Facing North (-Z) toward laptop
      standOffset: -0.78, // Step back into aisle (+Z) when standing up
      interactRadius: 1.35,
      color: '#2c313a',
      renderMesh: true,
    });
  });
});

const DESKS: DeskUnit[] = [
  ...workspaceDesks,
  // A01 Reception Desk
  {
    id: 'desk-reception',
    zoneId: 'A01',
    x: -9.875,
    z: 5.5,
    width: 0.875,
    depth: 2.75,
    rotationY: 0,
    hasLaptop: true,
    isReception: true,
  },
  // A05 Manager Executive Desk
  {
    id: 'desk-manager',
    zoneId: 'A05',
    x: 8.25,
    z: 6.5,
    width: 2.25,
    depth: 1.0,
    rotationY: 0,
    hasLaptop: true,
    hasMonitor: true,
    hasLamp: true,
  },
];

const CHAIRS: ChairData[] = [
  ...workspaceChairs,

  // A01 Reception chairs
  {
    id: 'chair-reception-staff',
    zoneId: 'A01',
    kind: 'office',
    x: -10.75,
    z: 5.5,
    seatY: 0.46,
    facingYaw: Math.PI / 2, // Facing East (+X)
    standOffset: 0.72,
    interactRadius: 1.45,
    color: '#2c313a',
    renderMesh: true,
  },
  {
    id: 'chair-reception-guest-1',
    zoneId: 'A01',
    kind: 'armchair',
    x: -5.3,
    z: 7.7,
    seatY: 0.44,
    facingYaw: Math.PI, // Facing North
    standOffset: 0.85,
    interactRadius: 1.55,
    color: '#6b8cae',
    renderMesh: true,
  },

  // A03 Meeting Room (6 chairs around conference table centered at x=-8.2, z=-5.5)
  ...[0, 1, 2].map(
    (idx): ChairData => ({
      id: `chair-meeting-north-${idx + 1}`,
      zoneId: 'A03',
      kind: 'office',
      x: -9.2 + idx * 1.0,
      z: -6.75,
      seatY: 0.46,
      facingYaw: 0, // Facing South (+Z) toward table
      standOffset: -0.78, // Step North
      interactRadius: 1.35,
      color: '#2b303a',
      renderMesh: true,
    }),
  ),
  ...[0, 1, 2].map(
    (idx): ChairData => ({
      id: `chair-meeting-south-${idx + 1}`,
      zoneId: 'A03',
      kind: 'office',
      x: -9.2 + idx * 1.0,
      z: -4.25,
      seatY: 0.46,
      facingYaw: Math.PI, // Facing North (-Z) toward table
      standOffset: -0.78, // Step South
      interactRadius: 1.35,
      color: '#2b303a',
      renderMesh: true,
    }),
  ),

  // A04 Coffee Corner (3 cafe chairs around round oak table at x=-8.5, z=1.15)
  {
    id: 'chair-cafe-1',
    zoneId: 'A04',
    kind: 'cafe',
    x: -9.45,
    z: 1.15,
    seatY: 0.45,
    facingYaw: Math.PI / 2,
    standOffset: -0.75,
    interactRadius: 1.35,
    color: '#737982',
    renderMesh: true,
  },
  {
    id: 'chair-cafe-2',
    zoneId: 'A04',
    kind: 'cafe',
    x: -7.55,
    z: 1.15,
    seatY: 0.45,
    facingYaw: -Math.PI / 2,
    standOffset: -0.75,
    interactRadius: 1.35,
    color: '#737982',
    renderMesh: true,
  },
  {
    id: 'chair-cafe-3',
    zoneId: 'A04',
    kind: 'cafe',
    x: -8.5,
    z: 2.1,
    seatY: 0.45,
    facingYaw: Math.PI,
    standOffset: -0.75,
    interactRadius: 1.35,
    color: '#737982',
    renderMesh: true,
  },

  // A05 Manager Office (1 executive chair + 2 guest chairs)
  {
    id: 'chair-manager-exec',
    zoneId: 'A05',
    kind: 'executive',
    x: 8.25,
    z: 7.45,
    seatY: 0.48,
    facingYaw: Math.PI,
    standOffset: -0.78,
    interactRadius: 1.4,
    color: '#232830',
    renderMesh: true,
  },
  {
    id: 'chair-manager-guest-1',
    zoneId: 'A05',
    kind: 'cafe',
    x: 7.65,
    z: 5.45,
    seatY: 0.45,
    facingYaw: 0,
    standOffset: -0.75,
    interactRadius: 1.35,
    color: '#5b6675',
    renderMesh: true,
  },
  {
    id: 'chair-manager-guest-2',
    zoneId: 'A05',
    kind: 'cafe',
    x: 8.85,
    z: 5.45,
    seatY: 0.45,
    facingYaw: 0,
    standOffset: -0.75,
    interactRadius: 1.35,
    color: '#5b6675',
    renderMesh: true,
  },

  // A06 Social Zone (2 sofa seat slots + 2 armchairs)
  {
    id: 'chair-social-sofa-1',
    zoneId: 'A06',
    kind: 'sofa',
    x: -0.45,
    z: 7.6,
    seatY: 0.42,
    facingYaw: Math.PI, // Facing North toward coffee table
    standOffset: 0.85,
    interactRadius: 1.5,
    color: '#5b82a6',
    renderMesh: false,
  },
  {
    id: 'chair-social-sofa-2',
    zoneId: 'A06',
    kind: 'sofa',
    x: 0.75,
    z: 7.6,
    seatY: 0.42,
    facingYaw: Math.PI,
    standOffset: 0.85,
    interactRadius: 1.5,
    color: '#5b82a6',
    renderMesh: false,
  },
  {
    id: 'chair-social-arm-west',
    zoneId: 'A06',
    kind: 'armchair',
    x: -1.85,
    z: 6.0,
    seatY: 0.44,
    facingYaw: Math.PI / 2,
    standOffset: 0.8,
    interactRadius: 1.4,
    color: '#c9a67d',
    renderMesh: true,
  },
  {
    id: 'chair-social-arm-east',
    zoneId: 'A06',
    kind: 'armchair',
    x: 2.15,
    z: 6.0,
    seatY: 0.44,
    facingYaw: -Math.PI / 2,
    standOffset: 0.8,
    interactRadius: 1.4,
    color: '#c9a67d',
    renderMesh: true,
  },
];

const PROPS: PropItem[] = [
  // A03 Conference table & whiteboard
  {
    id: 'prop-conference-table',
    kind: 'conference-table',
    x: -8.2,
    z: -5.5,
    width: 3.125,
    depth: 1.5,
    collidable: true,
  },
  {
    id: 'prop-meeting-whiteboard',
    kind: 'whiteboard',
    x: -11.65,
    y: 1.55,
    z: -5.5,
    width: 0.125,
    depth: 2.75,
    height: 1.25,
    collidable: false,
  },

  // A04 Coffee Corner pantry, fridge, cafe table
  {
    id: 'prop-pantry-counter',
    kind: 'pantry-counter',
    x: -9.125,
    z: -1.45,
    width: 3.25,
    depth: 0.75,
    collidable: true,
  },
  {
    id: 'prop-fridge',
    kind: 'fridge',
    x: -6.75,
    z: -1.45,
    width: 0.875,
    depth: 0.75,
    height: 2.125,
    collidable: true,
  },
  {
    id: 'prop-cafe-table',
    kind: 'cafe-table',
    x: -8.5,
    z: 1.15,
    width: 1.125,
    depth: 1.125,
    collidable: true,
  },

  // A06 Social Zone lounge sofa, coffee table, rug
  {
    id: 'prop-social-rug',
    kind: 'rug',
    x: 0.15,
    z: 6.25,
    width: 5.25,
    depth: 3.75,
    color: '#d4e2ec',
    collidable: false,
  },
  {
    id: 'prop-social-sofa',
    kind: 'sofa-3seat',
    x: 0.15,
    z: 7.75,
    width: 2.75,
    depth: 0.95,
    color: '#5b82a6',
    collidable: true,
  },
  {
    id: 'prop-social-coffee-table',
    kind: 'coffee-table',
    x: 0.15,
    z: 6.0,
    width: 1.625,
    depth: 0.875,
    collidable: true,
  },

  // A01 Reception welcome mat
  {
    id: 'prop-welcome-mat',
    kind: 'welcome-mat',
    x: -7.375,
    z: 8.1,
    width: 2.0,
    depth: 1.0,
    color: '#3f5973',
    collidable: false,
  },

  // A05 Manager bookshelf
  {
    id: 'prop-manager-bookshelf',
    kind: 'bookshelf',
    x: 11.2,
    z: 6.25,
    width: 0.625,
    depth: 2.25,
    height: 2.0,
    collidable: true,
  },

  // Signature orange wall-mounted fans (straight from the reference photos!)
  {
    id: 'fan-west-meeting',
    kind: 'wall-fan',
    x: -11.62,
    y: 2.15,
    z: -3.2,
    rotationY: Math.PI / 2,
    collidable: false,
  },
  {
    id: 'fan-west-coffee',
    kind: 'wall-fan',
    x: -11.62,
    y: 2.15,
    z: 1.6,
    rotationY: Math.PI / 2,
    collidable: false,
  },
  {
    id: 'fan-north-open-1',
    kind: 'wall-fan',
    x: -1.5,
    y: 2.25,
    z: -8.62,
    rotationY: 0,
    collidable: false,
  },
  {
    id: 'fan-north-open-2',
    kind: 'wall-fan',
    x: 10.6,
    y: 2.25,
    z: -8.62,
    rotationY: 0,
    collidable: false,
  },

  // Lush potted voxel plants across all 6 zones
  { id: 'plant-1', kind: 'plant-tall', x: -11.1, z: 2.35, width: 0.625, depth: 0.625, collidable: true },
  { id: 'plant-2', kind: 'plant-tall', x: -11.1, z: 8.0, width: 0.625, depth: 0.625, collidable: true },
  { id: 'plant-3', kind: 'plant-tall', x: -5.3, z: -8.0, width: 0.625, depth: 0.625, collidable: true },
  { id: 'plant-4', kind: 'plant-tall', x: 10.9, z: -7.9, width: 0.625, depth: 0.625, collidable: true },
  { id: 'plant-5', kind: 'plant-tall', x: 10.9, z: 1.2, width: 0.625, depth: 0.625, collidable: true },
  { id: 'plant-6', kind: 'plant-tall', x: -3.0, z: 8.0, width: 0.625, depth: 0.625, collidable: true },
  { id: 'plant-7', kind: 'plant-tall', x: 3.6, z: 8.0, width: 0.625, depth: 0.625, collidable: true },
  { id: 'plant-8', kind: 'plant-small', x: 5.5, z: 8.0, width: 0.5, depth: 0.5, collidable: true },
  { id: 'plant-9', kind: 'plant-small', x: -11.1, z: -7.9, width: 0.5, depth: 0.5, collidable: true },

  // Overhead subtle floating light strips (high up, purely visual reference cues)
  { id: 'light-1', kind: 'ceiling-light', x: 2.2, y: 3.15, z: -5.0, width: 2.0, depth: 0.5 },
  { id: 'light-2', kind: 'ceiling-light', x: 6.8, y: 3.15, z: -5.0, width: 2.0, depth: 0.5 },
  { id: 'light-3', kind: 'ceiling-light', x: 2.2, y: 3.15, z: -1.8, width: 2.0, depth: 0.5 },
  { id: 'light-4', kind: 'ceiling-light', x: 6.8, y: 3.15, z: -1.8, width: 2.0, depth: 0.5 },
];

function buildColliders(): AABB[] {
  const list: AABB[] = [];

  for (const w of WALLS) {
    list.push({
      id: `col-${w.id}`,
      minX: w.x - w.width / 2,
      maxX: w.x + w.width / 2,
      minZ: w.z - w.depth / 2,
      maxZ: w.z + w.depth / 2,
      label: w.id,
    });
  }

  for (const d of DESKS) {
    const endCapExtra = d.hasEndCap ? 0.45 : 0;
    list.push({
      id: `col-${d.id}`,
      minX: d.x - d.width / 2 - endCapExtra,
      maxX: d.x + d.width / 2,
      minZ: d.z - d.depth / 2,
      maxZ: d.z + d.depth / 2,
      label: d.id,
    });
  }

  for (const p of PROPS) {
    if (!p.collidable) continue;
    const hw = (p.width ?? 0.6) / 2;
    const hd = (p.depth ?? 0.6) / 2;
    list.push({
      id: `col-${p.id}`,
      minX: p.x - hw,
      maxX: p.x + hw,
      minZ: p.z - hd,
      maxZ: p.z + hd,
      label: p.id,
    });
  }

  return list;
}

export const OFFICE_MAP_DATA: OfficeMapData = {
  width: WORLD_WIDTH,
  depth: WORLD_DEPTH,
  halfWidth: HALF_W,
  halfDepth: HALF_D,
  voxelSize: VOXEL_UNIT,
  detailVoxelSize: DETAIL_VOXEL_UNIT,
  // Wide open Reception lobby facing into the office
  spawnPoint: {
    x: -7.2,
    z: 5.8,
    rotationY: Math.PI * 0.85,
  },
  zones: ZONES,
  walls: WALLS,
  desks: DESKS,
  chairs: CHAIRS,
  props: PROPS,
  colliders: buildColliders(),
};
