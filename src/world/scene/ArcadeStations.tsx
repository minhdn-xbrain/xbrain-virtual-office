import { useMemo } from 'react';
import { ARCADE_STATIONS } from '../config/arcadeStations';
import { useWorldStore } from '../store/useWorldStore';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import { UNIT_BOX_GEO } from './voxelMaterials';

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
      ) => {
        boxes.push({
          pos: [st.x + lx * cos + lz * sin, ly, st.z - lx * sin + lz * cos],
          scale: [sx, sy, sz],
          rotY: st.rotationY,
          color,
        });
      };

      // Base pedestal
      pushLocal(0, 0.44, 0, 0.72, 0.88, 0.56, '#1e293b');
      // Colored side accents
      pushLocal(-0.37, 0.75, 0, 0.05, 1.48, 0.54, st.primaryColor);
      pushLocal(0.37, 0.75, 0, 0.05, 1.48, 0.54, st.primaryColor);
      // Control deck lip (facing front +Z in local space)
      pushLocal(0, 0.88, 0.16, 0.7, 0.1, 0.36, '#334155');
      // Joystick & arcade buttons
      pushLocal(-0.18, 0.96, 0.22, 0.05, 0.09, 0.05, '#ef4444');
      pushLocal(0.08, 0.94, 0.22, 0.06, 0.04, 0.06, '#facc15');
      pushLocal(0.2, 0.94, 0.22, 0.06, 0.04, 0.06, '#38bdf8');
      // Upper CRT housing + top marquee hood
      pushLocal(0, 1.24, -0.04, 0.72, 0.58, 0.46, '#0f172a');
      pushLocal(0, 1.56, 0.02, 0.74, 0.16, 0.52, st.primaryColor);
    }
    return boxes;
  }, []);

  return (
    <group name="a06-arcade-stations">
      <VoxelInstancedGroup boxes={cabinetBoxes} roughness={0.62} metalness={0.14} />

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
            <mesh
              geometry={UNIT_BOX_GEO}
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
            </mesh>
            <mesh
              geometry={UNIT_BOX_GEO}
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
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
