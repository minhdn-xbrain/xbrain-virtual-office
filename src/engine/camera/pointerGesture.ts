export interface PointerDownLike {
  button: number;
  clientX: number;
  clientY: number;
  pointerId: number;
  shiftKey?: boolean;
}

export interface PointerMoveLike {
  clientX: number;
  clientY: number;
  pointerId: number;
}

export interface PointerGestureMoveResult {
  isCameraDrag: boolean;
  dx: number;
  dy: number;
}

export interface WheelZoomGateInput {
  screen: 'title' | 'playing';
  activeModalOpen: boolean;
  chatOpen: boolean;
  popoverOpen: boolean;
  editableFocused: boolean;
  pointerOverCanvas: boolean;
}

export const DEFAULT_DRAG_THRESHOLD_PX = 5;

/**
 * Pure pointer gesture disambiguator separating:
 * - Right-drag camera rotation (legacy)
 * - Shift + Left-drag camera rotation (trackpad-friendly V1 standard)
 * - Plain Left-click (world targeting / floor click-to-walk) vs accidental micro-drag
 */
export class PointerGestureManager {
  private readonly dragThresholdPx: number;
  private activePointerId: number | null = null;
  private mode: 'none' | 'camera-rotate' | 'primary-press' = 'none';
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private movedPastThreshold = false;
  private suppressNextClick = false;

  constructor(dragThresholdPx = DEFAULT_DRAG_THRESHOLD_PX) {
    this.dragThresholdPx = dragThresholdPx;
  }

  public get isCameraRotating(): boolean {
    return this.mode === 'camera-rotate';
  }

  public get activePointer(): number | null {
    return this.activePointerId;
  }

  public onPointerDown(e: PointerDownLike): 'camera-rotate' | 'primary-press' | 'ignore' {
    // Right drag OR Shift + Left drag => Camera rotation
    const isRightDrag = e.button === 2;
    const isShiftLeftDrag = e.button === 0 && e.shiftKey === true;

    if (isRightDrag || isShiftLeftDrag) {
      this.activePointerId = e.pointerId;
      this.mode = 'camera-rotate';
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.movedPastThreshold = false;
      this.suppressNextClick = true;
      return 'camera-rotate';
    }

    if (e.button === 0) {
      this.activePointerId = e.pointerId;
      this.mode = 'primary-press';
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.movedPastThreshold = false;
      this.suppressNextClick = false;
      return 'primary-press';
    }

    return 'ignore';
  }

  public onPointerMove(e: PointerMoveLike): PointerGestureMoveResult {
    if (this.mode === 'none') {
      return { isCameraDrag: false, dx: 0, dy: 0 };
    }
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) {
      return { isCameraDrag: false, dx: 0, dy: 0 };
    }

    const totalDist = Math.hypot(e.clientX - this.startX, e.clientY - this.startY);
    if (totalDist >= this.dragThresholdPx) {
      this.movedPastThreshold = true;
      this.suppressNextClick = true;
    }

    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    if (this.mode === 'camera-rotate') {
      return { isCameraDrag: true, dx, dy };
    }

    return { isCameraDrag: false, dx: 0, dy: 0 };
  }

  public onPointerUp(pointerId?: number): {
    wasCameraDrag: boolean;
    wasCleanPrimaryClick: boolean;
  } {
    if (
      pointerId !== undefined &&
      this.activePointerId !== null &&
      pointerId !== this.activePointerId
    ) {
      return { wasCameraDrag: false, wasCleanPrimaryClick: false };
    }

    const wasCameraDrag = this.mode === 'camera-rotate';
    const wasCleanPrimaryClick =
      this.mode === 'primary-press' && !this.movedPastThreshold;

    if (wasCameraDrag || this.movedPastThreshold) {
      this.suppressNextClick = true;
    }

    this.activePointerId = null;
    this.mode = 'none';
    this.movedPastThreshold = false;

    return { wasCameraDrag, wasCleanPrimaryClick };
  }

  public cancel(): void {
    this.activePointerId = null;
    this.mode = 'none';
    this.movedPastThreshold = false;
    this.suppressNextClick = false;
  }

  /**
   * Returns true if the upcoming R3F onClick should be ignored because it originated
   * from a camera drag (Shift+Left Drag) or a pointer drag past threshold.
   */
  public shouldIgnoreWorldClick(): boolean {
    if (this.mode === 'camera-rotate' || this.movedPastThreshold) {
      return true;
    }
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      return true;
    }
    return false;
  }
}

/**
 * Pure wheel zoom eligibility check.
 * Ensures wheel zoom ONLY operates when over the 3D world canvas with no blocking UI.
 */
export function shouldAllowCanvasWheelZoom(input: WheelZoomGateInput): boolean {
  if (input.screen !== 'playing') return false;
  if (!input.pointerOverCanvas) return false;
  if (
    input.activeModalOpen ||
    input.chatOpen ||
    input.popoverOpen ||
    input.editableFocused
  ) {
    return false;
  }
  return true;
}

export const sharedPointerGesture = new PointerGestureManager();
