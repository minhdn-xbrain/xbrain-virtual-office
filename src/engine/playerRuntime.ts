import { OFFICE_MAP_DATA } from '../map/officeMapData';

/**
 * Mutable 60Hz runtime state for the local player.
 * Kept outside React/Zustand to guarantee zero per-frame React re-renders.
 */
export interface PlayerRuntimeState {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  isMoving: boolean;
  speed: number;
  walkPhase: number;
  sitting: boolean;
  seatY: number;
}

export const playerRuntime: PlayerRuntimeState = {
  x: OFFICE_MAP_DATA.spawnPoint.x,
  y: 0,
  z: OFFICE_MAP_DATA.spawnPoint.z,
  rotationY: OFFICE_MAP_DATA.spawnPoint.rotationY,
  isMoving: false,
  speed: 0,
  walkPhase: 0,
  sitting: false,
  seatY: 0,
};

export function resetPlayerRuntime(): void {
  playerRuntime.x = OFFICE_MAP_DATA.spawnPoint.x;
  playerRuntime.y = 0;
  playerRuntime.z = OFFICE_MAP_DATA.spawnPoint.z;
  playerRuntime.rotationY = OFFICE_MAP_DATA.spawnPoint.rotationY;
  playerRuntime.isMoving = false;
  playerRuntime.speed = 0;
  playerRuntime.walkPhase = 0;
  playerRuntime.sitting = false;
  playerRuntime.seatY = 0;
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
