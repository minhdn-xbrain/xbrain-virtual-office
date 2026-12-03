import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getLightingPreset, isCeilingVisibleForCameraMode } from '../engine/lighting';
import { cameraRuntime } from '../engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useGameStore } from '../store/useGameStore';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';

export const CEILING_BASE_Y = 2.95;

/**
 * Smart modular voxel office ceiling:
 * - Built with VoxelInstancedGroup (3 instanced draw calls: panels, beams/frames, emissive LED light fixtures)
 * - Automatically hidden in Isometric mode and immediately visible in Third-Person & First-Person modes
 *   once the camera is underneath the roof plane (zero transition roof clipping)
 * - Subtle underside ambient emissive ensures architectural ceiling panels & beams read clearly when looking up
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
      (!cameraRuntime.transitioning || camera.position.y < CEILING_BASE_Y + 0.15);
    group.visible = isVisible;
    if (typeof document !== 'undefined') {
      document.body.dataset.ceilingVisible = String(isVisible);
    }
  });

  const ceilingBuckets = useMemo(() => {
    const panels: VoxelBoxSpec[] = [];
    const beams: VoxelBoxSpec[] = [];
    const lights: VoxelBoxSpec[] = [];

    const halfW = OFFICE_MAP_DATA.halfWidth; // 12
    const halfD = OFFICE_MAP_DATA.halfDepth; // 9

    // 1. Modular acoustic ceiling tiles across the 24m x 18m floorplan (2m x 2m grid)
    const tileW = 2.0;
    const tileD = 2.0;
    const cols = Math.round(OFFICE_MAP_DATA.width / tileW); // 12
    const rows = Math.round(OFFICE_MAP_DATA.depth / tileD); // 9

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const cx = -halfW + tileW * (c + 0.5);
        const cz = -halfD + tileD * (r + 0.5);
        const alt = (c + r) % 2 === 0;
        panels.push({
          pos: [cx, CEILING_BASE_Y + 0.14, cz],
          scale: [tileW - 0.08, 0.1, tileD - 0.08],
          color: alt ? '#ebe8e1' : '#dfd9ce',
        });
      }
    }

    // 2. Architectural structural ceiling beams (North-South & East-West voxel ribs)
    for (let x = -halfW; x <= halfW; x += 4.0) {
      beams.push({
        pos: [x, CEILING_BASE_Y + 0.03, 0],
        scale: [0.16, 0.14, OFFICE_MAP_DATA.depth],
        color: '#b8b0a3',
      });
    }
    for (let z = -halfD; z <= halfD; z += 3.0) {
      beams.push({
        pos: [0, CEILING_BASE_Y + 0.05, z],
        scale: [OFFICE_MAP_DATA.width, 0.1, 0.14],
        color: '#c7bfb3',
      });
    }

    // 3. Recessed voxel office LED troffer fixtures distributed evenly across all 6 zones & corridor
    const lightPositions: Array<[number, number, number, number]> = [
      // A03 Meeting Room
      [-8.2, -5.5, 2.2, 0.52],
      // A04 Coffee Corner
      [-8.2, 0.5, 1.8, 0.48],
      // A01 Reception
      [-8.0, 5.8, 2.0, 0.5],
      // Central corridor
      [-3.1, -1.5, 1.8, 0.46],
      [-3.1, 3.2, 1.8, 0.46],
      // A02 Open Workspace (4 crisp linear LED strips)
      [2.2, -5.2, 2.2, 0.52],
      [6.8, -5.2, 2.2, 0.52],
      [2.2, -1.6, 2.2, 0.52],
      [6.8, -1.6, 2.2, 0.52],
      // A06 Social Zone
      [0.2, 6.0, 2.0, 0.5],
      // A05 Manager Office
      [8.2, 6.2, 2.0, 0.5],
    ];

    for (const [lx, lz, lw, ld] of lightPositions) {
      beams.push({
        pos: [lx, CEILING_BASE_Y + 0.015, lz],
        scale: [lw + 0.14, 0.07, ld + 0.14],
        color: '#464e59',
      });
      lights.push({
        pos: [lx, CEILING_BASE_Y - 0.02, lz],
        scale: [lw, 0.04, ld],
        color: '#ffffff',
      });
    }

    return { panels, beams, lights };
  }, []);

  const panelEmissive =
    lightingMode === 'overtime'
      ? '#445775'
      : lightingMode === 'sunset'
        ? '#7d6958'
        : '#6f6c66';
  const beamEmissive =
    lightingMode === 'overtime'
      ? '#304059'
      : lightingMode === 'sunset'
        ? '#5e4f44'
        : '#54514b';

  return (
    <group ref={groupRef} name="smart-office-ceiling">
      <VoxelInstancedGroup
        boxes={ceilingBuckets.panels}
        roughness={0.88}
        metalness={0.02}
        emissive={panelEmissive}
        emissiveIntensity={lightingMode === 'overtime' ? 0.52 : 0.42}
        castShadow={false}
        receiveShadow={false}
      />
      <VoxelInstancedGroup
        boxes={ceilingBuckets.beams}
        roughness={0.72}
        metalness={0.12}
        emissive={beamEmissive}
        emissiveIntensity={lightingMode === 'overtime' ? 0.44 : 0.35}
        castShadow={false}
        receiveShadow={false}
      />
      <VoxelInstancedGroup
        boxes={ceilingBuckets.lights}
        roughness={0.18}
        metalness={0.0}
        emissive={preset.ceilingLightEmissive}
        emissiveIntensity={Math.max(0.75, preset.ceilingLightEmissiveIntensity)}
        castShadow={false}
        receiveShadow={false}
      />
    </group>
  );
}
