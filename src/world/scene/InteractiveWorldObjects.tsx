import { useWorldProjection } from '../store/useWorldProjection';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getGraphicsPreset } from '../engine/graphicsSettings';
import { computeChairAnimationOffset } from '../engine/interaction';
import { getLightingPreset, isDeskLampIlluminated, isMonitorActivelyGlowing } from '../engine/lighting';
import { getAmbientAnimationScale } from '../engine/visualLod';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useWorldStore } from '../store/useWorldStore';
import type { ChairData, DeskLampData, SnapSlotData } from '../types/worldTypes';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import {
  getSharedBasicMaterial,
  getSharedStandardMaterial,
  OFFICE_PALETTE,
  UNIT_BOX_GEO,
  UNIT_CIRCLE_GEO,
  UNIT_RING_GEO,
  UNIT_RING_THIN_GEO,
} from './voxelMaterials';

function pushLocalChairBox(
  target: VoxelBoxSpec[],
  chair: ChairData,
  lx: number,
  ly: number,
  lz: number,
  sx: number,
  sy: number,
  sz: number,
  color: string,
) {
  const cos = Math.cos(chair.facingYaw);
  const sin = Math.sin(chair.facingYaw);
  const wx = chair.x + lx * cos + lz * sin;
  const wz = chair.z - lx * sin + lz * cos;
  target.push({
    pos: [wx, ly, wz],
    scale: [sx, sy, sz],
    rotY: chair.facingYaw,
    color,
  });
}

/**
 * Adds a static unoccupied chair's voxel parts directly into shared InstancedMesh buckets
 * so 70+ unoccupied chairs render in just 2 draw calls with zero per-frame React/useFrame overhead.
 */
function appendStaticChairBoxes(
  chair: ChairData,
  metalBoxes: VoxelBoxSpec[],
  cushionBoxes: VoxelBoxSpec[],
) {
  if (!chair.renderMesh) return;

  if (chair.kind === 'office' || chair.kind === 'executive') {
    const isExec = chair.kind === 'executive';
    const isPaleChair = chair.color.toLowerCase() === '#c9c7c1';
    const frameCol = isPaleChair ? OFFICE_PALETTE.metalWhite : OFFICE_PALETTE.metalDark;
    const wheelCol = OFFICE_PALETTE.matteBlack;
    const trimCol = isPaleChair ? '#dad8d2' : OFFICE_PALETTE.metalSecondary;
    const headrestCol = isPaleChair ? '#dad8d2' : '#1b1f26';
    const backH = isExec ? 0.68 : 0.52;

    // 5-star caster base arms + 5 dark wheel casters
    const spokeAngles = [0, 1.2566, 2.5133, 3.7699, 5.0265];
    for (const ang of spokeAngles) {
      const cx = Math.sin(ang) * 0.22;
      const cz = Math.cos(ang) * 0.22;
      pushLocalChairBox(metalBoxes, chair, cx * 0.55, 0.068, cz * 0.55, 0.055, 0.038, 0.22, frameCol);
      pushLocalChairBox(metalBoxes, chair, cx, 0.028, cz, 0.052, 0.052, 0.052, wheelCol);
    }
    // Central swivel gas-lift shaft + brushed silver piston collar
    pushLocalChairBox(metalBoxes, chair, 0, 0.23, 0, 0.072, 0.32, 0.072, frameCol);
    pushLocalChairBox(metalBoxes, chair, 0, 0.34, 0, 0.088, 0.045, 0.088, OFFICE_PALETTE.metalSilver);
    // Backrest spine bracket + armrest support brackets
    pushLocalChairBox(metalBoxes, chair, 0, 0.48, -0.235, 0.09, 0.22, 0.045, frameCol);
    pushLocalChairBox(metalBoxes, chair, -0.24, 0.56, 0, 0.048, 0.21, 0.052, frameCol);
    pushLocalChairBox(metalBoxes, chair, 0.24, 0.56, 0, 0.048, 0.21, 0.052, frameCol);

    // Layered cushioned seat pan + contoured top pad
    pushLocalChairBox(cushionBoxes, chair, 0, 0.42, 0.02, 0.48, 0.055, 0.46, trimCol);
    pushLocalChairBox(cushionBoxes, chair, 0, 0.462, 0.02, 0.45, 0.042, 0.43, chair.color);
    // Contoured backrest + lumbar support accent
    pushLocalChairBox(cushionBoxes, chair, 0, 0.49 + backH / 2, -0.21, 0.45, backH, 0.068, chair.color);
    pushLocalChairBox(cushionBoxes, chair, 0, 0.59, -0.18, 0.38, 0.11, 0.036, trimCol);
    // Armrest pads
    pushLocalChairBox(cushionBoxes, chair, -0.24, 0.655, 0.02, 0.068, 0.042, 0.34, trimCol);
    pushLocalChairBox(cushionBoxes, chair, 0.24, 0.655, 0.02, 0.068, 0.042, 0.34, trimCol);
    if (isExec) {
      pushLocalChairBox(cushionBoxes, chair, 0, 0.49 + backH + 0.08, -0.21, 0.32, 0.14, 0.08, headrestCol);
    }
    return;
  }

  if (chair.kind === 'cafe') {
    const legCol = OFFICE_PALETTE.metalDark;
    pushLocalChairBox(metalBoxes, chair, -0.18, 0.21, -0.18, 0.048, 0.42, 0.048, legCol);
    pushLocalChairBox(metalBoxes, chair, 0.18, 0.21, -0.18, 0.048, 0.42, 0.048, legCol);
    pushLocalChairBox(metalBoxes, chair, -0.18, 0.21, 0.18, 0.048, 0.42, 0.048, legCol);
    pushLocalChairBox(metalBoxes, chair, 0.18, 0.21, 0.18, 0.048, 0.42, 0.048, legCol);
    pushLocalChairBox(metalBoxes, chair, 0, 0.16, 0, 0.34, 0.028, 0.028, legCol);
    pushLocalChairBox(cushionBoxes, chair, 0, 0.44, 0, 0.48, 0.075, 0.46, chair.color);
    pushLocalChairBox(cushionBoxes, chair, 0, 0.68, -0.2, 0.48, 0.42, 0.075, chair.color);
    return;
  }

  // Armchair
  const legCol = OFFICE_PALETTE.woodOakDark;
  pushLocalChairBox(metalBoxes, chair, -0.28, 0.1, -0.28, 0.07, 0.2, 0.07, legCol);
  pushLocalChairBox(metalBoxes, chair, 0.28, 0.1, -0.28, 0.07, 0.2, 0.07, legCol);
  pushLocalChairBox(metalBoxes, chair, -0.28, 0.1, 0.28, 0.07, 0.2, 0.07, legCol);
  pushLocalChairBox(metalBoxes, chair, 0.28, 0.1, 0.28, 0.07, 0.2, 0.07, legCol);
  pushLocalChairBox(cushionBoxes, chair, 0, 0.3, 0, 0.72, 0.2, 0.7, chair.color);
  pushLocalChairBox(cushionBoxes, chair, 0, 0.42, 0.03, 0.56, 0.07, 0.58, '#dad7d0');
  pushLocalChairBox(cushionBoxes, chair, 0, 0.64, -0.28, 0.72, 0.46, 0.16, chair.color);
  pushLocalChairBox(cushionBoxes, chair, -0.32, 0.52, 0.04, 0.12, 0.28, 0.58, chair.color);
  pushLocalChairBox(cushionBoxes, chair, 0.32, 0.52, 0.04, 0.12, 0.28, 0.58, chair.color);
}

