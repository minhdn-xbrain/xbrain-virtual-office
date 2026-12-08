import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { VoxelPrimitive } from '../../kernel/types/voxel';
import { UNIT_BOX_GEO } from './voxelMaterials';

const edgeRatios = { chamfer: 0.028, bevel: 0.052, panel: 0.072, soft: 0.105 } as const;
type SoftBox = keyof typeof edgeRatios;

export function isSoftBox(primitive: VoxelPrimitive): primitive is SoftBox {
  return Object.hasOwn(edgeRatios, primitive);
}

type Dimensions = readonly [number, number, number];
type Corner = [number, number, number];

/** Six main faces, twelve bevel strips and eight corner facets. */
function chamferBox(size: Dimensions = [1, 1, 1], radius = 0.12) {
  const positions: number[] = [];
  const normals: number[] = [];
  const offsets: number[] = [];
  const indices: number[] = [];
  const point = (side: Corner, axis: number): THREE.Vector3 =>
    new THREE.Vector3(
      side[0] * (size[0] / 2 - (axis === 0 ? 0 : radius)),
      side[1] * (size[1] / 2 - (axis === 1 ? 0 : radius)),
      side[2] * (size[2] / 2 - (axis === 2 ? 0 : radius)),
    );
  const face = (vertices: [Corner, number][]) => {
    const points = vertices.map(([side, axis]) => point(side, axis));
    const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
    if (normal.dot(points[0]) < 0) {
      points.reverse();
      vertices.reverse();
      normal.negate();
    }
    const start = positions.length / 3;
    points.forEach((p, index) => {
      positions.push(p.x, p.y, p.z);
      normals.push(normal.x, normal.y, normal.z);
      const [side, axis] = vertices[index];
      offsets.push(axis === 0 ? side[0] : 0, axis === 1 ? side[1] : 0, axis === 2 ? side[2] : 0);
    });
    for (let i = 1; i < points.length - 1; i++) indices.push(start, start + i, start + i + 1);
  };
  const signs = [-1, 1];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    for (const side of signs) {
      face(
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([sb, sc]) => {
          const corner: Corner = [0, 0, 0];
          corner[a] = side;
          corner[b] = sb;
          corner[c] = sc;
          return [corner, a];
        }),
      );
      for (const otherSide of signs) {
        const edgeStart: Corner = [0, 0, 0];
        edgeStart[a] = side;
        edgeStart[b] = otherSide;
        edgeStart[c] = -1;
        const edgeEnd: Corner = [...edgeStart];
        edgeEnd[c] = 1;
        face([
          [edgeStart, a],
          [edgeStart, b],
          [edgeEnd, b],
          [edgeEnd, a],
        ]);
      }
    }
  }
  for (const x of signs)
    for (const y of signs)
      for (const z of signs) {
        const corner: Corner = [x, y, z];
        face([
          [corner, 0],
          [corner, 1],
          [corner, 2],
        ]);
      }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('voxelOffset', new THREE.Float32BufferAttribute(offsets, 3));
  geometry.setIndex(indices);
  return geometry;
}

function roundBox(segments: number, radius: number, size: readonly number[] = [1, 1, 1]) {
  const recipe = new RoundedBoxGeometry(size[0], size[1], size[2], segments, radius);
  const geometry = mergeVertices(recipe);
  recipe.dispose();
  geometry.setAttribute('voxelOffset', geometry.getAttribute('normal'));
  return geometry;
}

const facetedBox = chamferBox();
const smoothBox = roundBox(1, 0.11);
const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const cone = new THREE.CylinderGeometry(0.12, 0.5, 1, 6);

export function getBatchGeometry(primitive: VoxelPrimitive, smooth: boolean) {
  if (primitive === 'box') return UNIT_BOX_GEO;
  if (primitive === 'cylinder') return cylinder;
  if (primitive === 'cone') return cone;
  return smooth ? smoothBox : facetedBox;
}

// Measure the instance before rounding so long rails and thin panels have a
// constant-size edge on all three axes. The same transform is used in shadows.
export function softenInstances(material: THREE.Material, primitive: SoftBox) {
  material.customProgramCacheKey = () => `soft-voxel:${primitive}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `
      #include <common>
      attribute vec3 voxelOffset;
      vec3 voxelDimensions() {
        return vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      }
    `,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `
      #include <beginnormal_vertex>
      objectNormal *= voxelDimensions();
    `,
      )
      .replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 dimensions = voxelDimensions();
      float shortest = min(dimensions.x, min(dimensions.y, dimensions.z));
      float longest = max(dimensions.x, max(dimensions.y, dimensions.z));
      float middle = dimensions.x + dimensions.y + dimensions.z - shortest - longest;
      float edge = min(shortest * 0.38, middle * ${edgeRatios[primitive].toFixed(3)});
      transformed = sign(position) * 0.5 + (voxelOffset - sign(position)) * edge / dimensions;
    `,
      );
  };
  return material;
}

const shadowMaterials = new Map<SoftBox, THREE.MeshDepthMaterial>();
export function getSoftVoxelDepthMaterial(primitive: SoftBox) {
  let material = shadowMaterials.get(primitive);
  if (!material) {
    material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    softenInstances(material, primitive);
    shadowMaterials.set(primitive, material);
  }
  return material;
}

// Individual rig and interaction meshes have a small, fixed recipe set.
const meshGeometries = new Map<string, THREE.BufferGeometry>();
const MAX_MESH_RECIPES = 256;
export function getSoftMeshGeometry(
  size: readonly [number, number, number],
  primitive: VoxelPrimitive,
  smooth: boolean,
): THREE.BufferGeometry | undefined {
  const key = `${primitive}:${Number(smooth)}:${size.join(',')}`;
  const cached = meshGeometries.get(key);
  if (cached) return cached;
  if (meshGeometries.size >= MAX_MESH_RECIPES) return undefined;
  let geometry: THREE.BufferGeometry;
  if (isSoftBox(primitive)) {
    const [shortest, middle] = [...size].sort((a, b) => a - b);
    const radius = Math.min(shortest * 0.38, middle * edgeRatios[primitive]);
    geometry = smooth ? roundBox(2, radius, size) : chamferBox(size, radius);
  } else {
    geometry = getBatchGeometry(primitive, false)
      .clone()
      .scale(...size);
  }
  meshGeometries.set(key, geometry);
  return geometry;
}
