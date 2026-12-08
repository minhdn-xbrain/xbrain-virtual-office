import { useMemo } from 'react';
import { ARCADE_STATIONS } from '../config/arcadeStations';
import { useWorldStore } from '../store/useWorldStore';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import { SoftVoxelMesh } from './SoftVoxelMesh';

/**
 * Compact batched voxel arcade stations in Zone A06 (Snake, Tetris, Memory Cards).
 * Static cabinet shells share a single VoxelInstancedGroup; screens glow softly in Overtime mode.
 */
export function ArcadeStations() {
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const screenGlow = lightingMode === 'overtime' ? 1.45 : lightingMode === 'sunset' ? 0.95 : 0.65;

  const cabinetBoxes = useMemo(() => {
    const boxes: VoxelBoxSpec[] = [];
    for (const st of ARCADE_STATIONS) {
      const cos = Math.cos(st.rotationY);
      const sin = Math.sin(st.rotationY);
      const pushLocal = (
        lx: number,
        ly: number,
        lz: number,
        sx: number,
        sy: number,
        sz: number,
        color: string,
        finish: Pick<VoxelBoxSpec, 'primitive' | 'material' | 'detail'> = {},
      ) => {
        boxes.push({
          pos: [st.x + lx * cos + lz * sin, ly, st.z - lx * sin + lz * cos],
          scale: [sx, sy, sz],
          rotY: st.rotationY,
          color,
          ...finish,
        });
      };

      // Stepped toe-kick feet + main cabinet pedestal
      for (const z of [-0.2, 0.2]) {
        pushLocal(0, 0.04, z, 0.74, 0.08, 0.095, '#141d27', { primitive: 'chamfer' });
      }
      pushLocal(0, 0.45, 0, 0.72, 0.84, 0.56, '#1f2937', { primitive: 'bevel' });
      // Colored T-molding side panels with inner trim step
      pushLocal(-0.37, 0.76, 0, 0.052, 1.5, 0.56, st.primaryColor, { primitive: 'chamfer' });
      pushLocal(0.37, 0.76, 0, 0.052, 1.5, 0.56, st.primaryColor, { primitive: 'chamfer' });
      // Recessed coin return door + twin illuminated coin slots
      pushLocal(0, 0.34, 0.285, 0.28, 0.26, 0.024, '#2b3545', { primitive: 'chamfer', material: 'brushedMetal' });
      pushLocal(-0.055, 0.38, 0.302, 0.044, 0.056, 0.01, '#df7138', {
        primitive: 'box',
        material: 'glossyPlastic',
        detail: true,
      });
      pushLocal(0.055, 0.38, 0.302, 0.044, 0.056, 0.01, '#df7138', {
        primitive: 'box',
        material: 'glossyPlastic',
        detail: true,
      });
      pushLocal(0, 0.27, 0.301, 0.14, 0.05, 0.012, '#141a24', { primitive: 'box', detail: true });
      // Layered control deck lip + graphic deck plate
      pushLocal(0, 0.88, 0.16, 0.71, 0.1, 0.36, '#334155', { primitive: 'chamfer' });
      pushLocal(0, 0.935, 0.18, 0.64, 0.016, 0.28, '#1e2736', { primitive: 'box' });
      // Arcade joystick base, metal shaft, glossy ball top & 4 action buttons
      pushLocal(-0.18, 0.948, 0.21, 0.074, 0.014, 0.074, '#141a24', { primitive: 'chamfer' });
      pushLocal(-0.18, 0.978, 0.21, 0.02, 0.052, 0.02, '#cbd5e1', { primitive: 'box', material: 'brushedMetal' });
      pushLocal(-0.18, 1.012, 0.21, 0.052, 0.048, 0.052, '#df7138', { primitive: 'bevel', material: 'glossyPlastic' });
      pushLocal(0.06, 0.952, 0.19, 0.048, 0.024, 0.048, '#e8be58', { primitive: 'chamfer', material: 'glossyPlastic' });
      pushLocal(0.14, 0.952, 0.23, 0.048, 0.024, 0.048, '#73b7c6', { primitive: 'chamfer', material: 'glossyPlastic' });
      pushLocal(0.22, 0.952, 0.19, 0.048, 0.024, 0.048, '#7eb88c', { primitive: 'chamfer', material: 'glossyPlastic' });
      pushLocal(0.22, 0.952, 0.26, 0.036, 0.02, 0.036, '#f8fafc', {
        primitive: 'box',
        material: 'glossyPlastic',
        detail: true,
      });
      // Upper CRT housing + recessed 4-rail screen bezel frame
      pushLocal(0, 1.24, -0.04, 0.72, 0.58, 0.46, '#141c2b', { primitive: 'bevel' });
      pushLocal(0, 1.43, 0.19, 0.62, 0.042, 0.038, '#283344', { primitive: 'chamfer' });
      pushLocal(0, 1.01, 0.19, 0.62, 0.042, 0.038, '#283344', { primitive: 'chamfer' });
      pushLocal(-0.29, 1.22, 0.19, 0.042, 0.42, 0.038, '#283344', { primitive: 'chamfer' });
      pushLocal(0.29, 1.22, 0.19, 0.042, 0.42, 0.038, '#283344', { primitive: 'chamfer' });
      // Top marquee canopy hood + speaker grille slats underneath
      pushLocal(0, 1.56, 0.02, 0.76, 0.16, 0.54, st.primaryColor, { primitive: 'chamfer' });
      pushLocal(0, 1.65, 0.02, 0.72, 0.022, 0.5, '#1e293b', { primitive: 'chamfer' });
      for (const sx of [-0.18, 0, 0.18]) {
        pushLocal(sx, 1.472, 0.22, 0.12, 0.016, 0.02, '#0f172a', { primitive: 'box', detail: true });
      }
    }
    return boxes;
  }, []);

  return (
    <group name="a06-arcade-stations">
      <VoxelInstancedGroup boxes={cabinetBoxes} primitive="bevel" material="powderCoat" />

      {/* Emissive voxel screens (3 lightweight meshes total) */}
      {ARCADE_STATIONS.map((st) => {
        const cos = Math.cos(st.rotationY);
        const sin = Math.sin(st.rotationY);
        const sx = st.x + 0.195 * sin;
        const sz = st.z + 0.195 * cos;
        const mx = st.x + 0.285 * sin;
        const mz = st.z + 0.285 * cos;
        return (
          <group key={st.id}>
            <SoftVoxelMesh
              primitive="panel"
              position={[sx, 1.22, sz]}
              rotation={[0, st.rotationY, 0]}
              scale={[0.52, 0.38, 0.02]}
            >
              <meshStandardMaterial
                color={st.screenColor}
                emissive={st.screenColor}
                emissiveIntensity={screenGlow}
                roughness={0.22}
              />
            </SoftVoxelMesh>
            <SoftVoxelMesh
              primitive="panel"
              position={[mx, 1.56, mz]}
              rotation={[0, st.rotationY, 0]}
              scale={[0.58, 0.09, 0.02]}
            >
              <meshStandardMaterial
                color="#ffffff"
                emissive={st.screenColor}
                emissiveIntensity={screenGlow * 0.75}
                roughness={0.3}
              />
            </SoftVoxelMesh>
          </group>
        );
      })}
    </group>
  );
}