/**
 * Lightweight voxel steam particles (3 reusable cubes, zero per-frame allocations)
 * used on placed and held hot coffee cups.
 */
export function VoxelCoffeeSteam({ baseY = 0.13 }: { baseY?: number }) {
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const density = getGraphicsPreset(graphicsQuality).particleDensity;
  const particlesRef = useRef<Array<THREE.Mesh | null>>([null, null, null]);

  useFrame(({ clock }) => {
    if (density <= 0) return;
    const t = clock.getElapsedTime();
    const refs = particlesRef.current;
    const activeCount = density >= 0.9 ? 3 : 1;
    for (let i = 0; i < 3; i++) {
      const m = refs[i];
      if (!m) continue;
      if (i >= activeCount) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      const phase = (t * 0.75 + i * 0.333) % 1;
      m.position.set(
        Math.sin(t * 2.2 + i * 2.1) * 0.022,
        baseY + phase * 0.19,
        Math.cos(t * 1.9 + i * 1.7) * 0.02,
      );
      const s = 0.028 * (1 - phase * 0.55);
      m.scale.set(s, s, s);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(phase * Math.PI) * 0.65;
    }
  });

  if (density <= 0) return null;

  return (
    <group>
      {[0, 1, 2].map((idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            particlesRef.current[idx] = el;
          }}
          geometry={UNIT_BOX_GEO}
          position={[0, baseY + idx * 0.05, 0]}
        >
          <meshBasicMaterial color="#ffffff" transparent opacity={0.45} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Anchored interactive voxel chair mounted ONLY for occupied or smoothly returning chairs:
 * - Never freely movable; stays strictly anchored to chair.x / chair.z
 * - Gently slides slightly backward (<= 0.08m) and adjusts yaw (<= ±8 deg) when occupied
 * - Returns smoothly to its exact original anchor when unoccupied
 */
function AnimatedChair({
  chair,
  isOccupied,
  index,
}: {
  chair: ChairData;
  isOccupied: boolean;
  index: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const currentSlideRef = useRef(0);
  const currentYawOffRef = useRef(0);

  const isPaleChair = chair.color.toLowerCase() === '#c9c7c1';
  const metalMat = useMemo(
    () =>
      getSharedStandardMaterial(
        isPaleChair ? OFFICE_PALETTE.metalWhite : OFFICE_PALETTE.metalDark,
        0.36,
        isPaleChair ? 0.25 : 0.65,
      ),
    [isPaleChair],
  );
  const cushionMat = useMemo(() => getSharedStandardMaterial(chair.color, 0.84, 0.04), [chair.color]);
  const trimMat = useMemo(
    () => getSharedStandardMaterial(isPaleChair ? '#dad8d2' : OFFICE_PALETTE.metalSecondary, 0.76, 0.06),
    [isPaleChair],
  );
  const wheelMat = useMemo(() => getSharedStandardMaterial(OFFICE_PALETTE.matteBlack, 0.55, 0.2), []);
  const silverMat = useMemo(() => getSharedStandardMaterial(OFFICE_PALETTE.metalSilver, 0.3, 0.7), []);
  const woodMat = useMemo(() => getSharedStandardMaterial(OFFICE_PALETTE.woodOakDark, 0.65, 0.05), []);
  const legMat = useMemo(() => getSharedStandardMaterial(OFFICE_PALETTE.metalDark, 0.42, 0.55), []);
  const headrestMat = useMemo(
    () => getSharedStandardMaterial(isPaleChair ? '#dad8d2' : '#1b1f26', 0.78, 0.05),
    [isPaleChair],
  );

  useFrame(({ clock }, rawDelta) => {
    const g = groupRef.current;
    if (!g) return;
    const dt = Math.min(rawDelta, 0.05);
    const { localBackSlide, localYawOffset } = computeChairAnimationOffset(
      isOccupied,
      clock.getElapsedTime(),
      index * 1.17,
    );

    const damp = 1 - Math.exp(-10 * dt);
    currentSlideRef.current += (localBackSlide - currentSlideRef.current) * damp;
    currentYawOffRef.current += (localYawOffset - currentYawOffRef.current) * damp;

    const sinY = Math.sin(chair.facingYaw);
    const cosY = Math.cos(chair.facingYaw);
    g.position.set(
      chair.x - sinY * currentSlideRef.current,
      0,
      chair.z - cosY * currentSlideRef.current,
    );
    g.rotation.set(0, chair.facingYaw + currentYawOffRef.current, 0);
  });

  if (!chair.renderMesh) return null;

  if (chair.kind === 'office' || chair.kind === 'executive') {
    const isExec = chair.kind === 'executive';
    const backH = isExec ? 0.68 : 0.52;
    return (
      <group ref={groupRef} position={[chair.x, 0, chair.z]} rotation={[0, chair.facingYaw, 0]}>
        {/* 5-star caster base + wheels */}
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0, 0.068, 0]} scale={[0.46, 0.038, 0.06]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0, 0.068, 0]} scale={[0.06, 0.038, 0.46]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={wheelMat} position={[0.21, 0.028, 0]} scale={[0.052, 0.052, 0.052]} />
        <mesh geometry={UNIT_BOX_GEO} material={wheelMat} position={[-0.21, 0.028, 0]} scale={[0.052, 0.052, 0.052]} />
        <mesh geometry={UNIT_BOX_GEO} material={wheelMat} position={[0, 0.028, 0.21]} scale={[0.052, 0.052, 0.052]} />
        <mesh geometry={UNIT_BOX_GEO} material={wheelMat} position={[0, 0.028, -0.21]} scale={[0.052, 0.052, 0.052]} />
        {/* Swivel cylinder + silver collar */}
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0, 0.23, 0]} scale={[0.072, 0.32, 0.072]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={silverMat} position={[0, 0.34, 0]} scale={[0.088, 0.045, 0.088]} />
        {/* Layered seat cushion */}
        <mesh geometry={UNIT_BOX_GEO} material={trimMat} position={[0, 0.42, 0.02]} scale={[0.48, 0.055, 0.46]} castShadow receiveShadow />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.462, 0.02]} scale={[0.45, 0.042, 0.43]} castShadow receiveShadow />
        {/* Backrest + lumbar support */}
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0, 0.48, -0.235]} scale={[0.09, 0.22, 0.045]} />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.49 + backH / 2, -0.21]} scale={[0.45, backH, 0.068]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={trimMat} position={[0, 0.59, -0.18]} scale={[0.38, 0.11, 0.036]} />
        {isExec && (
          <mesh geometry={UNIT_BOX_GEO} material={headrestMat} position={[0, 0.49 + backH + 0.08, -0.21]} scale={[0.32, 0.14, 0.08]} />
        )}
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[-0.24, 0.56, 0]} scale={[0.048, 0.21, 0.052]} />
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0.24, 0.56, 0]} scale={[0.048, 0.21, 0.052]} />
        <mesh geometry={UNIT_BOX_GEO} material={trimMat} position={[-0.24, 0.655, 0.02]} scale={[0.068, 0.042, 0.34]} />
        <mesh geometry={UNIT_BOX_GEO} material={trimMat} position={[0.24, 0.655, 0.02]} scale={[0.068, 0.042, 0.34]} />
      </group>
    );
  }

  if (chair.kind === 'cafe') {
    return (
      <group ref={groupRef} position={[chair.x, 0, chair.z]} rotation={[0, chair.facingYaw, 0]}>
        <mesh geometry={UNIT_BOX_GEO} material={legMat} position={[-0.18, 0.21, -0.18]} scale={[0.05, 0.42, 0.05]} />
        <mesh geometry={UNIT_BOX_GEO} material={legMat} position={[0.18, 0.21, -0.18]} scale={[0.05, 0.42, 0.05]} />
        <mesh geometry={UNIT_BOX_GEO} material={legMat} position={[-0.18, 0.21, 0.18]} scale={[0.05, 0.42, 0.05]} />
        <mesh geometry={UNIT_BOX_GEO} material={legMat} position={[0.18, 0.21, 0.18]} scale={[0.05, 0.42, 0.05]} />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.44, 0]} scale={[0.48, 0.08, 0.46]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.68, -0.2]} scale={[0.48, 0.42, 0.08]} castShadow />
      </group>
    );
  }

  // Armchair
  return (
    <group ref={groupRef} position={[chair.x, 0, chair.z]} rotation={[0, chair.facingYaw, 0]}>
      <mesh geometry={UNIT_BOX_GEO} material={woodMat} position={[-0.28, 0.1, -0.28]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={UNIT_BOX_GEO} material={woodMat} position={[0.28, 0.1, -0.28]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={UNIT_BOX_GEO} material={woodMat} position={[-0.28, 0.1, 0.28]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={UNIT_BOX_GEO} material={woodMat} position={[0.28, 0.1, 0.28]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.32, 0]} scale={[0.72, 0.24, 0.7]} castShadow />
      <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.64, -0.28]} scale={[0.72, 0.46, 0.16]} castShadow />
      <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[-0.32, 0.52, 0.04]} scale={[0.12, 0.28, 0.58]} />
      <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0.32, 0.52, 0.04]} scale={[0.12, 0.28, 0.58]} />
    </group>
  );
}

