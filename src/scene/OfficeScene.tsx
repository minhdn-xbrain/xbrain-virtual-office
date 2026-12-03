import { useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getGraphicsPreset } from '../engine/graphicsSettings';
import { getLightingPreset } from '../engine/lighting';
import { isSoftwareGl } from '../engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useEconomyStore } from '../store/useEconomyStore';
import { useGameStore } from '../store/useGameStore';
import { ArcadeStations } from './ArcadeStations';
import { InteractiveWorldObjects } from './InteractiveWorldObjects';
import { IsometricCameraRig } from './IsometricCameraRig';
import { LivingOfficeWorldProps } from './LivingOfficeWorldProps';
import { NpcAvatars } from './NpcAvatars';
import { OfficeCeiling } from './OfficeCeiling';
import { OfficeEnvironment } from './OfficeEnvironment';
import { OfficePets } from './OfficePets';
import { PlayerController } from './PlayerController';
import { VoxelAvatar } from './VoxelAvatar';
import { VoxelDeskDecorations } from './VoxelDeskDecorations';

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
 * Centralized dynamic lighting rig supporting Ban ngày, Hoàng hôn, and Tăng ca tối
 * with shadow frustum dynamically scaled to OFFICE_MAP_DATA dimensions.
 */
function OfficeLightingRig() {
  const lightingMode = useGameStore((s) => s.lightingMode);
  const graphicsQuality = useEconomyStore((s) => s.graphicsQuality);
  const { gl, scene } = useThree();
  const preset = getLightingPreset(lightingMode);
  const gfxPreset = getGraphicsPreset(graphicsQuality);

  const shadowHalfW = OFFICE_MAP_DATA.halfWidth + 6;
  const shadowHalfD = OFFICE_MAP_DATA.halfDepth + 6;
  const shadowsActive = !isSoftwareGl && gfxPreset.shadowsEnabled;

  useEffect(() => {
    gl.toneMappingExposure = preset.exposure;
    gl.shadowMap.enabled = shadowsActive;
    scene.background = new THREE.Color(preset.backgroundColor);
    if (typeof document !== 'undefined') {
      document.body.dataset.lightingMode = lightingMode;
      document.body.dataset.graphicsQuality = graphicsQuality;
    }
  }, [gl, scene, preset, lightingMode, shadowsActive, graphicsQuality]);

  return (
    <>
      <hemisphereLight
        args={[preset.hemiSkyColor, preset.hemiGroundColor, preset.hemiIntensity]}
      />
      <directionalLight
        position={preset.keyPosition}
        intensity={preset.keyIntensity}
        color={preset.keyColor}
        castShadow={shadowsActive}
        shadow-mapSize-width={gfxPreset.shadowMapSize || 1024}
        shadow-mapSize-height={gfxPreset.shadowMapSize || 1024}
        shadow-camera-left={-shadowHalfW}
        shadow-camera-right={shadowHalfW}
        shadow-camera-top={shadowHalfD}
        shadow-camera-bottom={-shadowHalfD}
        shadow-camera-near={2}
        shadow-camera-far={90}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />
      <directionalLight
        position={[-18, 12, -16]}
        intensity={preset.fillIntensity}
        color={preset.fillColor}
      />
      {/* Minimal interior overhead fill lights active in Sunset / Overtime across 32m x 24m floor */}
      {preset.ceilingFillIntensity > 0 && (
        <>
          <pointLight
            position={[5.5, 2.75, -4.5]}
            intensity={preset.ceilingFillIntensity * 22}
            distance={26}
            decay={2}
            color="#e9f2ff"
          />
          <pointLight
            position={[-11.0, 2.75, 1.5]}
            intensity={preset.ceilingFillIntensity * 18}
            distance={22}
            decay={2}
            color="#ffebd2"
          />
          <pointLight
            position={[6.0, 2.75, 8.0]}
            intensity={preset.ceilingFillIntensity * 16}
            distance={20}
            decay={2}
            color="#fff1dc"
          />
        </>
      )}
    </>
  );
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
  const lightingMode = useGameStore((s) => s.lightingMode);
  const graphicsQuality = useEconomyStore((s) => s.graphicsQuality);
  const bgHex = getLightingPreset(lightingMode).backgroundColor;
  const gfxPreset = getGraphicsPreset(graphicsQuality);

  return (
    <div
      data-testid="office-canvas-container"
      className="fixed inset-0 h-full w-full transition-colors duration-300"
      style={{ backgroundColor: bgHex }}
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
          dpr={isSoftwareGl ? 1 : gfxPreset.dpr}
          shadows={!isSoftwareGl && gfxPreset.shadowsEnabled}
          camera={{
            position: [22, 28, 22],
            zoom: 38,
            near: -90,
            far: 220,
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
          {/* Studio Environment Reflections */}
          <StudioEnvironmentRig />
          {isSoftwareGl && <SoftwareGlPacer />}

          {/* Three-Mode Office Lighting Rig */}
          <OfficeLightingRig />

          {/* 3D Voxel World, Interactive Objects, Avatars, Camera, Controls & Smart Ceiling */}
          <OfficeEnvironment />
          <InteractiveWorldObjects />
          <ArcadeStations />
          <VoxelDeskDecorations />
          <LivingOfficeWorldProps />
          <VoxelAvatar />
          <OfficePets />
          <NpcAvatars />
          <PlayerController />
          <IsometricCameraRig />
          <OfficeCeiling />
        </Canvas>
      )}
    </div>
  );
}
