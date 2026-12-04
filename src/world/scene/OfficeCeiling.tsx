import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getLightingPreset, isCeilingVisibleForCameraMode } from '../engine/lighting';
import { isOutsideCurvedCorner } from '../engine/movement';
import { CORPORATE_COZY_PALETTE } from '../engine/palette';
import { cameraRuntime } from '../engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useWorldStore } from '../store/useWorldStore';
import { createOfficeFootprintShape } from './OfficeEnvironment';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import { OFFICE_PALETTE } from './voxelMaterials';

export const CEILING_BASE_Y = 3.0;

/**
 * Industrial Black Smart Ceiling dynamically sized to OFFICE_MAP_DATA (32m x 24m):
 * - Hidden in Isometric mode for clean dollhouse cutaway
 * - Visible in Third-Person & First-Person modes without roof clipping
 * - Matte black ceiling panels (#252525 / #1A1C1E), structural beams (#33363A),
 *   exposed red overhead pipes (#C83E37 / #A8302A) with dark pipe hangers & elbows,
 *   and suspended rectangular LED light trays that respond warmly to Tăng ca tối.
 * Ductwork, pipes, housings and diffusers use shared instance batches.
 */
export function OfficeCeiling() {
  const cameraMode = useWorldStore((s) => s.cameraMode);
  const lightingMode = useWorldStore((s) => s.lightingMode);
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

    const { charcoal, base, deep } = CORPORATE_COZY_PALETTE.industrialCeiling;
    const { mainRed, darkRed, hangerDark } = CORPORATE_COZY_PALETTE.ceilingPipes;

    // 1. Matte black acoustic ceiling coffer ribs & structural I-beam grid
    const beamStepX = 4.0;
    const beamStepZ = 4.0;
    for (let bx = -hw + beamStepX; bx <= hw - beamStepX; bx += beamStepX) {
      // Main web
      ducts.push({
        pos: [bx, CEILING_BASE_Y - 0.04, 0],
        scale: [0.16, 0.11, OFFICE_MAP_DATA.depth - 0.5],
        color: deep,
      });
      // Lower flange highlight
      ducts.push({
        pos: [bx, CEILING_BASE_Y - 0.095, 0],
        scale: [0.22, 0.024, OFFICE_MAP_DATA.depth - 0.5],
        color: charcoal,
      });
    }
    for (let bz = -hd + beamStepZ; bz <= hd - beamStepZ; bz += beamStepZ) {
      ducts.push({
        pos: [0, CEILING_BASE_Y - 0.04, bz],
        scale: [OFFICE_MAP_DATA.width - 0.5, 0.11, 0.16],
        color: deep,
      });
      ducts.push({
        pos: [0, CEILING_BASE_Y - 0.095, bz],
        scale: [OFFICE_MAP_DATA.width - 0.5, 0.024, 0.22],
        color: charcoal,
      });
    }

    // 2. Exposed rectangular dark HVAC ventilation trunks with flanged seam collars
    for (const trunkX of [-11.0, -5.0, 5.75]) {
      if (!insideCeiling(trunkX, 0, 0.8)) continue;
      ducts.push({
        pos: [trunkX, CEILING_BASE_Y - 0.085, 0],
        scale: [0.46, 0.14, OFFICE_MAP_DATA.depth - 1.2],
        color: charcoal,
      });
      for (let fz = -hd + 3.0; fz <= hd - 3.0; fz += 4.0) {
        ducts.push({
          pos: [trunkX, CEILING_BASE_Y - 0.085, fz],
          scale: [0.51, 0.16, 0.05],
          color: base,
        });
      }
    }
    for (const branchZ of [-8.75, -3.75, 1.25, 7.5]) {
      ducts.push({
        pos: [0, CEILING_BASE_Y - 0.085, branchZ],
        scale: [OFFICE_MAP_DATA.width - 1.6, 0.12, 0.3],
        color: charcoal,
      });
    }

    // 3. Exposed RED fire-service / sprinkler pipes (#C83E37 / #A8302A) + dark hangers & elbow joints
    const mainRiserXs = [-5.4, 5.1];
    for (const rx of mainRiserXs) {
      redPipes.push({
        pos: [rx, CEILING_BASE_Y - 0.165, 0],
        scale: [0.072, OFFICE_MAP_DATA.depth - 0.8, 0.072],
        rotX: Math.PI / 2, primitive: 'cylinder',
        color: mainRed,
      });
      // Dark pipe hangers clamping main red riser to ceiling slab
      for (let hz = -hd + 2.5; hz <= hd - 2.5; hz += 3.8) {
        ducts.push({
          pos: [rx, CEILING_BASE_Y - 0.085, hz],
          scale: [0.032, 0.15, 0.032],
          color: hangerDark,
        });
        ducts.push({
          pos: [rx, CEILING_BASE_Y - 0.165, hz],
          scale: [0.095, 0.095, 0.055],
          color: hangerDark,
        });
      }
    }

    for (let rz = -hd + 2.5; rz <= hd - 2.5; rz += 4.75) {
      // Cross branch pipe
      redPipes.push({
        pos: [0, CEILING_BASE_Y - 0.165, rz],
        scale: [0.052, OFFICE_MAP_DATA.width - 1.0, 0.052],
        rotZ: Math.PI / 2, primitive: 'cylinder',
        color: mainRed,
      });
      // Dark-red T-connection joints at main riser intersections
      for (const rx of mainRiserXs) {
        redPipes.push({
          pos: [rx, CEILING_BASE_Y - 0.165, rz],
          scale: [0.105, 0.1, 0.105],
          color: darkRed,
        });
      }
      // Sprinkler heads + dark pipe hangers along each branch
      for (let sx = -hw + 3.0; sx <= hw - 3.0; sx += 5.0) {
        if (!insideCeiling(sx, rz, 0.6)) continue;
        // Pipe coupling & downward nozzle
        redPipes.push({
          pos: [sx, CEILING_BASE_Y - 0.165, rz],
          scale: [0.078, 0.078, 0.078],
          color: darkRed,
        });
        redPipes.push({
          pos: [sx, CEILING_BASE_Y - 0.215, rz],
          scale: [0.036, 0.075, 0.036], primitive: 'cylinder',
          color: darkRed,
        });
        // Dark ceiling strap hanger nearby
        ducts.push({
          pos: [sx + 1.25, CEILING_BASE_Y - 0.09, rz],
          scale: [0.028, 0.14, 0.028],
          color: hangerDark,
        });
        ducts.push({
          pos: [sx + 1.25, CEILING_BASE_Y - 0.165, rz],
          scale: [0.045, 0.075, 0.075],
          color: hangerDark,
        });
      }
    }

    // 4. Suspended Rectangular LED Light Trays with steel suspension rods
    const lightXs = [-13.0, -8.5, -1.5, 3.75, 8.25, 12.75];
    const lightZs = [-8.75, -3.75, 1.25, 7.5];
    for (const lx of lightXs) {
      for (const lz of lightZs) {
        if (!insideCeiling(lx, lz, 1.0)) continue;
        const lw = 2.15;
        const ld = 0.56;
        const trayY = CEILING_BASE_Y - 0.145;
        // Two slim dark suspension wires connecting tray to slab
        ducts.push({
          pos: [lx - lw * 0.38, CEILING_BASE_Y - 0.075, lz],
          scale: [0.025, 0.13, 0.025],
          color: hangerDark,
        });
        ducts.push({
          pos: [lx + lw * 0.38, CEILING_BASE_Y - 0.075, lz],
          scale: [0.025, 0.13, 0.025],
          color: hangerDark,
        });
        // Matte charcoal LED tray housing + brushed inner bezel
        ducts.push({
          pos: [lx, trayY, lz],
          scale: [lw + 0.12, 0.055, ld + 0.12],
          color: charcoal,
        });
        ducts.push({
          pos: [lx, trayY - 0.022, lz],
          scale: [lw + 0.06, 0.018, ld + 0.06],
          color: deep,
        });
        // Luminous diffuser panel
        lights.push({
          pos: [lx, trayY - 0.036, lz],
          scale: [lw, 0.024, ld],
          color: '#fffcf5',
        });
      }
    }

    // 5. Recessed Square Cassette AC Units distributed across zones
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
        color: '#e5e2dc',
      });
      ducts.push({
        pos: [ax, CEILING_BASE_Y - 0.135, az],
        scale: [0.48, 0.02, 0.48],
        color: charcoal,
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
          color: deep,
        });
      }
    }

    return { ducts, redPipes, lights, cassettes };
  }, []);

  const deckEmissive =
    lightingMode === 'overtime'
      ? '#161b24'
      : lightingMode === 'sunset'
        ? '#241e1a'
        : '#1a1c1e';

  return (
    <group ref={groupRef} name="smart-office-ceiling">
      {/* Exposed Matte Industrial Black Structural Ceiling Slab (#252525) */}
      <mesh
        geometry={ceilingDeckGeo}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, CEILING_BASE_Y + 0.02, 0]}
      >
        <meshStandardMaterial
          color={OFFICE_PALETTE.ceilingCharcoal}
          roughness={0.95}
          metalness={0.04}
          emissive={deckEmissive}
          emissiveIntensity={0.42}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Dark HVAC Ductwork, Structural Beams, Pipe Hangers & LED Tray Housings */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.ducts}
        primitive="chamfer"
        material="powderCoat"
        emissive="#181a1e"
        emissiveIntensity={0.32}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Exposed Red Overhead Fire-Service / Sprinkler Piping (#C83E37 / #A8302A) */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.redPipes}
        primitive="chamfer"
        material="powderCoat"
        emissive="#4a1412"
        emissiveIntensity={0.36}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Square Cassette AC Units */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.cassettes}
        primitive="panel"
        material="mattePlastic"
        emissive="#25272b"
        emissiveIntensity={0.22}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Suspended Rectangular LED Light Tray Diffusers (warm cozy response in Tăng ca tối) */}
      <VoxelInstancedGroup
        boxes={ceilingBuckets.lights}
        primitive="panel"
        material="frostedGlass"
        emissive={preset.ceilingLightEmissive}
        emissiveIntensity={Math.max(0.85, preset.ceilingLightEmissiveIntensity)}
        castShadow={false}
        receiveShadow={false}
      />
    </group>
  );
}