/**
 * Interactive Voxel Desk Lamp with independent toggle + overtime glow.
 */
function InteractiveDeskLamp({ lamp }: { lamp: DeskLampData }) {
  const lampEntry = useWorldStore((s) => s.deskLampStates[lamp.id]);
  const lightingMode = useWorldStore((s) => s.lightingMode);

  const isOn = isDeskLampIlluminated(
    lampEntry ? lampEntry.isOn : lamp.defaultOn,
    lightingMode,
    lampEntry ? lampEntry.manuallyToggled : false,
  );

  const brassMat = useMemo(() => getSharedStandardMaterial('#b58d52', 0.35, 0.68), []);
  const glowPoolMat = useMemo(() => getSharedBasicMaterial('#ffdca0', 0.22, true, false), []);

  return (
    <group position={[lamp.x, lamp.y, lamp.z]}>
      <mesh geometry={UNIT_BOX_GEO} material={brassMat} position={[0, 0.02, 0]} scale={[0.18, 0.04, 0.18]} />
      <mesh geometry={UNIT_BOX_GEO} material={brassMat} position={[0, 0.22, 0]} scale={[0.042, 0.38, 0.042]} />
      <mesh geometry={UNIT_BOX_GEO} material={brassMat} position={[0.04, 0.41, 0.04]} scale={[0.14, 0.036, 0.04]} />
      <mesh geometry={UNIT_BOX_GEO} position={[0.06, 0.39, 0.06]} scale={[0.2, 0.11, 0.2]}>
        <meshStandardMaterial
          color={isOn ? '#fff2d0' : '#cfc9bc'}
          roughness={0.35}
          emissive={isOn ? '#ffca6e' : '#000000'}
          emissiveIntensity={isOn ? (lightingMode === 'overtime' ? 1.55 : 0.9) : 0}
        />
      </mesh>
      {isOn && lightingMode === 'overtime' && (
        <mesh
          geometry={UNIT_CIRCLE_GEO}
          material={glowPoolMat}
          position={[0.06, 0.008, 0.06]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[0.42, 0.42, 1]}
        />
      )}
    </group>
  );
}

