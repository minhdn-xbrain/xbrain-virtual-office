import { OFFICE_MAP_DATA } from '../map/officeMapData';
import type { CameraMode } from '../types/worldTypes';

export interface Waypoint2D {
  x: number;
  z: number;
}

export interface RemoteScreenAnchor {
  id: string;
  screenX: number;
  screenY: number;
  visible: boolean;
}

/**
 * Mutable 60Hz runtime state for the local player.
 * Kept outside React/Zustand to guarantee zero per-frame React re-renders.
 */
export interface PlayerRuntimeState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  rotationY: number;
  isMoving: boolean;
  speed: number;
  walkPhase: number;
  sitting: boolean;
  seatY: number;
  isTyping: boolean;
  pickupAnimStartedAt: number;
  positionRevision: number;
  autoApproachActive: boolean;
  autoApproachTargetId: string | null;
  autoApproachFaceX: number;
  autoApproachFaceZ: number;
  autoApproachPath: Waypoint2D[];
  screenX: number;
  screenY: number;
  screenVisible: boolean;
}

/**
 * Mutable 60Hz camera runtime state shared between IsometricCameraRig
 * and PlayerController without causing React/Zustand re-renders.
 */
export interface CameraRuntimeState {
  /** Horizontal orbit/look azimuth in radians. Default Math.PI / 4 puts camera at (+X, +Y, +Z). */
  yaw: number;
  targetYaw: number;
  /** Vertical look pitch in radians (used in thirdPerson and firstPerson). */
  pitch: number;
  targetPitch: number;
  /** Horizontal XZ unit forward direction projected from the active camera. */
  forwardX: number;
  forwardZ: number;
  /** Horizontal XZ unit right direction perpendicular to camera forward. */
  rightX: number;
  rightZ: number;
  /** Held keyboard rotation intents from Q / R keys. */
  rotateLeft: boolean;
  rotateRight: boolean;
  /** Current active camera mode mirrored for non-React loops. */
  activeMode: CameraMode;
  /** True while smoothly transitioning between camera modes. */
  transitioning: boolean;
  /** Live OrthographicCamera zoom value for zero-React-rerender LOD. */
  currentZoom: number;
  /** Live active camera world coordinates for perspective LOD distance. */
  camX: number;
  camY: number;
  camZ: number;
  /** Current hysteresis-stabilized visual LOD tier. */
  lodTier: 'near' | 'mid' | 'far';
}

export const DEFAULT_ISO_YAW = 0.16; // South-slightly-East looking NNW: NW curved Z06 Top-Left, SE Reception Bottom-Right
export const DEFAULT_THIRD_PERSON_PITCH = 0.42; // ~24 deg looking slightly down from behind
export const DEFAULT_FIRST_PERSON_PITCH = 0.0;

const INIT_FWD_X = -Math.sin(DEFAULT_ISO_YAW);
const INIT_FWD_Z = -Math.cos(DEFAULT_ISO_YAW);
const INIT_RIGHT_X = Math.cos(DEFAULT_ISO_YAW);
const INIT_RIGHT_Z = -Math.sin(DEFAULT_ISO_YAW);

export const playerRuntime: PlayerRuntimeState = {
  x: OFFICE_MAP_DATA.spawnPoint.x,
  y: 0,
  z: OFFICE_MAP_DATA.spawnPoint.z,
  vx: 0,
  vz: 0,
  rotationY: OFFICE_MAP_DATA.spawnPoint.rotationY,
  isMoving: false,
  speed: 0,
  walkPhase: 0,
  sitting: false,
  seatY: 0,
  isTyping: false,
  pickupAnimStartedAt: 0,
  positionRevision: 0,
  autoApproachActive: false,
  autoApproachTargetId: null,
  autoApproachFaceX: 0,
  autoApproachFaceZ: 0,
  autoApproachPath: [],
  screenX: 0,
  screenY: 0,
  screenVisible: false,
};

export const cameraRuntime: CameraRuntimeState = {
  yaw: DEFAULT_ISO_YAW,
  targetYaw: DEFAULT_ISO_YAW,
  pitch: DEFAULT_THIRD_PERSON_PITCH,
  targetPitch: DEFAULT_THIRD_PERSON_PITCH,
  forwardX: INIT_FWD_X,
  forwardZ: INIT_FWD_Z,
  rightX: INIT_RIGHT_X,
  rightZ: INIT_RIGHT_Z,
  rotateLeft: false,
  rotateRight: false,
  activeMode: 'isometric',
  transitioning: false,
  currentZoom: 38,
  camX: 22,
  camY: 28,
  camZ: 22,
  lodTier: 'mid',
};

/**
 * High-frequency 2D projected screen coordinates for NPC / remote player DOM nameplates.
 */
export const remoteScreenAnchors = new Map<string, RemoteScreenAnchor>();
export const remoteHeadAnchors = new Map<string, import('three').Vector3>();

export function clearAutoApproachRuntime(): void {
  playerRuntime.autoApproachActive = false;
  playerRuntime.autoApproachTargetId = null;
  playerRuntime.autoApproachPath = [];
}

export function resetPlayerRuntime(): void {
  playerRuntime.positionRevision += 1;
  playerRuntime.x = OFFICE_MAP_DATA.spawnPoint.x;
  playerRuntime.y = 0;
  playerRuntime.z = OFFICE_MAP_DATA.spawnPoint.z;
  playerRuntime.vx = 0;
  playerRuntime.vz = 0;
  playerRuntime.rotationY = OFFICE_MAP_DATA.spawnPoint.rotationY;
  playerRuntime.isMoving = false;
  playerRuntime.speed = 0;
  playerRuntime.walkPhase = 0;
  playerRuntime.sitting = false;
  playerRuntime.seatY = 0;
  playerRuntime.isTyping = false;
  playerRuntime.pickupAnimStartedAt = 0;
  clearAutoApproachRuntime();
  playerRuntime.screenX = 0;
  playerRuntime.screenY = 0;
  playerRuntime.screenVisible = false;

  cameraRuntime.yaw = DEFAULT_ISO_YAW;
  cameraRuntime.targetYaw = DEFAULT_ISO_YAW;
  cameraRuntime.pitch = DEFAULT_THIRD_PERSON_PITCH;
  cameraRuntime.targetPitch = DEFAULT_THIRD_PERSON_PITCH;
  cameraRuntime.forwardX = INIT_FWD_X;
  cameraRuntime.forwardZ = INIT_FWD_Z;
  cameraRuntime.rightX = INIT_RIGHT_X;
  cameraRuntime.rightZ = INIT_RIGHT_Z;
  cameraRuntime.rotateLeft = false;
  cameraRuntime.rotateRight = false;
  cameraRuntime.activeMode = 'isometric';
  cameraRuntime.transitioning = false;
  cameraRuntime.currentZoom = 38;
  cameraRuntime.camX = 22;
  cameraRuntime.camY = 28;
  cameraRuntime.camZ = 22;
  cameraRuntime.lodTier = 'mid';

  remoteScreenAnchors.clear();
  remoteHeadAnchors.clear();
}

/**
 * Detects CPU/software WebGL renderers (SwiftShader, llvmpipe, WARP)
 * solely for rendering cost pacing (never alters scene layout or game logic).
 */
export const isSoftwareGl: boolean = (() => {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();
