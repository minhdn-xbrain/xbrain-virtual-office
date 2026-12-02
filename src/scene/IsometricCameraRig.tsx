import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { playerRuntime } from '../engine/playerRuntime';
import { useGameStore } from '../store/useGameStore';

// Isometric offset giving ~39 degrees elevation (within 35-45 deg spec)
const CAM_OFFSET_X = 18;
const CAM_OFFSET_Y = 20.5;
const CAM_OFFSET_Z = 18;

const _desiredPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

/**
 * Orthographic isometric camera rig:
 * - Smoothly follows the local player during gameplay
 * - Supports clamped mouse-wheel zoom
 * - Gently orbits/pans over the office during the welcome screen
 */
export function IsometricCameraRig() {
  const { camera, gl } = useThree();
  const screen = useGameStore((s) => s.screen);
  const adjustCameraZoom = useGameStore((s) => s.adjustCameraZoom);

  const smoothTargetRef = useRef(new THREE.Vector3(playerRuntime.x, 0.8, playerRuntime.z));
  const initializedRef = useRef(false);

  // Mouse wheel zoom listener bound to the WebGL canvas element
  useEffect(() => {
    const dom = gl.domElement;
    const handleWheel = (e: WheelEvent) => {
      if (useGameStore.getState().screen !== 'playing') return;
      e.preventDefault();
      // Scroll up -> zoom in, scroll down -> zoom out
      const zoomStep = -Math.sign(e.deltaY) * 4.5;
      adjustCameraZoom(zoomStep);
    };

    dom.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      dom.removeEventListener('wheel', handleWheel);
    };
  }, [gl, adjustCameraZoom]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ortho = camera as THREE.OrthographicCamera;
    const targetZoom =
      screen === 'title' ? 34 : useGameStore.getState().cameraZoom;

    if (!initializedRef.current) {
      if (screen === 'title') {
        smoothTargetRef.current.set(0.5, 0.4, -0.8);
      } else {
        smoothTargetRef.current.set(playerRuntime.x, 0.8, playerRuntime.z);
      }
      ortho.zoom = targetZoom;
      ortho.updateProjectionMatrix();
      initializedRef.current = true;
    }

    if (screen === 'title') {
      // Gentle scenic architectural overview drift during Welcome Screen
      const t = clock.getElapsedTime();
      _lookTarget.set(
        -0.5 + Math.sin(t * 0.16) * 2.2,
        0.5,
        -0.4 + Math.cos(t * 0.12) * 1.4,
      );
      const damp = 1 - Math.exp(-2.2 * dt);
      smoothTargetRef.current.lerp(_lookTarget, damp);
    } else {
      // Smooth player tracking in gameplay
      _lookTarget.set(playerRuntime.x, 0.8, playerRuntime.z);
      const damp = 1 - Math.exp(-7.5 * dt);
      smoothTargetRef.current.lerp(_lookTarget, damp);
    }

    _desiredPos.set(
      smoothTargetRef.current.x + CAM_OFFSET_X,
      smoothTargetRef.current.y + CAM_OFFSET_Y,
      smoothTargetRef.current.z + CAM_OFFSET_Z,
    );
    ortho.position.copy(_desiredPos);
    ortho.lookAt(smoothTargetRef.current);

    // Smooth zoom damping
    const zoomDamp = 1 - Math.exp(-10 * dt);
    if (Math.abs(ortho.zoom - targetZoom) > 0.02) {
      ortho.zoom += (targetZoom - ortho.zoom) * zoomDamp;
      ortho.updateProjectionMatrix();
    }
  });

  return null;
}