/**
 * Snap-slot rendered world items (open laptop with glowing screen or steaming coffee cup)
 * plus a subtle placement indicator when player is carrying a compatible item nearby.
 */
function SnapSlotItemMesh({ slot }: { slot: SnapSlotData }) {
  const currentItem = useWorldStore((s) => s.snapSlotStates[slot.slotId]?.currentItem ?? null);
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const isTargetedForPlace = useWorldStore(
    (s) =>
      s.heldItem !== null &&
      (s.activeInteraction?.type === 'PlaceLaptop' ||
        s.activeInteraction?.type === 'PlaceCoffee') &&
      s.activeInteraction.targetId === slot.slotId,
  );

  const preset = getLightingPreset(lightingMode);

  const laptopBodyMat = useMemo(
    () => getSharedStandardMaterial(OFFICE_PALETTE.laptopBody, 0.34, 0.6),
    [],
  );
  const laptopHingeMat = useMemo(
    () => getSharedStandardMaterial(OFFICE_PALETTE.metalSilver, 0.28, 0.72),
    [],
  );
  const keyboardMat = useMemo(() => getSharedStandardMaterial('#1d2229', 0.6, 0.05), []);
  const keyAccentMat = useMemo(() => getSharedStandardMaterial(OFFICE_PALETTE.burntOrange, 0.55, 0.05), []);
  const touchpadMat = useMemo(() => getSharedStandardMaterial('#4b535e', 0.45, 0.25), []);
  const cupMat = useMemo(() => getSharedStandardMaterial('#f7f3eb', 0.45, 0.05), []);
  const coffeeMat = useMemo(() => getSharedStandardMaterial('#4a2c18', 0.3, 0.05), []);
  const sleeveMat = useMemo(() => getSharedStandardMaterial('#c87941', 0.78, 0.02), []);
  const placeRingMat = useMemo(() => getSharedBasicMaterial('#10b981', 0.85, true, false), []);

  return (
    <group
      position={[slot.position.x, slot.position.y, slot.position.z]}
      rotation={[0, slot.rotationY, 0]}
    >
      {currentItem === 'laptop' && (
        <group name={`placed-laptop-${slot.slotId}`}>
          {/* Layered chassis base + metallic hinge bar */}
          <mesh geometry={UNIT_BOX_GEO} material={laptopBodyMat} position={[0, 0.018, 0]} scale={[0.44, 0.032, 0.31]} castShadow />
          <mesh geometry={UNIT_BOX_GEO} material={laptopHingeMat} position={[0, 0.036, -0.132]} scale={[0.32, 0.018, 0.024]} />
          {/* Distinct keycap deck + orange Esc accent + glass touchpad */}
          <mesh geometry={UNIT_BOX_GEO} material={keyboardMat} position={[0, 0.037, -0.01]} scale={[0.36, 0.008, 0.16]} />
          <mesh geometry={UNIT_BOX_GEO} material={keyAccentMat} position={[-0.162, 0.04, -0.072]} scale={[0.024, 0.008, 0.022]} />
          <mesh geometry={UNIT_BOX_GEO} material={touchpadMat} position={[0, 0.036, 0.105]} scale={[0.11, 0.006, 0.06]} />
          {/* Multi-layer lid + glowing display */}
          <mesh geometry={UNIT_BOX_GEO} material={laptopBodyMat} position={[0, 0.16, -0.14]} scale={[0.44, 0.26, 0.03]} castShadow />
          <mesh geometry={UNIT_BOX_GEO} material={laptopHingeMat} position={[0, 0.16, -0.157]} scale={[0.075, 0.05, 0.006]} />
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.16, -0.12]} scale={[0.38, 0.21, 0.015]}>
            <meshStandardMaterial
              color="#66a6e0"
              roughness={0.2}
              emissive={preset.screenEmissiveColor}
              emissiveIntensity={preset.screenActiveIntensity}
            />
          </mesh>
        </group>
      )}

      {currentItem === 'coffee' && (
        <group name={`placed-coffee-${slot.slotId}`}>
          <mesh geometry={UNIT_BOX_GEO} material={cupMat} position={[0, 0.065, 0]} scale={[0.1, 0.13, 0.1]} castShadow />
          <mesh geometry={UNIT_BOX_GEO} material={sleeveMat} position={[0, 0.06, 0]} scale={[0.106, 0.05, 0.106]} />
          <mesh geometry={UNIT_BOX_GEO} material={coffeeMat} position={[0, 0.128, 0]} scale={[0.082, 0.012, 0.082]} />
          <mesh geometry={UNIT_BOX_GEO} material={cupMat} position={[0.062, 0.065, 0]} scale={[0.03, 0.065, 0.025]} />
          <VoxelCoffeeSteam baseY={0.145} />
        </group>
      )}

      {isTargetedForPlace && (
        <mesh
          geometry={UNIT_RING_THIN_GEO}
          material={placeRingMat}
          position={[0, 0.014, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[0.24, 0.24, 1]}
        />
      )}
    </group>
  );
}

