import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { GraphicsQuality } from '../../kernel/types/world';
import type { VoxelBoxSpecData, VoxelMaterial, VoxelPrimitive } from '../../kernel/types/voxel';
import { areMicroDetailsVisible } from '../engine/visualLod';
import { useWorldProjection } from '../store/useWorldProjection';
import { cameraRuntime } from '../engine/playerRuntime';
import { getBatchGeometry, getSoftVoxelDepthMaterial, isSoftBox, softenInstances } from './softVoxelGeometry';
import { getSharedVoxelSurface, voxelMaterialPresets } from './voxelMaterialPresets';

export type VoxelBoxSpec = VoxelBoxSpecData;

interface VoxelInstancedGroupProps {
  boxes: readonly VoxelBoxSpec[];
  primitive?: VoxelPrimitive;
  material?: VoxelMaterial;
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
  cull?: boolean;
}

const dummy = new THREE.Object3D();
const color = new THREE.Color();
const emissiveColor = new THREE.Color();

function VoxelDetail({ quality, children }: { quality: GraphicsQuality; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.visible = areMicroDetailsVisible(quality, cameraRuntime.lodTier);
  });
  return <group ref={ref}>{children}</group>;
}

function VoxelBatch({
  boxes,
  primitive = 'box',
  material,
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
  cull = true,
  smooth,
  detail,
  quality,
}: VoxelInstancedGroupProps & { smooth: boolean; detail: boolean; quality: GraphicsQuality }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  const geometry = getBatchGeometry(primitive, smooth);
  const preset = material && voxelMaterialPresets[material];
  const shared = Boolean(material && !transparent && opacity === 1 && depthWrite && emissiveIntensity === 0);
  const appearance = useMemo(() => {
    if (material && shared) return getSharedVoxelSurface(material, primitive);
    const instanceMaterial = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: preset ? preset.roughness : roughness,
      metalness: preset ? preset.metalness : metalness,
      flatShading: preset ? preset.flatShading : !transparent,
      emissiveIntensity: 0,
      transparent,
      opacity,
      depthWrite,
    });
    if (isSoftBox(primitive)) softenInstances(instanceMaterial, primitive);
    return instanceMaterial;
  }, [material, shared, primitive, preset, roughness, metalness, transparent, opacity, depthWrite]);

  useLayoutEffect(() => {
    if (shared) return;
    // Presets change these uniforms, not the shader. Retain the private material
    // so disposing the last owner cannot evict a still-needed program.
    emissiveColor.set(emissive);
    if (appearance.emissive.equals(emissiveColor) && appearance.emissiveIntensity === emissiveIntensity) return;
    appearance.emissive.copy(emissiveColor);
    appearance.emissiveIntensity = emissiveIntensity;
    invalidate();
  }, [appearance, emissive, emissiveIntensity, invalidate, shared]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    boxes.forEach((box, index) => {
      dummy.position.set(...box.pos);
      dummy.rotation.set(box.rotX ?? 0, box.rotY ?? 0, box.rotZ ?? 0, 'YXZ');
      dummy.scale.set(...box.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, color.set(box.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [boxes, geometry, invalidate]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    return () => mesh?.dispose();
  }, [boxes.length, geometry, appearance]);
  useLayoutEffect(() => {
    if (!shared) return () => appearance.dispose();
  }, [appearance, shared]);
  const mesh = (
    <instancedMesh
      ref={ref}
      args={[geometry, appearance, boxes.length]}
      dispose={null}
      customDepthMaterial={isSoftBox(primitive) ? getSoftVoxelDepthMaterial(primitive) : undefined}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={cull && !transparent}
      renderOrder={renderOrder}
    />
  );
  return detail ? <VoxelDetail quality={quality}>{mesh}</VoxelDetail> : mesh;
}

/** Batches by compatible geometry and surface, keeping color and dimensions per instance. */
export function VoxelInstancedGroup({ boxes, primitive = 'box', material, ...props }: VoxelInstancedGroupProps) {
  const quality = useWorldProjection((state) => state.graphicsQuality);
  const detailsEnabled = quality !== 'low';
  const smooth = quality === 'high';
  const batches = useMemo(() => {
    const result = new Map<
      string,
      { primitive: VoxelPrimitive; material?: VoxelMaterial; detail: boolean; boxes: VoxelBoxSpec[] }
    >();
    for (const box of boxes) {
      const detail = box.detail === true;
      if (detail && !detailsEnabled) continue;
      const shape = box.primitive ?? primitive;
      const surface = box.material ?? material;
      const key = `${shape}|${surface ?? ''}|${detail}`;
      let batch = result.get(key);
      if (!batch) {
        batch = { primitive: shape, material: surface, detail, boxes: [] };
        result.set(key, batch);
      }
      batch.boxes.push(box);
    }
    return [...result];
  }, [boxes, primitive, material, detailsEnabled]);

  return batches.map(([key, batch]) => (
    <VoxelBatch key={key} {...props} {...batch} smooth={smooth && batch.primitive === 'soft'} quality={quality} />
  ));
}
