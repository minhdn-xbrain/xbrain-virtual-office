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
 * Smart Real-Office Exposed Matte Charcoal Ceiling (#202124):
 * - Automatically hidden in Isometric mode for clean dollhouse cutaway
 * - Visible in Third-Person & First-Person modes without roof clipping
 * - Clipped precisely to the 18m x 14m curved NW footprint
 * - Features exposed RED fire-service / sprinkler piping, dark HVAC ductwork,
 *   large rectangular luminous white ceiling light panels (A20, bright in overtime),
 *   and square white cassette AC units (A21)
 */
export function OfficeCeiling() {
  const cameraMode = useGameStore((s) => s.cameraMode);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const groupRef = useRef<THREE.Group>(null);

  const visibleByModeRef = useRef(isCeilingVisibleForCameraMode(cameraMode));
  visibleByModeRef.current = isCeilingVisibleForCameraMode(cameraMode);

  const preset = getLightingPreset(lightingMode);

  useFrame(({ camera }) => {
    const group = groupRef.current;
    if (!group) return;
    const isVisible =
      visibleByModeRef.current &&
      (!cameraRuntime.transitioning || camera.position.y < CEILING_BASE_Y + 0.12);
    group.visible = isVisible;
    if (typeof document !== 'undefined') {
      document.body.dataset.ceilingVisible = String(isVisible);
    }
  });

  // Curved matte-charcoal ceiling deck clipped cleanly to the curved NW footprint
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

    const cc = OFFICE_MAP_DATA.curvedCorner;
    const insideCeiling = (x: number, z: number, margin = 0.35) =>
      !isOutsideCurvedCorner(x, z, margin, cc);

    // 1. Dark structural ceiling ribs & exposed rectangular HVAC ventilation ductwork (#282C30)
    // Main North-South HVAC trunk along workspace spine & East wing
    ducts.push({
      pos: [0.5, CEILING_BASE_Y - 0.07, 0.0],
      scale: [0.42, 0.14, 13.2],
      color: '#2d3138',
    });
    ducts.push({
      pos: [5.5, CEILING_BASE_Y - 0.07, -1.0],
      scale: [0.38, 0.14, 11.4],
      color: '#2d3138',
    });
    // Cross branches into Z06, Z05 Pantry, and Z04 Meeting Room
    ducts.push({
      pos: [-2.25, CEILING_BASE_Y - 0.07, -3.5],
      scale: [5.2, 0.12, 0.32],
      color: '#2d3138',
    });
    ducts.push({
      pos: [-4.25, CEILING_BASE_Y - 0.07, 1.0],
      scale: [8.4, 0.12, 0.32],
      color: '#2d3138',
    });
    ducts.push({
      pos: [-4.25, CEILING_BASE_Y - 0.07, 5.0],
      scale: [8.4, 0.12, 0.32],
      color: '#2d3138',
    });

    // Subtle dark structural ceiling beams on a 3.5m grid (clipped to curve)
    for (const bx of [-5.0, -1.0, 3.0, 7.0]) {
      for (let bz = -6.0; bz <= 6.0; bz += 2.0) {
        if (!insideCeiling(bx, bz, 0.5)) continue;
        ducts.push({
          pos: [bx, CEILING_BASE_Y - 0.02, bz],
          scale: [0.14, 0.08, 2.0],
          color: '#191b1e',
        });
      }
    }

    // 2. Signature EXPOSED RED FIRE-SERVICE / SPRINKLER PIPES (#C8342E)
    // Main red header pipe running North-South along X = -0.35
    redPipes.push({
      pos: [-0.35, CEILING_BASE_Y - 0.16, 0.0],
      scale: [0.065, 0.065, 13.4],
      color: OFFICE_PALETTE.sprinklerRed,
    });
    // East-West red sprinkler branches across Z03 Workspace & Z01 Reception
    for (const rz of [-5.25, -2.5, 0.25, 3.0, 5.5]) {
      redPipes.push({
        pos: [4.2, CEILING_BASE_Y - 0.16, rz],
        scale: [8.8, 0.048, 0.048],
        color: OFFICE_PALETTE.sprinklerRed,
      });
      // Vertical sprinkler nozzle drops
      for (const sx of [1.8, 4.6, 7.2]) {
        redPipes.push({
          pos: [sx, CEILING_BASE_Y - 0.21, rz],
          scale: [0.04, 0.08, 0.04],
          color: '#a82823',
        });
      }
    }
    // Western red sprinkler branches into Z06, Z05 Pantry, and Z04 Meeting Room
    redPipes.push({
      pos: [-3.1, CEILING_BASE_Y - 0.16, -2.75],
      scale: [5.4, 0.048, 0.048],
      color: OFFICE_PALETTE.sprinklerRed,
    });
    redPipes.push({
      pos: [-4.5, CEILING_BASE_Y - 0.16, 1.25],
      scale: [8.2, 0.048, 0.048],
      color: OFFICE_PALETTE.sprinklerRed,
    });
    redPipes.push({
      pos: [-4.5, CEILING_BASE_Y - 0.16, 4.85],
      scale: [8.2, 0.048, 0.048],
      color: OFFICE_PALETTE.sprinklerRed,
    });

    // 3. Large Rectangular Luminous White Ceiling Light Panels (A20)
    const panelSpecs: Array<[number, number, number, number]> = [
      // Z03 Open Workspace (8 crisp rectangular panels aligned over the 4 desk banks)
      [2.8, -5.125, 2.2, 0.65],
      [6.4, -5.125, 2.2, 0.65],
      [2.8, -2.75, 2.2, 0.65],
      [6.4, -2.75, 2.2, 0.65],
      [2.8, -0.375, 2.2, 0.65],
      [6.4, -0.375, 2.2, 0.65],
      [2.8, 2.0, 2.2, 0.65],
      [6.4, 2.0, 2.2, 0.65],
      // Z01 Reception
      [5.25, 5.25, 2.4, 0.65],
      // Z04 Meeting Room
      [-5.25, 5.0, 2.6, 0.7],
      // Z05 Pantry
      [-5.25, 1.0, 2.4, 0.65],
      // Z06 Private Office & Lounge (inside curved boundary)
      [-4.25, -4.5, 2.0, 0.62],
      [-4.5, -2.25, 2.0, 0.62],
    ];

    for (const [lx, lz, lw, ld] of panelSpecs) {
      if (!insideCeiling(lx, lz, 0.8)) continue;
      // Slim dark aluminum suspension housing
      ducts.push({
        pos: [lx, CEILING_BASE_Y - 0.08, lz],
        scale: [lw + 0.1, 0.06, ld + 0.1],
        color: '#2c3036',
      });
      // Luminous white diffuser panel face
      lights.push({
        pos: [lx, CEILING_BASE_Y - 0.115, lz],
        scale: [lw, 0.03, ld],
        color: '#ffffff',
      });
    }

    // 4. Square Ceiling-Mounted Cassette AC Units (A21) in Z06 and Z03
    const acPositions: Array<[number, number]> = [
      [-3.5, -3.25], // Z06 Private Office / Lounge
      [4.625, -1.5], // Z03 Open Workspace center
      [-2.75, 4.75], // Z04 Meeting Room
    ];
    for (const [ax, az] of acPositions) {
      if (!insideCeiling(ax, az, 0.6)) continue;
      // Outer white cassette housing (0.85m x 0.85m)
      cassettes.push({
        pos: [ax, CEILING_BASE_Y - 0.08, az],
        scale: [0.88, 0.1, 0.88],
        color: '#ecebe7',
      });
      // Dark square intake grille
      ducts.push({
        pos: [ax, CEILING_BASE_Y - 0.135, az],
        scale: [0.48, 0.02, 0.48],
        color: '#34383e',
      });
      // 4 directional louver vents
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
      {/* Exposed Matte Charcoal Structural Ceiling Slab (#202124), clipped to curved NW boundary */}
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

      {/* Dark HVAC Ductwork & Ceiling Beams */}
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

      {/* Square White Cassette AC Units (A21) */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.cassettes}
        roughness={0.55}
        metalness={0.08}
        emissive="#2d2f33"
        emissiveIntensity={0.25}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Large Rectangular Luminous White Ceiling Panels (A20) */}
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