/**
 * Active workstation monitor glow overlay for workstations where an avatar is actively seated.
 * Supports both desktop monitors (A02 50-desk pods) and executive laptop desks (A05).
 */
function ActiveWorkstationMonitors() {
  const occupiedChairs = useWorldStore((s) => s.occupiedChairs);
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const preset = getLightingPreset(lightingMode);

  const chairById = useMemo(
    () => new Map(OFFICE_MAP_DATA.chairs.map((c) => [c.id, c])),
    [],
  );
  const deskById = useMemo(
    () => new Map(OFFICE_MAP_DATA.desks.map((d) => [d.id, d])),
    [],
  );

  const glowingScreens = useMemo(() => {
    const items: Array<{
      key: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      scale: [number, number, number];
    }> = [];

    if (!isMonitorActivelyGlowing(true, lightingMode)) return items;

    for (const chairId of Object.keys(occupiedChairs)) {
      const chair = chairById.get(chairId);
      if (!chair?.workstationDeskId) continue;
      const desk = deskById.get(chair.workstationDeskId);
      if (!desk || desk.interactiveLaptopSlotId) continue;

      const topY = desk.isExecutive ? 0.76 : 0.75;
      const rotY = desk.rotationY ?? 0;

      if (desk.hasMonitor && !desk.isExecutive) {
        const cos = Math.cos(rotY);
        const sin = Math.sin(rotY);
        const lz = -0.142;
        items.push({
          key: `${desk.id}-mon-${chairId}`,
          x: desk.x + lz * sin,
          y: topY + 0.28,
          z: desk.z + lz * cos,
          yaw: rotY,
          scale: [0.5, 0.26, 0.016],
        });
      } else if (desk.hasLaptop) {
        const offsets =
          desk.laptopOffsets && desk.laptopOffsets.length > 0
            ? desk.laptopOffsets
            : [{ x: 0, z: 0.08, facingYaw: 0 }];
        const slotIdx = chair.workstationSlotIndex ?? 0;
        const off = offsets[slotIdx] ?? offsets[0];
        const lyaw = rotY + off.facingYaw;
        const cos = Math.cos(lyaw);
        const sin = Math.sin(lyaw);
        const lz = -0.098;
        items.push({
          key: `${desk.id}-lap-${slotIdx}-${chairId}`,
          x: desk.x + off.x + lz * sin,
          y: topY + 0.14,
          z: desk.z + off.z + lz * cos,
          yaw: lyaw,
          scale: [0.335, 0.19, 0.016],
        });
      }
    }
    return items;
  }, [occupiedChairs, lightingMode, chairById, deskById]);

  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const shimmerMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#7cb8f0',
        emissive: '#4da2eb',
        emissiveIntensity: preset.screenActiveIntensity + 0.25,
        roughness: 0.2,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      shimmerMat.dispose();
    };
  }, [shimmerMat]);

  const baseIntensity = preset.screenActiveIntensity + 0.25;
  const shimmerScaleRef = useRef(1);
  shimmerScaleRef.current = getAmbientAnimationScale(graphicsQuality, 'screen');

  useFrame(({ clock }) => {
    const scale = shimmerScaleRef.current;
    const pulse = scale > 0 ? Math.sin(clock.getElapsedTime() * 2.4) * 0.09 * scale : 0;
    shimmerMat.emissiveIntensity = baseIntensity + pulse;
  });

  return (
    <group name="active-workstation-glow">
      {glowingScreens.map((scr) => (
        <mesh
          key={scr.key}
          geometry={UNIT_BOX_GEO}
          material={shimmerMat}
          position={[scr.x, scr.y, scr.z]}
          rotation={[0, scr.yaw, 0]}
          scale={scr.scale}
        />
      ))}
    </group>
  );
}

