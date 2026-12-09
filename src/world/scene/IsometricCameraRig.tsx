import { useOfficeOverlayStore } from '../../ui/overlay/useOfficeOverlayStore';
import { useWorldProjection } from '../store/useWorldProjection';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import {
  buildCameraObstacleBoxes,
  CAMERA_TRANSITION_DURATION_S,
  clampCameraPitch,
  computeMatchedPerspectiveDistance,
  easeInOutCubic,
  FIRST_PERSON_FOV,
  ISO_ELEVATION_RAD,
  ISO_ORBIT_RADIUS,
  projectCameraBasisToXZ,
  resolveThirdPersonCameraDistance,
  THIRD_PERSON_FOV,
} from '../engine/cameraMath';
import {
  cameraRuntime,
  DEFAULT_FIRST_PERSON_PITCH,
  DEFAULT_ISO_YAW,
  DEFAULT_THIRD_PERSON_PITCH,
  playerRuntime,
  remoteHeadAnchors,
  remoteScreenAnchors,
} from '../engine/playerRuntime';
import { resolveCameraLodTier } from '../engine/visualLod';
import { useWorldStore } from '../store/useWorldStore';
import type { CameraMode } from '../types/worldTypes';
import { sharedPointerGesture, shouldAllowCanvasWheelZoom } from '../engine/camera/pointerGesture';
import { isEditableEventTarget } from '../engine/input/InputContextManager';
import { inputManager } from '../engine/input/InputManager';
import { clearWorldTargetHover, useSelectedWorldItem } from '../engine/interaction/officeInteractionRuntime';
import { overlayManager, useOverlayUiStore } from '../../ui/overlay/OverlayManager';
import { shouldAllowHotbarWheel } from '../../ui/hud/hotbarLogic';
import { useHotbarStore } from '../../ui/hud/useHotbarStore';
import { useBuildModeStore } from '../store/useBuildModeStore';
import { CEILING_BASE_Y } from './OfficeCeiling';

const KEYBOARD_ROTATE_SPEED = 2.0; // rad/s when holding Q or R
const MOUSE_YAW_SENSITIVITY = 0.0055; // rad per pixel
const MOUSE_PITCH_SENSITIVITY = 0.0042; // rad per pixel

/**
 * Smoothly rotates the camera yaw by a discrete step (used by Top-Right HUD rotate buttons).
 */
export function nudgeCameraYaw(deltaRad: number): void {
  cameraRuntime.targetYaw += deltaRad;
}

/**
 * Resets camera orientation (yaw + pitch) and zoom level back to the default framing.
 */
export function resetCameraView(): void {
  const mode = useWorldStore.getState().cameraMode;
  cameraRuntime.targetYaw = DEFAULT_ISO_YAW;
  cameraRuntime.targetPitch = mode === 'firstPerson' ? DEFAULT_FIRST_PERSON_PITCH : DEFAULT_THIRD_PERSON_PITCH;
  useWorldStore.getState().resetCameraZoom();
}

interface TransitionState {
  active: boolean;
  startTimeMs: number;
  duration: number;
  fromMode: CameraMode;
  toMode: CameraMode;
  startPos: THREE.Vector3;
  startLook: THREE.Vector3;
  startFov: number;
}

const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _interpPos = new THREE.Vector3();
const _interpLook = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _headProj = new THREE.Vector3();

/**
 * Unified three-mode camera rig supporting:
 * - Isometric (OrthographicCamera, default)
 * - Third-Person (PerspectiveCamera + multi-ray solid environment collision)
 * - First-Person (PerspectiveCamera at eye height ~1.6m)
 *
 * Handles matched-framing projection handoffs (380ms), right-mouse drag rotation
 * with pointer capture, Q/R keyboard rotation, and live XZ camera basis export.
 */
