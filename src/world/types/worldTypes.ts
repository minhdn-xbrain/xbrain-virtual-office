import type { ZoneId } from '../../kernel/types/zone';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label?: string;
}

export interface ZoneData {
  id: ZoneId;
  code: string;
  nameVi: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  accentColor: string;
}

export interface ZoneNavAnchor {
  zoneId: ZoneId;
  x: number;
  z: number;
  rotationY: number;
}

export type ChairKind = 'office' | 'cafe' | 'sofa' | 'armchair' | 'executive' | 'bench';

export interface ChairData {
  id: string;
  zoneId: ZoneId;
  kind: ChairKind;
  /** World position of the chair center */
  x: number;
  z: number;
  /** Y height of the seat surface for character alignment */
  seatY: number;
  /** Facing angle in radians (0 = +Z, PI = -Z, PI/2 = +X, -PI/2 = -X) */
  facingYaw: number;
  /** Preferred stand-up offset in local forward direction */
  standOffset: number;
  /** Radius within which player can interact with E */
  interactRadius: number;
  color: string;
  /** Whether to render a chair mesh (false for sofa seat slots where sofa mesh is rendered separately) */
  renderMesh: boolean;
  /** Optional linked workstation desk id for typing animation & active monitor glow */
  workstationDeskId?: string;
  /** Optional index into DeskUnit.laptopOffsets when a shared bench has multiple seats */
  workstationSlotIndex?: number;
}

export interface CurvedCornerSpec {
  centerX: number;
  centerZ: number;
  radius: number;
  wallThickness: number;
  quadrant: 'NW';
  segments: number;
}

export interface WallSegment {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  kind: 'solid' | 'cutaway' | 'glass' | 'slats' | 'column' | 'entrance';
  color?: string;
  accentNorthColor?: string;
  hasWindow?: boolean;
  windowAxis?: 'x' | 'z';
}

export interface DeskUnit {
  id: string;
  zoneId: ZoneId;
  x: number;
  z: number;
  width: number;
  depth: number;
  rotationY: number;
  hasLaptop: boolean;
  hasMonitor?: boolean;
  hasLamp?: boolean;
  isReception?: boolean;
  isExecutive?: boolean;
  hasEndCap?: boolean;
  /** Optional individual laptop anchor offsets along the desk (paired with chair workstationSlotIndex) */
  laptopOffsets?: Array<{ x: number; z: number; facingYaw: number }>;
  /** When true, laptop is managed by the interactive snap-slot system instead of static voxels */
  interactiveLaptopSlotId?: string;
}

export interface PropItem {
  id: string;
  kind:
    | 'plant-tall'
    | 'plant-small'
    | 'fridge'
    | 'pantry-counter'
    | 'pantry-bench'
    | 'reception-counter'
    | 'cafe-table'
    | 'conference-table'
    | 'sofa-3seat'
    | 'coffee-table'
    | 'bookshelf'
    | 'marble-cabinet'
    | 'whiteboard'
    | 'wall-display'
    | 'wall-fan'
    | 'rug'
    | 'welcome-mat'
    | 'ceiling-light'
    | 'printer'
    | 'water-dispenser'
    | 'kanban-board'
    | 'trash-bin'
    | 'wall-painting'
    | 'announcement-board'
    | 'meeting-projector'
    | 'gomoku-table';
  x: number;
  y?: number;
  z: number;
  width?: number;
  depth?: number;
  height?: number;
  rotationY?: number;
  color?: string;
  collidable?: boolean;
  variant?: string;
}

export type LightingMode = 'day' | 'sunset' | 'overtime';

export type PlaceableItemKind = 'laptop' | 'coffee';

export interface SnapSlotData {
  slotId: string;
  zoneId: ZoneId;
  labelVi: string;
  position: Vec3;
  rotationY: number;
  acceptedItems: PlaceableItemKind[];
  interactRadius: number;
  initialItem: PlaceableItemKind | null;
}

export interface SnapSlotState {
  slotId: string;
  currentItem: PlaceableItemKind | null;
  occupiedBy: string | null;
}

export interface DeskLampData {
  id: string;
  deskId: string;
  zoneId: ZoneId;
  x: number;
  y: number;
  z: number;
  interactRadius: number;
  defaultOn: boolean;
}

export type WorldInteractableKind =
  | 'coffee-machine'
  | 'announcement-board'
  | 'meeting-projector'
  | 'gomoku-table';

export interface WorldInteractableAnchor {
  id: string;
  kind: WorldInteractableKind;
  zoneId: ZoneId;
  x: number;
  y: number;
  z: number;
  interactRadius: number;
  labelVi: string;
}

export interface OfficeMapData {
  width: number;
  depth: number;
  halfWidth: number;
  halfDepth: number;
  voxelSize: number;
  detailVoxelSize: number;
  curvedCorner?: CurvedCornerSpec;
  spawnPoint: { x: number; z: number; rotationY: number };
  zones: ZoneData[];
  zoneAnchors: ZoneNavAnchor[];
  walls: WallSegment[];
  desks: DeskUnit[];
  chairs: ChairData[];
  props: PropItem[];
  snapSlots: SnapSlotData[];
  deskLamps: DeskLampData[];
  interactables: WorldInteractableAnchor[];
  colliders: AABB[];
}

export type GameScreen = 'title' | 'playing';

export type PlayerActivityStatus = 'idle' | 'walking' | 'sitting';

export type CameraMode = 'isometric' | 'thirdPerson' | 'firstPerson';

export type InteractionActionType =
  | 'SitOnChair'
  | 'StandFromChair'
  | 'PickUpLaptop'
  | 'PlaceLaptop'
  | 'PickUpCoffee'
  | 'PlaceCoffee'
  | 'ToggleDeskLamp'
  | 'OpenAnnouncementBoard'
  | 'OpenMeetingProjector'
  | 'UseCoffeeMachine'
  | 'OpenGomokuGame'
  | 'OpenArcadeStation'
  | 'CollectHiddenObject'
  | 'OpenDeskEditor'
  | 'InspectDesk';

export interface ContextualInteractionTarget {
  type: InteractionActionType;
  targetId: string;
  hintVi: string;
  worldX?: number;
  worldZ?: number;
}