/**
 * First-Person camera-attached held item viewmodel so held Laptop or Coffee Cup
 * remains clearly visible when the local avatar body is hidden in First-Person mode.
 */
function FirstPersonHeldItemViewmodel() {
  const screen = useWorldStore((s) => s.screen);
  const cameraMode = useWorldStore((s) => s.cameraMode);
  const heldItem = useWorldStore((s) => s.heldItem);
  const { camera } = useThree();

  const viewRef = useRef<THREE.Group>(null);
  const _offset = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    const g = viewRef.current;
    if (!g || screen !== 'playing' || cameraMode !== 'firstPerson' || !heldItem) {
      if (g) g.visible = false;
      return;
    }

    g.visible = true;
    const t = clock.getElapsedTime();
    const bobY = Math.sin(t * 2.6) * 0.006;

    _offset.set(0.28, -0.24 + bobY, -0.48).applyQuaternion(camera.quaternion);
    g.position.copy(camera.position).add(_offset);
    g.quaternion.copy(camera.quaternion);
  });

  if (screen !== 'playing' || cameraMode !== 'firstPerson' || !heldItem) {
    return null;
  }

  return (
    <group ref={viewRef} name="fp-held-item-viewmodel">
      {heldItem === 'laptop' && (
        <group rotation={[0.22, -0.35, 0.08]}>
          {/* Multi-layer folded clamshell + hinge bar + brushed silver badge */}
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.008, 0]} scale={[0.32, 0.018, 0.22]}>
            <meshStandardMaterial color={OFFICE_PALETTE.metalSecondary} roughness={0.4} metalness={0.55} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.01, 0]} scale={[0.32, 0.02, 0.22]}>
            <meshStandardMaterial color={OFFICE_PALETTE.laptopBody} roughness={0.35} metalness={0.55} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.002, -0.106]} scale={[0.24, 0.026, 0.016]}>
            <meshStandardMaterial color={OFFICE_PALETTE.metalSilver} roughness={0.25} metalness={0.75} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.022, 0]} scale={[0.07, 0.005, 0.05]}>
            <meshStandardMaterial color="#cfd7e0" roughness={0.25} metalness={0.7} />
          </mesh>
        </group>
      )}
      {heldItem === 'coffee' && (
        <group rotation={[0.06, -0.15, 0]}>
          <mesh geometry={UNIT_BOX_GEO} scale={[0.09, 0.125, 0.09]}>
            <meshStandardMaterial color="#f7f3eb" roughness={0.45} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.005, 0]} scale={[0.096, 0.046, 0.096]}>
            <meshStandardMaterial color="#c87941" roughness={0.78} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.065, 0]} scale={[0.074, 0.01, 0.074]}>
            <meshStandardMaterial color="#4a2c18" roughness={0.3} />
          </mesh>
          <VoxelCoffeeSteam baseY={0.078} />
        </group>
      )}
    </group>
  );
}

