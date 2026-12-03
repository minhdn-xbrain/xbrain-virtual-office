import { useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { UNIT_BOX_GEO } from './voxelMaterials';

export interface VoxelBoxSpec {
  pos: [number, number, number];
  scale: [number, number, number];
  rotY?: number;
  color: string;
}

interface VoxelInstancedGroupProps {
  boxes: VoxelBoxSpec[];
  roughness?: number;
  metalness?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  renderOrder?: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Renders hundreds of static voxel blocks in a single InstancedMesh draw call.
 * Explicitly disposes instance GPU buffers when unmounted or resized.
 */
export function VoxelInstancedGroup({
  boxes,
  roughness = 0.78,
  metalness = 0.04,
  castShadow = true,
  receiveShadow = true,
  emissive = '#000000',
  emissiveIntensity = 0,
  transparent = false,
  opacity = 1,
  depthWrite = true,
  renderOrder = 0,
}: VoxelInstancedGroupProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || boxes.length === 0) return;

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      _dummy.position.set(b.pos[0], b.pos[1], b.pos[2]);
      _dummy.rotation.set(0, b.rotY ?? 0, 0);
      _dummy.scale.set(b.scale[0], b.scale[1], b.scale[2]);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);

      _color.set(b.color);
      mesh.setColorAt(i, _color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
  }, [boxes]);

  useEffect(() => {
    const mesh = meshRef.current;
    return () => {
      if (mesh) {
        mesh.dispose();
      }
    };
  }, [boxes.length]);

  if (boxes.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[UNIT_BOX_GEO, undefined, boxes.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
      renderOrder={renderOrder}
    >
      <meshStandardMaterial
        color="#ffffff"
        roughness={roughness}
        metalness={metalness}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
        transparent={transparent}
        opacity={opacity}
        depthWrite={depthWrite}
      />
    </instancedMesh>
  );
}
