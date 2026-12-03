import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getLightingPreset, isCeilingVisibleForCameraMode } from '../engine/lighting';
import { isOutsideCurvedCorner } from '../engine/movement';
import { cameraRuntime } from '../engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useGameStore } from '../store/useGameStore';
import { createOfficeFootprintShape } from './OfficeEnvironment';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import { OFFICE_PALETTE } from './voxelMaterials';

export const CEILING_BASE_Y = 3.0;

/**
 * Smart Modular Voxel Ceiling dynamically sized to OFFICE_MAP_DATA (32m x 24m):
 * - Hidden in Isometric mode for clean dollhouse cutaway
 * - Visible in Third-Person & First-Person modes without roof clipping
 * - All beams, HVAC ducts, red sprinkler piping, luminous office light panels,
 *   and recessed cassette AC units are batched via VoxelInstancedGroup
 */
export function OfficeCeiling() {
  const cameraMode = useGameStore((s) => s.cameraMode);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const groupRef = useRef<THREE.Group>(null);

  const visibleByModeRef = useRef(isCeilingVisibleForCameraMode(cameraMode));
  visibleByModeRef.current = isCeilingVisibleForCameraMode(cameraMode);
  const lastCeilingVisibleRef = useRef<boolean | null>(null);

  const preset = getLightingPreset(lightingMode);

  useFrame(({ camera }) => {
    const group = groupRef.current;
    if (!group) return;
    const isVisible =
      visibleByModeRef.current &&
      (!cameraRuntime.transitioning || camera.position.y < CEILING_BASE_Y + 0.12);
    group.visible = isVisible;
    if (lastCeilingVisibleRef.current !== isVisible) {
      lastCeilingVisibleRef.current = isVisible;
      if (typeof document !== 'undefined') {
        document.body.dataset.ceilingVisible = String(isVisible);
      }
    }
  });

  // Ceiling slab clipped dynamically to OFFICE_MAP_DATA footprint
  const ceilingDeckGeo = useMemo(() => {
    const shape = createOfficeFootprintShape(0.02);
    return new THREE.ShapeGeometry(shape, 24);
  }, []);

  useEffect(() => {
    return () => {
      ceilingDeckGeo.dispose();
    };
  }, [ceilingDeckGeo]);

  const ceilingBuckets = useMemo(() => {
    const ducts: VoxelBoxSpec[] = [];
    const redPipes: VoxelBoxSpec[] = [];
    const lights: VoxelBoxSpec[] = [];
    const cassettes: VoxelBoxSpec[] = [];

    const hw = OFFICE_MAP_DATA.halfWidth;
    const hd = OFFICE_MAP_DATA.halfDepth;
    const cc = OFFICE_MAP_DATA.curvedCorner;
    const insideCeiling = (x: number, z: number, margin = 0.45) =>
      Math.abs(x) <= hw - margin &&
      Math.abs(z) <= hd - margin &&
      !isOutsideCurvedCorner(x, z, margin, cc);

    // 1. Modular structural ceiling beam grid across full WORLD_WIDTH x WORLD_DEPTH
    const beamStepX = 4.0;
    const beamStepZ = 4.0;
    for (let bx = -hw + beamStepX; bx <= hw - beamStepX; bx += beamStepX) {
      ducts.push({
        pos: [bx, CEILING_BASE_Y - 0.03, 0],
        scale: [0.16, 0.1, OFFICE_MAP_DATA.depth - 0.5],
        color: '#191b1e',
      });
    }
    for (let bz = -hd + beamStepZ; bz <= hd - beamStepZ; bz += beamStepZ) {
      ducts.push({
        pos: [0, CEILING_BASE_Y - 0.03, bz],
        scale: [OFFICE_MAP_DATA.width - 0.5, 0.1, 0.16],
        color: '#191b1e',
      });
    }

    // 2. Exposed rectangular dark HVAC ventilation trunks running across West & East wings
    for (const trunkX of [-11.0, -5.0, 5.75]) {
      if (!insideCeiling(trunkX, 0, 0.8)) continue;
      ducts.push({
        pos: [trunkX, CEILING_BASE_Y - 0.08, 0],
        scale: [0.44, 0.14, OFFICE_MAP_DATA.depth - 1.2],
        color: '#2d3138',
      });
    }
    for (const branchZ of [-8.75, -3.75, 1.25, 7.5]) {
      ducts.push({
        pos: [0, CEILING_BASE_Y - 0.08, branchZ],
        scale: [OFFICE_MAP_DATA.width - 1.6, 0.12, 0.3],
        color: '#2d3138',
      });
    }

    // 3. Exposed RED fire-service / sprinkler pipes spanning full ceiling
    redPipes.push({
      pos: [-5.4, CEILING_BASE_Y - 0.16, 0],
      scale: [0.065, 0.065, OFFICE_MAP_DATA.depth - 0.8],
      color: OFFICE_PALETTE.sprinklerRed,
    });
    for (let rz = -hd + 2.5; rz <= hd - 2.5; rz += 4.75) {
      redPipes.push({
        pos: [0, CEILING_BASE_Y - 0.16, rz],
        scale: [OFFICE_MAP_DATA.width - 1.0, 0.048, 0.048],
        color: OFFICE_PALETTE.sprinklerRed,
      });
      for (let sx = -hw + 3.0; sx <= hw - 3.0; sx += 5.0) {
        if (!insideCeiling(sx, rz, 0.6)) continue;
        redPipes.push({
          pos: [sx, CEILING_BASE_Y - 0.21, rz],
          scale: [0.04, 0.08, 0.04],
          color: '#a82823',
        });
      }
    }

    // 4. Modular Luminous White Ceiling Light Panel Array spanning full 32m x 24m ceiling
    const lightXs = [-13.0, -8.5, -1.5, 3.75, 8.25, 12.75];
    const lightZs = [-8.75, -3.75, 1.25, 7.5];
    for (const lx of lightXs) {
      for (const lz of lightZs) {
        if (!insideCeiling(lx, lz, 1.0)) continue;
        const lw = 2.1;
        const ld = 0.62;
        ducts.push({
          pos: [lx, CEILING_BASE_Y - 0.08, lz],
          scale: [lw + 0.1, 0.06, ld + 0.1],
          color: '#2c3036',
        });
        lights.push({
          pos: [lx, CEILING_BASE_Y - 0.115, lz],
          scale: [lw, 0.03, ld],
          color: '#ffffff',
        });
      }
    }

    // 5. Recessed Square White Cassette AC Units distributed across zones
    const acPositions: Array<[number, number]> = [
      [-11.0, -8.5], // A05 Manager Office
      [-11.0, -1.0], // A04 Coffee Corner
      [-11.0, 7.5], // A03 Meeting Room
      [1.125, -6.25], // A02 Workspace West-North
      [10.375, -6.25], // A02 Workspace East-North
      [5.75, -1.25], // A02 Workspace Center
      [1.0, 8.5], // A06 Social Zone
      [10.5, 8.5], // A01 Reception
    ];
    for (const [ax, az] of acPositions) {
      if (!insideCeiling(ax, az, 0.8)) continue;
      cassettes.push({
        pos: [ax, CEILING_BASE_Y - 0.08, az],
        scale: [0.88, 0.1, 0.88],
        color: '#ecebe7',
      });
      ducts.push({
        pos: [ax, CEILING_BASE_Y - 0.135, az],
        scale: [0.48, 0.02, 0.48],
        color: '#34383e',
      });
      for (const [vx, vz, sx, sz] of [
        [0, -0.34, 0.56, 0.06],
        [0, 0.34, 0.56, 0.06],
        [-0.34, 0, 0.06, 0.56],
        [0.34, 0, 0.06, 0.56],
      ] as const) {
        ducts.push({
          pos: [ax + vx, CEILING_BASE_Y - 0.135, az + vz],
          scale: [sx, 0.02, sz],
          color: '#25282c',
        });
      }
    }

    return { ducts, redPipes, lights, cassettes };
  }, []);

  const deckEmissive =
    lightingMode === 'overtime'
      ? '#161b24'
      : lightingMode === 'sunset'
        ? '#26211e'
        : '#1e2024';

  return (
    <group ref={groupRef} name="smart-office-ceiling">
      {/* Exposed Matte Charcoal Structural Ceiling Slab (#202124) */}
      <mesh
        geometry={ceilingDeckGeo}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, CEILING_BASE_Y + 0.02, 0]}
      >
        <meshStandardMaterial
          color={OFFICE_PALETTE.ceilingCharcoal}
          roughness={0.94}
          metalness={0.04}
          emissive={deckEmissive}
          emissiveIntensity={0.45}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Dark HVAC Ductwork & Modular Ceiling Beams */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.ducts}
        roughness={0.68}
        metalness={0.28}
        emissive="#1a1d22"
        emissiveIntensity={0.35}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Exposed Red Fire-Service / Sprinkler Piping */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.redPipes}
        roughness={0.42}
        metalness={0.35}
        emissive="#4a1210"
        emissiveIntensity={0.35}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Square White Cassette AC Units */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.cassettes}
        roughness={0.55}
        metalness={0.08}
        emissive="#2d2f33"
        emissiveIntensity={0.25}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Modular Luminous White Ceiling Light Panel Array */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.lights}
        roughness={0.18}
        metalness={0.0}
        emissive={preset.ceilingLightEmissive}
        emissiveIntensity={Math.max(0.85, preset.ceilingLightEmissiveIntensity)}
        castShadow={false}
        receiveShadow={false}
      />
    </group>
  );
}
