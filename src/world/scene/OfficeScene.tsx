import { useWorldProjection } from '../store/useWorldProjection';
import { useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getGraphicsPreset } from '../engine/graphicsSettings';
import { getLightingPreset } from '../engine/lighting';
import { isSoftwareGl, remoteHeadAnchors, remoteScreenAnchors } from '../engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useWorldStore } from '../store/useWorldStore';
import { ArcadeStations } from './ArcadeStations';
import { BuildPlacementOverlay } from './BuildPlacementOverlay';
import { InteractiveWorldObjects } from './InteractiveWorldObjects';
import { PlacedWorldObjects } from './PlacedWorldObjects';
import { ReplicatedWorldObjects } from './ReplicatedWorldObjects';
import { IsometricCameraRig } from './IsometricCameraRig';
import { LivingOfficeWorldProps } from './LivingOfficeWorldProps';
import { NpcAvatars } from './NpcAvatars';
import { OfficeCanvasBoundary } from './OfficeCanvasBoundary';
import { OfficeCeiling } from './OfficeCeiling';
import { OfficeEnvironment } from './OfficeEnvironment';
import { OfficeGraphicsStatusLayer } from './OfficeGraphicsStatusLayer';
import { OfficePets } from './OfficePets';
import { PlayerController } from './PlayerController';
import { VoxelAvatar } from './VoxelAvatar';
import { VoxelDeskDecorations } from './VoxelDeskDecorations';
import { WorldTargetingLayer } from './WorldTargetingLayer';

/**
 * Generates zero-dependency procedural studio environment reflections (RoomEnvironment)
 * so metals, glass partitions, and matte surfaces render with rich physical depth.
 */
