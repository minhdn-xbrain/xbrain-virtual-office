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
}

export interface WallSegment {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  kind: 'solid' | 'cutaway' | 'glass' | 'slats';
  color?: string;
  hasWindow?: boolean;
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
  hasEndCap?: boolean;
}

export interface PropItem {
  id: string;
  kind:
    | 'plant-tall'
    | 'plant-small'
    | 'fridge'
    | 'pantry-counter'
    | 'cafe-table'
    | 'conference-table'
    | 'sofa-3seat'
    | 'coffee-table'
    | 'bookshelf'
    | 'whiteboard'
    | 'wall-fan'
    | 'rug'
    | 'welcome-mat'
    | 'ceiling-light';
  x: number;
  y?: number;
  z: number;
  width?: number;
  depth?: number;
  height?: number;
  rotationY?: number;
  color?: string;
  collidable?: boolean;
}

export interface OfficeMapData {
  width: number;
  depth: number;
  halfWidth: number;
  halfDepth: number;
  voxelSize: number;
  detailVoxelSize: number;
  spawnPoint: { x: number; z: number; rotationY: number };
  zones: ZoneData[];
  walls: WallSegment[];
  desks: DeskUnit[];
  chairs: ChairData[];
  props: PropItem[];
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

export type EmoteType = 'wave' | 'happy' | 'clap' | 'thumbsup';

export interface EmoteDefinition {
  type: EmoteType;
  key: '1' | '2' | '3' | '4';
  labelVi: string;
  shortVi: string;
  accentColor: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem?: boolean;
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
}
