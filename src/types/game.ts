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

export type ZoneId = 'A01' | 'A02' | 'A03' | 'A04' | 'A05' | 'A06';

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
export type HeldItemType = 'laptop' | 'coffee' | null;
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

export type HairStyle = 'short' | 'parted' | 'bob' | 'bun' | 'curly';

export interface AvatarPreset {
  id: string;
  nameVi: string;
  roleVi: string;
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  pantsColor: string;
  shoeColor: string;
  hasGlasses: boolean;
  hasTie: boolean;
  defaultShirtId: string;
}

export interface ClothingColorOption {
  id: string;
  nameVi: string;
  primary: string;
  accent: string;
}

export type WorkingStatus = 'available' | 'focus' | 'meeting' | 'coffee';

export interface WorkingStatusDefinition {
  id: WorkingStatus;
  labelVi: string;
  color: string;
  bgTint: string;
}

export interface AvatarCustomization {
  avatarPresetId: string;
  clothingColorId: string;
  hasGlasses: boolean;
  hasHeadphones: boolean;
}

export type EmoteType = 'wave' | 'happy' | 'clap' | 'thumbsup';

export interface EmoteDefinition {
  type: EmoteType;
  key: '1' | '2' | '3' | '4';
  labelVi: string;
  shortVi: string;
  accentColor: string;
}

export type ChatChannel = 'proximity' | 'meeting:A03';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
  channel?: ChatChannel;
  senderX?: number;
  senderZ?: number;
}

export interface ActiveSpeechBubble {
  id: string;
  text: string;
  expiresAt: number;
}

export interface ActiveEmote {
  type: EmoteType;
  startedAt: number;
  expiresAt: number;
}

export type GameScreen = 'title' | 'playing';
export type PlayerActivityStatus = 'idle' | 'walking' | 'sitting';
export type CameraMode = 'isometric' | 'thirdPerson' | 'firstPerson';
export type ActiveModalType =
  | 'announcements'
  | 'meetingNotes'
  | 'gomoku'
  | 'shop'
  | 'gameCenter'
  | 'deskEditor'
  | 'livingOffice'
  | 'adminConsole'
  | null;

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

export interface NetworkPlayerSnapshot {
  id: string;
  nickname: string;
  avatarPresetId: string;
  clothingColorId: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  sittingChairId: string | null;
  emote: EmoteType | null;
  heldItem?: HeldItemType;
  workingStatus?: WorkingStatus;
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
  isNpc?: boolean;
  isMoving?: boolean;
  walkPhase?: number;
  actionLabelVi?: string;
  zoneId?: ZoneId | null;
  speechBubble?: ActiveSpeechBubble | null;
  /** V2.2–V2.4 optional multiplayer sync fields (backward-compatible) */
  claimedDeskId?: string | null;
  equippedPet?: {
    petId: string;
    accessoryId?: string | null;
    nickname?: string;
    behavior: 'follow' | 'rest';
    position?: [number, number, number];
    yaw?: number;
  } | null;
  activeBadgeId?: string | null;
}