/**
 * Subtle pulsing floor highlight beneath the current contextual E-key target.
 */
function ContextualTargetHighlight() {
  const activeInteraction = useWorldStore((s) => s.activeInteraction);
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (ringRef.current) {
      const s = 0.48 * (1 + Math.sin(clock.getElapsedTime() * 4.2) * 0.06);
      ringRef.current.scale.set(s, s, 1);
    }
  });

  if (
    !activeInteraction ||
    activeInteraction.type === 'StandFromChair' ||
    activeInteraction.worldX === undefined ||
    activeInteraction.worldZ === undefined
  ) {
    return null;
  }

  const ringColor =
    activeInteraction.type === 'SitOnChair'
      ? '#3b82f6'
      : activeInteraction.type === 'PlaceLaptop' || activeInteraction.type === 'PlaceCoffee'
        ? '#10b981'
        : '#f59e0b';
  const ringMat = getSharedBasicMaterial(ringColor, 0.78, true, false);

  return (
    <mesh
      ref={ringRef}
      geometry={UNIT_RING_GEO}
      material={ringMat}
      position={[activeInteraction.worldX, 0.045, activeInteraction.worldZ]}
      rotation={[-Math.PI / 2, 0, 0]}
      scale={[0.48, 0.48, 1]}
    />
  );
}

/**
 * Subtle pulsing indicator LEDs + rising espresso steam on the Coffee Machine in A04.
 * Zero per-frame allocations, scaled cleanly by GraphicsQuality ambientAnimationLevel.
 */
function CoffeeMachineIndicator() {
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const baseIntensity = lightingMode === 'overtime' ? 1.8 : 0.75;
  const cmAnchor = useMemo(
    () => OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'coffee-machine'),
    [],
  );

  const greenMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const amberMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ledScaleRef = useRef(1);
  ledScaleRef.current = getAmbientAnimationScale(graphicsQuality, 'led');

  useFrame(({ clock }) => {
    const scale = ledScaleRef.current;
    const t = clock.getElapsedTime();
    if (greenMatRef.current) {
      greenMatRef.current.emissiveIntensity =
        baseIntensity * (0.82 + (scale > 0 ? Math.sin(t * 2.2) * 0.22 * scale : 0));
    }
    if (amberMatRef.current) {
      amberMatRef.current.emissiveIntensity =
        baseIntensity * (0.7 + (scale > 0 ? Math.sin(t * 3.8 + 1.2) * 0.35 * scale : 0));
    }
  });

  if (!cmAnchor) return null;

  return (
    <group position={[cmAnchor.x, 1.22, cmAnchor.z + 0.04]}>
      <mesh geometry={UNIT_BOX_GEO} position={[-0.08, 0.02, 0]} scale={[0.032, 0.032, 0.018]}>
        <meshStandardMaterial
          ref={greenMatRef}
          color="#34d399"
          emissive="#10b981"
          emissiveIntensity={baseIntensity}
        />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[-0.02, 0.02, 0]} scale={[0.032, 0.032, 0.018]}>
        <meshStandardMaterial
          ref={amberMatRef}
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={baseIntensity}
        />
      </mesh>
      {/* Ambient espresso steam drifting gently above the dual brew spout */}
      <group position={[0, -0.14, 0.04]}>
        <VoxelCoffeeSteam baseY={0.05} />
      </group>
    </group>
  );
}

/**
 * Lightweight blinking status LEDs on the A02 Multifunction Printer (zero allocations).
 */
function PrinterStatusIndicator() {
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const printer = useMemo(
    () => OFFICE_MAP_DATA.props.find((p) => p.kind === 'printer'),
    [],
  );

  const readyLedRef = useRef<THREE.MeshStandardMaterial>(null);
  const activityLedRef = useRef<THREE.MeshStandardMaterial>(null);
  const ledScaleRef = useRef(1);
  ledScaleRef.current = getAmbientAnimationScale(graphicsQuality, 'led');
  const baseIntensity = lightingMode === 'overtime' ? 1.7 : 0.85;

  useFrame(({ clock }) => {
    const scale = ledScaleRef.current;
    const t = clock.getElapsedTime();
    if (readyLedRef.current) {
      readyLedRef.current.emissiveIntensity = baseIntensity * (0.85 + Math.sin(t * 1.6) * 0.15 * scale);
    }
    if (activityLedRef.current) {
      // Periodic gentle activity blink pulse
      const blink = scale > 0 && Math.sin(t * 4.6) > 0.45 ? 1.15 : 0.25;
      activityLedRef.current.emissiveIntensity = baseIntensity * blink;
    }
  });

  if (!printer) return null;
  const w = printer.width ?? 0.875;
  const d = printer.depth ?? 0.75;

  return (
    <group position={[printer.x + w * 0.34, 0.905, printer.z + d * 0.488]}>
      <mesh geometry={UNIT_BOX_GEO} position={[-0.02, 0, 0]} scale={[0.018, 0.018, 0.014]}>
        <meshStandardMaterial
          ref={readyLedRef}
          color="#34d399"
          emissive="#10b981"
          emissiveIntensity={baseIntensity}
        />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0.018, 0, 0]} scale={[0.018, 0.018, 0.014]}>
        <meshStandardMaterial
          ref={activityLedRef}
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={baseIntensity * 0.4}
        />
      </mesh>
    </group>
  );
}

