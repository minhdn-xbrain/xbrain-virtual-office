import { useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { isSoftwareGl } from '../engine/playerRuntime';
import { IsometricCameraRig } from './IsometricCameraRig';
import { OfficeEnvironment } from './OfficeEnvironment';
import { PlayerController } from './PlayerController';
import { VoxelAvatar } from './VoxelAvatar';

/**
 * Generates zero-dependency procedural studio environment reflections (RoomEnvironment)
 * so metals, glass partitions, and matte surfaces render with rich physical depth.
 */
function StudioEnvironmentRig() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene]);

  return null;
}

/**
 * Software-WebGL frame pacer (SwiftShader / llvmpipe):
 * Waits for GPU command fence completion and pauses 80ms before requesting
 * the next frame so CPU-rendered WebGL never starves DOM clicks or input.
 */
function SoftwareGlPacer() {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    if (!isSoftwareGl) return;
    let alive = true;
    let timerId = 0;

    const scheduleNext = () => {
      if (!alive) return;
      const ctx = gl.getContext() as WebGL2RenderingContext;
      if (ctx && typeof ctx.fenceSync === 'function') {
        const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        ctx.flush();
        const poll = () => {
          if (!alive) {
            if (sync) ctx.deleteSync(sync);
            return;
          }
          const status = sync && ctx.getSyncParameter(sync, ctx.SYNC_STATUS);
          if (status === ctx.UNSIGNALED) {
            timerId = window.setTimeout(poll, 8);
          } else {
            if (sync) ctx.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!alive) return;
              invalidate();
              scheduleNext();
            }, 80);
          }
        };
        timerId = window.setTimeout(poll, 8);
      } else {
        timerId = window.setTimeout(() => {
          if (!alive) return;
          invalidate();
          scheduleNext();
        }, 100);
      }
    };

    invalidate();
    scheduleNext();

    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [gl, invalidate]);

  return null;
}

export function OfficeScene() {
  const [contextLost, setContextLost] = useState(false);

  return (
    <div
      data-testid="office-canvas-container"
      className="fixed inset-0 h-full w-full bg-[#dce4ec]"
    >
      {contextLost ? (
        <div className="flex h-full w-full items-center justify-center p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-slate-300 bg-white p-6 shadow-lg">
            <h2 className="text-lg font-bold text-slate-900">Đang khôi phục đồ họa 3D</h2>
            <p className="mt-2 text-sm text-slate-600">
              Kết nối WebGL tạm gián đoạn. Vui lòng tải lại trang nếu khung hình chưa tự hồi phục.
            </p>
          </div>
        </div>
      ) : (
        <Canvas
          orthographic
          frameloop={isSoftwareGl ? 'demand' : 'always'}
          dpr={isSoftwareGl ? 1 : [1, 1.5]}
          shadows={!isSoftwareGl}
          camera={{
            position: [18, 20.5, 18],
            zoom: 48,
            near: -60,
            far: 160,
          }}
          gl={{
            antialias: !isSoftwareGl,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            const canvas = gl.domElement;
            canvas.addEventListener('webglcontextlost', (ev) => {
              ev.preventDefault();
              setContextLost(true);
            });
            canvas.addEventListener('webglcontextrestored', () => {
              setContextLost(false);
            });
          }}
        >
          {/* Clean Architectural Daylight Backdrop */}
          <color attach="background" args={['#dce4ec']} />

          {/* Studio Environment Reflections */}
          <StudioEnvironmentRig />
          {isSoftwareGl && <SoftwareGlPacer />}

          {/* Warm/Cool Balanced Three-Point Daylight Rig (1 shadow caster max) */}
          <hemisphereLight args={['#dceeff', '#a3988a', 0.85]} />
          <directionalLight
            position={[14, 24, 10]}
            intensity={1.35}
            color="#fff6e6"
            castShadow={!isSoftwareGl}
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
            shadow-camera-left={-18}
            shadow-camera-right={18}
            shadow-camera-top={16}
            shadow-camera-bottom={-16}
            shadow-camera-near={2}
            shadow-camera-far={60}
            shadow-bias={-0.0005}
            shadow-normalBias={0.02}
          />
          <directionalLight position={[-12, 10, -14]} intensity={0.42} color="#cbe2fa" />

          {/* 3D Voxel World, Avatar, Camera & Controls */}
          <OfficeEnvironment />
          <VoxelAvatar />
          <PlayerController />
          <IsometricCameraRig />
        </Canvas>
      )}
    </div>
  );
}