export function IsometricCameraRig() {
  const { camera, gl, set, size } = useThree();
  const screen = useWorldStore((s) => s.screen);
  const cameraMode = useWorldStore((s) => s.cameraMode);
  const adjustCameraZoom = useWorldStore((s) => s.adjustCameraZoom);
  const adjustThirdPersonDistance = useWorldStore((s) => s.adjustThirdPersonDistance);

  // Capture the initial OrthographicCamera created by <Canvas orthographic />
  const orthoCamRef = useRef<THREE.OrthographicCamera | null>(null);
  if (!orthoCamRef.current && (camera as THREE.OrthographicCamera).isOrthographicCamera) {
    orthoCamRef.current = camera as THREE.OrthographicCamera;
  }

  // Dedicated PerspectiveCamera reused across Third-Person, First-Person, and transitions
  const perspCam = useMemo(() => {
    const cam = new THREE.PerspectiveCamera(
      THIRD_PERSON_FOV,
      Math.max(1, size.width) / Math.max(1, size.height),
      0.12,
      160,
    );
    cam.rotation.order = 'YXZ';
    return cam;
  }, []);

  // Precomputed 3D solid environment boxes (walls + large furniture) for camera collision
  const cameraObstacles = useMemo(() => buildCameraObstacleBoxes(OFFICE_MAP_DATA), []);

  const smoothTargetRef = useRef(new THREE.Vector3(playerRuntime.x, 0.8, playerRuntime.z));
  const smoothTpDistRef = useRef(useWorldStore.getState().thirdPersonDistance);
  const prevModeRef = useRef<CameraMode>(cameraMode);
  const initializedRef = useRef(false);
  const lastYawDsRef = useRef('');

  const transitionRef = useRef<TransitionState>({
    active: false,
    startTimeMs: 0,
    duration: CAMERA_TRANSITION_DURATION_S,
    fromMode: 'isometric',
    toMode: 'isometric',
    startPos: new THREE.Vector3(),
    startLook: new THREE.Vector3(),
    startFov: THIRD_PERSON_FOV,
  });

  // Sync both cameras cleanly on viewport resize
  useEffect(() => {
    const w = Math.max(1, size.width);
    const h = Math.max(1, size.height);
    perspCam.aspect = w / h;
    perspCam.updateProjectionMatrix();

    const ortho = orthoCamRef.current;
    if (ortho) {
      ortho.left = -w / 2;
      ortho.right = w / 2;
      ortho.top = h / 2;
      ortho.bottom = -h / 2;
      ortho.updateProjectionMatrix();
    }
  }, [size.width, size.height, perspCam]);

  // Ensure Isometric camera is active whenever returning to the Welcome Screen
  useEffect(() => {
    if (screen === 'title' && orthoCamRef.current) {
      transitionRef.current.active = false;
      cameraRuntime.transitioning = false;
      cameraRuntime.activeMode = 'isometric';
      set({ camera: orthoCamRef.current });
    }
  }, [screen, set]);

  // Trigger smooth matched-framing transition whenever cameraMode changes during gameplay
  useEffect(() => {
    const prevMode = prevModeRef.current;
    prevModeRef.current = cameraMode;
    cameraRuntime.activeMode = cameraMode;

    if (typeof document !== 'undefined') {
      document.body.dataset.cameraMode = cameraMode;
    }

    if (useWorldStore.getState().screen !== 'playing' || prevMode === cameraMode) {
      return;
    }

    const ortho = orthoCamRef.current;
    const tr = transitionRef.current;
    const store = useWorldStore.getState();

    // Choose sensible default vertical pitch for the incoming mode
    if (cameraMode === 'thirdPerson') {
      cameraRuntime.targetPitch = clampCameraPitch(
        prevMode === 'firstPerson' ? DEFAULT_THIRD_PERSON_PITCH : cameraRuntime.targetPitch,
        'thirdPerson',
      );
      if (prevMode === 'isometric') {
        cameraRuntime.targetPitch = DEFAULT_THIRD_PERSON_PITCH;
      }
    } else if (cameraMode === 'firstPerson') {
      cameraRuntime.targetPitch = DEFAULT_FIRST_PERSON_PITCH;
    }

    // Compute exact current framing start pose before switching projection
    if (prevMode === 'isometric' && ortho) {
      // Matched-framing Orthographic -> Perspective handoff:
      // Calculate distance where perspective viewHeight == ortho viewHeight at player target
      const matchedDist = computeMatchedPerspectiveDistance(ortho.zoom, Math.max(1, size.height), THIRD_PERSON_FOV);
      const horiz = matchedDist * Math.cos(ISO_ELEVATION_RAD);
      const vert = matchedDist * Math.sin(ISO_ELEVATION_RAD);
      const tgt = smoothTargetRef.current;

      tr.startPos.set(
        tgt.x + Math.sin(cameraRuntime.yaw) * horiz,
        tgt.y + vert,
        tgt.z + Math.cos(cameraRuntime.yaw) * horiz,
      );
      tr.startLook.copy(tgt);
      tr.startFov = THIRD_PERSON_FOV;

      perspCam.fov = THIRD_PERSON_FOV;
      perspCam.position.copy(tr.startPos);
      perspCam.lookAt(tr.startLook);
      perspCam.updateProjectionMatrix();
      set({ camera: perspCam });
    } else {
      // Already rendering with PerspectiveCamera
      tr.startPos.copy(perspCam.position);
      perspCam.getWorldDirection(_camForward);
      const lookDist = prevMode === 'firstPerson' ? 3.5 : Math.max(1.5, smoothTpDistRef.current);
      tr.startLook.copy(perspCam.position).addScaledVector(_camForward, lookDist);
      tr.startFov = perspCam.fov;
      set({ camera: perspCam });
    }

    tr.active = true;
    tr.startTimeMs = performance.now();
    tr.duration = CAMERA_TRANSITION_DURATION_S;
    tr.fromMode = prevMode;
    tr.toMode = cameraMode;
    cameraRuntime.transitioning = true;

    // Reset smooth third-person distance when entering third-person
    if (cameraMode === 'thirdPerson') {
      smoothTpDistRef.current = store.thirdPersonDistance;
    }
  }, [cameraMode, perspCam, set, size.height]);

  // Shift+Left Drag and Right Drag camera rotation (via PointerGestureManager) + gated wheel zoom
  useEffect(() => {
    const dom = gl.domElement;
    let capturedPointerId: number | null = null;

    const releaseCapture = () => {
      if (capturedPointerId !== null) {
        try {
          if (dom.hasPointerCapture(capturedPointerId)) {
            dom.releasePointerCapture(capturedPointerId);
          }
        } catch {
          // Ignore already-released pointer capture
        }
        capturedPointerId = null;
      }
    };

    const cancelGesture = () => {
      releaseCapture();
      sharedPointerGesture.cancel();
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      const store = useWorldStore.getState();
      if (store.screen !== 'playing' || !inputManager.contextManager.isWorldPointerAllowed()) {
        return;
      }

      const mode = sharedPointerGesture.onPointerDown({
        button: e.button,
        clientX: e.clientX,
        clientY: e.clientY,
        pointerId: e.pointerId,
        shiftKey: e.shiftKey,
      });

      if (mode === 'camera-rotate') {
        e.preventDefault();
        clearWorldTargetHover();
        capturedPointerId = e.pointerId;
        try {
          dom.setPointerCapture(e.pointerId);
        } catch {
          // Fallback still works via window listeners
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const move = sharedPointerGesture.onPointerMove({
        clientX: e.clientX,
        clientY: e.clientY,
        pointerId: e.pointerId,
      });
      if (!move.isCameraDrag) return;

      const store = useWorldStore.getState();
      if (store.screen !== 'playing' || !inputManager.contextManager.isWorldPointerAllowed()) {
        cancelGesture();
        return;
      }

      // Dragging right rotates camera clockwise (view turns right)
      cameraRuntime.targetYaw -= move.dx * MOUSE_YAW_SENSITIVITY;

      // Vertical drag adjusts pitch in Third-Person and First-Person modes
      if (store.cameraMode === 'thirdPerson') {
        cameraRuntime.targetPitch = clampCameraPitch(
          cameraRuntime.targetPitch + move.dy * MOUSE_PITCH_SENSITIVITY,
          'thirdPerson',
        );
      } else if (store.cameraMode === 'firstPerson') {
        cameraRuntime.targetPitch = clampCameraPitch(
          cameraRuntime.targetPitch - move.dy * MOUSE_PITCH_SENSITIVITY,
          'firstPerson',
        );
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (capturedPointerId === null || e.pointerId === capturedPointerId) {
        releaseCapture();
      }
      sharedPointerGesture.onPointerUp(e.pointerId);
    };

    const handleWheel = (e: WheelEvent) => {
      const store = useWorldStore.getState();
      const officeOverlay = useOfficeOverlayStore.getState();
      const ui = useOverlayUiStore.getState();
      const activeModalOpen =
        officeOverlay.activeModal !== null || ui.controlsHelpOpen || overlayManager.hasActiveModal();
      const chatOpen = useWorldProjection.getState().chatOpen;
      const popoverOpen =
        officeOverlay.profilePopoverOpen ||
        officeOverlay.zoneDropdownOpen ||
        officeOverlay.selectedCharacterId !== null ||
        ui.settingsPopoverOpen ||
        ui.emotePickerOpen ||
        ui.officeMenuOpen ||
        useSelectedWorldItem.getState().id !== null ||
        overlayManager.hasActivePopover();
      const editableFocused = typeof document !== 'undefined' && isEditableEventTarget(document.activeElement);
      const pointerOverCanvas = e.target === dom;

      // Plain wheel over the 3D viewport cycles hotbar slots 1-4
      if (
        shouldAllowHotbarWheel({
          screen: store.screen,
          pointerOverCanvas,
          activeModalOpen,
          chatOpen,
          popoverOpen,
          editableFocused,
          modifierHeld: e.shiftKey || e.ctrlKey || e.metaKey || e.altKey,
        })
      ) {
        e.preventDefault();
        useHotbarStore.getState().cycleSlotByWheel(e.deltaY);
        return;
      }

      // Shift + wheel preserves camera zoom over the 3D viewport
      if (!e.shiftKey) return;
      const allowed = shouldAllowCanvasWheelZoom({
        screen: store.screen,
        activeModalOpen,
        chatOpen,
        popoverOpen,
        editableFocused,
        pointerOverCanvas,
      });
      if (!allowed) return;

      e.preventDefault();
      if (store.cameraMode === 'isometric') {
        const zoomStep = -Math.sign(e.deltaY) * 4.5;
        adjustCameraZoom(zoomStep);
      } else if (store.cameraMode === 'thirdPerson') {
        const distStep = Math.sign(e.deltaY) * 0.55;
        adjustThirdPersonDistance(distStep);
      }
    };

    dom.addEventListener('contextmenu', handleContextMenu);
    dom.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', cancelGesture);
    window.addEventListener('blur', cancelGesture);
    dom.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      cancelGesture();
      dom.removeEventListener('contextmenu', handleContextMenu);
      dom.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', cancelGesture);
      window.removeEventListener('blur', cancelGesture);
      dom.removeEventListener('wheel', handleWheel);
    };
  }, [gl, adjustCameraZoom, adjustThirdPersonDistance]);

  useFrame(({ clock, camera: activeCamera }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const store = useWorldStore.getState();
    const ortho = orthoCamRef.current;

    // 1. Welcome screen scenic overview (always Orthographic Isometric)
    if (store.screen === 'title') {
      if (!ortho) return;
      const titleZoom = 24;
      if (!initializedRef.current) {
        smoothTargetRef.current.set(0.5, 0.4, -0.5);
        ortho.zoom = titleZoom;
        ortho.updateProjectionMatrix();
        initializedRef.current = true;
      }

      const t = clock.getElapsedTime();
      _desiredLook.set(Math.sin(t * 0.14) * 3.0, 0.5, -0.4 + Math.cos(t * 0.11) * 1.8);
      smoothTargetRef.current.lerp(_desiredLook, 1 - Math.exp(-2.2 * dt));

      const horiz = ISO_ORBIT_RADIUS * Math.cos(ISO_ELEVATION_RAD);
      const vert = ISO_ORBIT_RADIUS * Math.sin(ISO_ELEVATION_RAD);
      ortho.position.set(
        smoothTargetRef.current.x + Math.sin(cameraRuntime.yaw) * horiz,
        smoothTargetRef.current.y + vert,
        smoothTargetRef.current.z + Math.cos(cameraRuntime.yaw) * horiz,
      );
      ortho.up.set(0, 1, 0);
      ortho.lookAt(smoothTargetRef.current);

      if (Math.abs(ortho.zoom - titleZoom) > 0.02) {
        ortho.zoom += (titleZoom - ortho.zoom) * (1 - Math.exp(-10 * dt));
        ortho.updateProjectionMatrix();
      }
      return;
    }

    // 2. Apply Q / R keyboard horizontal camera rotation smoothly in all three modes
    // While Build Mode is active, R rotates the placement preview instead of the camera.
    const buildActive = useBuildModeStore.getState().active;
    const keyRotDir = (cameraRuntime.rotateLeft ? 1 : 0) - (!buildActive && cameraRuntime.rotateRight ? 1 : 0);
    if (keyRotDir !== 0 && inputManager.contextManager.isWorldKeyboardAllowed()) {
      cameraRuntime.targetYaw += keyRotDir * KEYBOARD_ROTATE_SPEED * dt;
    }

    // Smooth yaw & pitch exponential damping (zero abrupt angle jumps)
    const rotDamp = 1 - Math.exp(-13 * dt);
    cameraRuntime.yaw += (cameraRuntime.targetYaw - cameraRuntime.yaw) * rotDamp;
    cameraRuntime.pitch += (cameraRuntime.targetPitch - cameraRuntime.pitch) * rotDamp;

    // 3. Smooth player follow target
    const targetY =
      store.cameraMode === 'isometric'
        ? playerRuntime.sitting
          ? playerRuntime.seatY + 0.55
          : 0.8
        : store.cameraMode === 'thirdPerson'
          ? playerRuntime.sitting
            ? playerRuntime.seatY + 0.85
            : 1.32
          : playerRuntime.sitting
            ? playerRuntime.seatY + 0.96
            : 1.6;

    if (!initializedRef.current) {
      smoothTargetRef.current.set(playerRuntime.x, targetY, playerRuntime.z);
      initializedRef.current = true;
    }

    const followLambda = store.cameraMode === 'firstPerson' ? 22 : 9.5;
    const followDamp = 1 - Math.exp(-followLambda * dt);
    smoothTargetRef.current.x += (playerRuntime.x - smoothTargetRef.current.x) * followDamp;
    smoothTargetRef.current.y += (targetY - smoothTargetRef.current.y) * followDamp;
    smoothTargetRef.current.z += (playerRuntime.z - smoothTargetRef.current.z) * followDamp;

    // 4. Compute desired pose for the target camera mode
    const mode = store.cameraMode;
    let targetFov = THIRD_PERSON_FOV;

    if (mode === 'isometric') {
      const matchedDist = computeMatchedPerspectiveDistance(
        store.cameraZoom,
        Math.max(1, size.height),
        THIRD_PERSON_FOV,
      );
      const useDist = transitionRef.current.active ? matchedDist : ISO_ORBIT_RADIUS;
      const horiz = useDist * Math.cos(ISO_ELEVATION_RAD);
      const vert = useDist * Math.sin(ISO_ELEVATION_RAD);

      _desiredLook.copy(smoothTargetRef.current);
      _desiredPos.set(
        _desiredLook.x + Math.sin(cameraRuntime.yaw) * horiz,
        _desiredLook.y + vert,
        _desiredLook.z + Math.cos(cameraRuntime.yaw) * horiz,
      );
      targetFov = THIRD_PERSON_FOV;
    } else if (mode === 'thirdPerson') {
      const pitch = clampCameraPitch(cameraRuntime.pitch, 'thirdPerson');
      const desiredDist = store.thirdPersonDistance;
      const rawHoriz = desiredDist * Math.cos(pitch);
      const rawVert = desiredDist * Math.sin(pitch);

      _desiredLook.copy(smoothTargetRef.current);
      const idealX = _desiredLook.x + Math.sin(cameraRuntime.yaw) * rawHoriz;
      const idealY = _desiredLook.y + rawVert;
      const idealZ = _desiredLook.z + Math.cos(cameraRuntime.yaw) * rawHoriz;

      // Multi-ray obstruction check against solid walls & large furniture
      const col = resolveThirdPersonCameraDistance(
        _desiredLook.x,
        _desiredLook.y,
        _desiredLook.z,
        idealX,
        idealY,
        idealZ,
        cameraObstacles,
      );

      // Pull in quickly when obstructed, smoothly recover when clear
      const distLambda = col.distance < smoothTpDistRef.current ? 22 : 6.5;
      smoothTpDistRef.current += (col.distance - smoothTpDistRef.current) * (1 - Math.exp(-distLambda * dt));

      const safeDist = Math.min(col.distance, smoothTpDistRef.current);
      const horiz = safeDist * Math.cos(pitch);
      const vert = safeDist * Math.sin(pitch);

      // Keep Third-Person camera cleanly underneath the smart voxel ceiling (zero ceiling clipping)
      const maxSafeCameraY = CEILING_BASE_Y - 0.22;
      _desiredPos.set(
        _desiredLook.x + Math.sin(cameraRuntime.yaw) * horiz,
        Math.min(maxSafeCameraY, _desiredLook.y + vert),
        _desiredLook.z + Math.cos(cameraRuntime.yaw) * horiz,
      );
      targetFov = THIRD_PERSON_FOV;
    } else {
      // First-Person eye camera (~1.6m standing, ~seatY + 0.96m sitting)
      const pitch = clampCameraPitch(cameraRuntime.pitch, 'firstPerson');
      const eyeY = playerRuntime.sitting ? playerRuntime.seatY + 0.96 : 1.6;
      const lookFwdX = -Math.sin(cameraRuntime.yaw) * Math.cos(pitch);
      const lookFwdY = Math.sin(pitch);
      const lookFwdZ = -Math.cos(cameraRuntime.yaw) * Math.cos(pitch);

      _desiredPos.set(playerRuntime.x, eyeY, playerRuntime.z);
      _desiredLook.set(playerRuntime.x + lookFwdX * 4, eyeY + lookFwdY * 4, playerRuntime.z + lookFwdZ * 4);
      targetFov = FIRST_PERSON_FOV;
    }

    // 5. Apply active transition or steady-state camera framing
    const tr = transitionRef.current;
    if (tr.active) {
      const elapsedSec = (performance.now() - tr.startTimeMs) / 1000;
      const rawProgress = Math.min(1, Math.max(0, elapsedSec / tr.duration));
      const eased = easeInOutCubic(rawProgress);

      _interpPos.lerpVectors(tr.startPos, _desiredPos, eased);
      _interpLook.lerpVectors(tr.startLook, _desiredLook, eased);

      perspCam.fov = THREE.MathUtils.lerp(tr.startFov, targetFov, eased);
      perspCam.position.copy(_interpPos);
      perspCam.up.set(0, 1, 0);
      perspCam.lookAt(_interpLook);
      perspCam.updateProjectionMatrix();

      if (activeCamera !== perspCam) {
        set({ camera: perspCam });
      }

      if (rawProgress >= 1) {
        tr.active = false;
        cameraRuntime.transitioning = false;

        if (tr.toMode === 'isometric' && ortho) {
          const horiz = ISO_ORBIT_RADIUS * Math.cos(ISO_ELEVATION_RAD);
          const vert = ISO_ORBIT_RADIUS * Math.sin(ISO_ELEVATION_RAD);
          ortho.position.set(
            smoothTargetRef.current.x + Math.sin(cameraRuntime.yaw) * horiz,
            smoothTargetRef.current.y + vert,
            smoothTargetRef.current.z + Math.cos(cameraRuntime.yaw) * horiz,
          );
          ortho.up.set(0, 1, 0);
          ortho.lookAt(smoothTargetRef.current);
          ortho.zoom = store.cameraZoom;
          ortho.updateProjectionMatrix();
          set({ camera: ortho });
        }
      }
    } else if (mode === 'isometric' && ortho) {
      if (activeCamera !== ortho) {
        set({ camera: ortho });
      }
      ortho.position.copy(_desiredPos);
      ortho.up.set(0, 1, 0);
      ortho.lookAt(_desiredLook);

      const zoomDamp = 1 - Math.exp(-10 * dt);
      if (Math.abs(ortho.zoom - store.cameraZoom) > 0.02) {
        ortho.zoom += (store.cameraZoom - ortho.zoom) * zoomDamp;
        ortho.updateProjectionMatrix();
      }
    } else {
      if (activeCamera !== perspCam) {
        set({ camera: perspCam });
      }
      perspCam.position.copy(_desiredPos);
      perspCam.up.set(0, 1, 0);
      perspCam.lookAt(_desiredLook);
      if (Math.abs(perspCam.fov - targetFov) > 0.02) {
        perspCam.fov += (targetFov - perspCam.fov) * (1 - Math.exp(-10 * dt));
        perspCam.updateProjectionMatrix();
      }
    }

    // 6. Export normalized horizontal camera basis on XZ for camera-relative WASD movement
    const liveCam = tr.active || mode !== 'isometric' ? perspCam : (ortho ?? perspCam);
    liveCam.updateMatrixWorld();
    liveCam.getWorldDirection(_camForward);
    const basis = projectCameraBasisToXZ(_camForward.x, _camForward.z);
    cameraRuntime.forwardX = basis.forwardX;
    cameraRuntime.forwardZ = basis.forwardZ;
    cameraRuntime.rightX = basis.rightX;
    cameraRuntime.rightZ = basis.rightZ;

    // 6b. Export camera-aware visual LOD tier (zero React re-renders, hysteresis-protected)
    const activeZoom = ortho ? ortho.zoom : store.cameraZoom;
    cameraRuntime.currentZoom = activeZoom;
    cameraRuntime.camX = liveCam.position.x;
    cameraRuntime.camY = liveCam.position.y;
    cameraRuntime.camZ = liveCam.position.z;
    const perspDist =
      mode === 'isometric'
        ? store.thirdPersonDistance
        : Math.hypot(
            liveCam.position.x - playerRuntime.x,
            liveCam.position.y - 1.0,
            liveCam.position.z - playerRuntime.z,
          );
    cameraRuntime.lodTier = resolveCameraLodTier(mode, activeZoom, perspDist, cameraRuntime.lodTier);

    // 7. Project local player head anchor to 2D viewport coordinates for zero-root DOM nameplate
    const anchorY = playerRuntime.sitting ? playerRuntime.seatY + 1.38 : 1.98;
    _headProj.set(playerRuntime.x, anchorY, playerRuntime.z).project(liveCam);
    const inFront = _headProj.z >= -1 && _headProj.z <= 1;
    playerRuntime.screenX = (_headProj.x * 0.5 + 0.5) * size.width;
    playerRuntime.screenY = (-_headProj.y * 0.5 + 0.5) * size.height;
    playerRuntime.screenVisible = inFront && store.screen === 'playing' && mode !== 'firstPerson';

    // 8. Project NPC / remote player head anchors for DOM nameplates & speech bubbles
    for (const [id, anchor] of remoteHeadAnchors) {
      _headProj.copy(anchor).project(liveCam);
      const rpInFront = _headProj.z >= -1 && _headProj.z <= 1;
      const sx = (_headProj.x * 0.5 + 0.5) * size.width;
      const sy = (-_headProj.y * 0.5 + 0.5) * size.height;
      const onScreen =
        rpInFront &&
        store.screen === 'playing' &&
        sx >= -80 &&
        sx <= size.width + 80 &&
        sy >= -60 &&
        sy <= size.height + 60;
      const existingAnchor = remoteScreenAnchors.get(id);
      if (existingAnchor) {
        existingAnchor.screenX = sx;
        existingAnchor.screenY = sy;
        existingAnchor.visible = onScreen;
      } else {
        remoteScreenAnchors.set(id, {
          id,
          screenX: sx,
          screenY: sy,
          visible: onScreen,
        });
      }
    }

    const nextYawStr = cameraRuntime.yaw.toFixed(2);
    if (lastYawDsRef.current !== nextYawStr) {
      lastYawDsRef.current = nextYawStr;
      document.body.dataset.cameraYaw = nextYawStr;
    }
  });

  return null;
}
