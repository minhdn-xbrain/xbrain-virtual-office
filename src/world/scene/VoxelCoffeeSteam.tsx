import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { getGraphicsPreset } from '../engine/graphicsSettings';
import { useWorldProjection } from '../store/useWorldProjection';
import { UNIT_BOX_GEO } from './voxelMaterials';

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
      m.position.set(Math.sin(t * 2.2 + i * 2.1) * 0.022, baseY + phase * 0.19, Math.cos(t * 1.9 + i * 1.7) * 0.02);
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