function StudioEnvironmentRig() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const createEnvironment = () => {
      const pmrem = new THREE.PMREMGenerator(gl);
      const roomEnv = new RoomEnvironment();
      const target = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = target.texture;
      roomEnv.dispose();
      pmrem.dispose();
      return target;
    };
    let envTarget = createEnvironment();
    // A restored context cannot recover the contents of the previous GPU render target.
    const restoreEnvironment = () => {
      envTarget.dispose();
      envTarget = createEnvironment();
    };
    gl.domElement.addEventListener('webglcontextrestored', restoreEnvironment);

    return () => {
      gl.domElement.removeEventListener('webglcontextrestored', restoreEnvironment);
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
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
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
    scene.environmentIntensity = lightingMode === 'overtime' ? 0.74 : 0.68;
    if (typeof document !== 'undefined') {
      document.body.dataset.lightingMode = lightingMode;
      document.body.dataset.graphicsQuality = graphicsQuality;
    }
  }, [gl, scene, preset, lightingMode, shadowsActive, graphicsQuality]);

  return (
    <>
      <hemisphereLight args={[preset.hemiSkyColor, preset.hemiGroundColor, preset.hemiIntensity]} />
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
        shadow-normalBias={0.019}
        shadow-radius={graphicsQuality === 'high' ? 3 : 2}
      />
      <directionalLight position={[-18, 12, -16]} intensity={preset.fillIntensity} color={preset.fillColor} />
      {/* Minimal interior overhead fill lights active in Sunset / Overtime across 32m x 24m floor (strictly <= 3) */}
      {preset.ceilingFillIntensity > 0 && (
        <>
          <pointLight
            position={[5.5, 2.72, -4.5]}
            intensity={preset.ceilingFillIntensity * 22}
            distance={26}
            decay={2}
            color={lightingMode === 'overtime' ? '#eef4ff' : '#fff4e0'}
          />
          <pointLight
            position={[-11.0, 2.68, -1.0]}
            intensity={preset.ceilingFillIntensity * 22}
            distance={22}
            decay={2}
            color="#ffddb0"
          />
          <pointLight
            position={[5.0, 2.72, 8.2]}
            intensity={preset.ceilingFillIntensity * 18}
            distance={22}
            decay={2}
            color="#ffe8c8"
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
    let sync: WebGLSync | null = null;
    const ctx = gl.getContext() as WebGL2RenderingContext;

    const scheduleNext = () => {
      if (!alive || document.hidden) return;
      if (ctx && typeof ctx.fenceSync === 'function') {
        sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
        ctx.flush();
        const poll = () => {
          const status = sync && ctx.getSyncParameter(sync, ctx.SYNC_STATUS);
          if (status === ctx.UNSIGNALED) {
            timerId = window.setTimeout(poll, 8);
          } else {
            if (sync) ctx.deleteSync(sync);
            sync = null;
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

    const visibilityChanged = () => {
      window.clearTimeout(timerId);
      if (sync) ctx.deleteSync(sync);
      sync = null;
      if (document.hidden) return;
      invalidate();
      scheduleNext();
    };
    document.addEventListener('visibilitychange', visibilityChanged);
    visibilityChanged();

    return () => {
      alive = false;
      window.clearTimeout(timerId);
      if (sync) ctx.deleteSync(sync);
      document.removeEventListener('visibilitychange', visibilityChanged);
    };
  }, [gl, invalidate]);

  return null;
}

interface VoxelQaStats {
  calls: number;
  triangles: number;
  points: number;
  lines: number;
  geometries: number;
  textures: number;
  programs: number;
  hiddenObjects: string[];
  remoteActors: {
    id: string;
    position: number[];
    legX?: number;
    rightArm?: { x: number; z: number };
    head?: number[];
    nameplate?: { screenX: number; screenY: number; visible: boolean };
  }[];
}

declare global {
  interface Window {
    __VOXEL_QA_STATS__?: () => VoxelQaStats;
  }
}

/**
 * Monitors WebGL context loss/restoration with guaranteed listener cleanup on unmount,
 * and exposes read-only renderer telemetry for automated QA without polluting the UI.
 */
function SceneLifecycleAndTelemetry({ onContextLostChange }: { onContextLostChange: (lost: boolean) => void }) {
  const { gl, scene, invalidate } = useThree();

  useEffect(() => {
    const canvas = gl.domElement;
    const handleLost = (ev: Event) => {
      ev.preventDefault();
      onContextLostChange(true);
    };
    const handleRestored = () => {
      onContextLostChange(false);
      invalidate();
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);

    if (typeof window !== 'undefined') {
      window.__VOXEL_QA_STATS__ = () => ({
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        points: gl.info.render.points,
        lines: gl.info.render.lines,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? 0,
        hiddenObjects: (scene.getObjectByName('living-office-world-props')?.children ?? [])
          .filter((object) => object.name.startsWith('hidden-object-'))
          .map((object) => object.name.slice('hidden-object-'.length)),
        remoteActors: (scene.getObjectByName('remote-players-group')?.children ?? []).map((root) => {
          const id = root.name.slice('remote-player-'.length);
          const screen = remoteScreenAnchors.get(id);
          const rightArm = root.getObjectByName('avatar-right-arm')?.rotation;
          return {
            id,
            position: root.position.toArray(),
            legX: root.getObjectByName('avatar-left-leg')?.rotation.x,
            rightArm: rightArm && { x: rightArm.x, z: rightArm.z },
            head: remoteHeadAnchors.get(id)?.toArray(),
            nameplate: screen && { ...screen },
          };
        }),
      });
    }

    return () => {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      if (typeof window !== 'undefined') {
        delete window.__VOXEL_QA_STATS__;
      }
    };
  }, [gl, invalidate, onContextLostChange, scene]);

  return null;
}

export function OfficeScene() {
  const [contextLost, setContextLost] = useState(false);
  const isTitleScreen = useWorldStore((s) => s.screen === 'title');
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const bgHex = getLightingPreset(lightingMode).backgroundColor;
  const gfxPreset = getGraphicsPreset(graphicsQuality);

  return (
    <div
      data-testid="office-canvas-container"
      className="fixed inset-0 h-full w-full transition-colors duration-300"
      style={{ backgroundColor: bgHex }}
    >
      <OfficeCanvasBoundary isTitleScreen={isTitleScreen}>
        <Canvas
          orthographic
          frameloop={isSoftwareGl ? 'demand' : 'always'}
          dpr={isSoftwareGl ? 1 : gfxPreset.dpr}
          shadows={!isSoftwareGl && gfxPreset.shadowsEnabled ? 'percentage' : false}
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
          }}
        >
          {/* Studio Environment Reflections & Lifecycle */}
          <StudioEnvironmentRig />
          <SceneLifecycleAndTelemetry onContextLostChange={setContextLost} />
          {isSoftwareGl && <SoftwareGlPacer />}

          {/* Three-Mode Office Lighting Rig */}
          <OfficeLightingRig />

          {/* 3D Voxel World, Interactive Objects, Targeting Layer, Avatars, Camera, Controls & Smart Ceiling */}
          <OfficeEnvironment />
          <WorldTargetingLayer />
          <InteractiveWorldObjects />
          <ReplicatedWorldObjects />
          <PlacedWorldObjects />
          <BuildPlacementOverlay />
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
      </OfficeCanvasBoundary>
      {contextLost && !isTitleScreen && (
        <OfficeGraphicsStatusLayer>
          <div role="status">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Đang khôi phục đồ họa 3D</h2>
            <p className="mt-1 text-xs text-slate-600 md:mt-2 md:text-sm">
              WebGL tạm gián đoạn. Hãy tải lại nếu khung hình chưa hồi phục.
            </p>
          </div>
        </OfficeGraphicsStatusLayer>
      )}
    </div>
  );
}