export function InteractiveWorldObjects() {
  const occupiedChairs = useWorldStore((s) => s.occupiedChairs);
  const [returningChairIds, setReturningChairIds] = useState<string[]>([]);
  const prevOccupiedRef = useRef<Set<string>>(new Set());
  const returnTimersRef = useRef<Map<string, number>>(new Map());

  // Track each vacated chair with its own independent 550ms timeout so concurrent
  // occupancy changes never cancel an in-flight timer and strand returning chairs.
  useEffect(() => {
    const currentSet = new Set(Object.keys(occupiedChairs));
    const timers = returnTimersRef.current;

    // If a returning chair gets re-occupied, cancel its return timeout immediately
    for (const id of currentSet) {
      const existing = timers.get(id);
      if (existing !== undefined) {
        window.clearTimeout(existing);
        timers.delete(id);
        setReturningChairIds((prev) => prev.filter((item) => item !== id));
      }
    }

    const newlyVacated: string[] = [];
    for (const prevId of prevOccupiedRef.current) {
      if (!currentSet.has(prevId)) {
        newlyVacated.push(prevId);
      }
    }
    prevOccupiedRef.current = currentSet;

    if (newlyVacated.length === 0) return;

    setReturningChairIds((prev) => Array.from(new Set([...prev, ...newlyVacated])));
    for (const chairId of newlyVacated) {
      const oldTimer = timers.get(chairId);
      if (oldTimer !== undefined) {
        window.clearTimeout(oldTimer);
      }
      const timerId = window.setTimeout(() => {
        timers.delete(chairId);
        setReturningChairIds((prev) => prev.filter((id) => id !== chairId));
      }, 550);
      timers.set(chairId, timerId);
    }
  }, [occupiedChairs]);

  useEffect(() => {
    const timers = returnTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  // Active chairs (typically 1-5) use AnimatedChair; all other 70+ chairs render in 2 InstancedMesh batches!
  const activeChairIdSet = useMemo(() => {
    const s = new Set<string>(Object.keys(occupiedChairs));
    for (const id of returningChairIds) s.add(id);
    return s;
  }, [occupiedChairs, returningChairIds]);

  const { staticChairMetal, staticChairCushion, activeChairs } = useMemo(() => {
    const metalBoxes: VoxelBoxSpec[] = [];
    const cushionBoxes: VoxelBoxSpec[] = [];
    const animatedList: Array<{ chair: ChairData; idx: number }> = [];

    for (let i = 0; i < OFFICE_MAP_DATA.chairs.length; i += 1) {
      const chair = OFFICE_MAP_DATA.chairs[i];
      if (!chair.renderMesh) continue;
      if (activeChairIdSet.has(chair.id)) {
        animatedList.push({ chair, idx: i });
      } else {
        appendStaticChairBoxes(chair, metalBoxes, cushionBoxes);
      }
    }
    return {
      staticChairMetal: metalBoxes,
      staticChairCushion: cushionBoxes,
      activeChairs: animatedList,
    };
  }, [activeChairIdSet]);

  return (
    <group name="interactive-world-objects">
      {/* Static unoccupied chairs batched into 2 InstancedMesh draw calls for high FPS with 81 seats */}
      <VoxelInstancedGroup boxes={staticChairMetal} roughness={0.38} metalness={0.58} />
      <VoxelInstancedGroup boxes={staticChairCushion} roughness={0.84} metalness={0.04} />

      {/* Occupied / smoothly returning chairs only (bounded <=0.08m slide & <=±8° swivel) */}
      {activeChairs.map(({ chair, idx }) => (
        <AnimatedChair
          key={chair.id}
          chair={chair}
          isOccupied={Boolean(occupiedChairs[chair.id])}
          index={idx}
        />
      ))}

      {/* Interactive toggleable Desk Lamps */}
      {OFFICE_MAP_DATA.deskLamps.map((lamp) => (
        <InteractiveDeskLamp key={lamp.id} lamp={lamp} />
      ))}

      {/* Generic Snap-to-Slot World Items (Laptop & Coffee Cup) */}
      {OFFICE_MAP_DATA.snapSlots.map((slot) => (
        <SnapSlotItemMesh key={slot.slotId} slot={slot} />
      ))}

      {/* Active workstation screen glow */}
      <ActiveWorkstationMonitors />

      {/* Subtle Coffee Machine LED indicators & espresso steam */}
      <CoffeeMachineIndicator />

      {/* Subtle A02 Printer blinking status LEDs */}
      <PrinterStatusIndicator />

      {/* First-Person Held Item Viewmodel */}
      <FirstPersonHeldItemViewmodel />

      {/* Active Contextual Target Ring */}
      <ContextualTargetHighlight />
    </group>
  );
}
