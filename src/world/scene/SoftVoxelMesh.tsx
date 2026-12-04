import type { ThreeElements } from '@react-three/fiber';
import type { VoxelPrimitive } from '../../kernel/types/voxel';
import { useWorldProjection } from '../store/useWorldProjection';
import { getBatchGeometry, getSoftMeshGeometry } from './softVoxelGeometry';

type Props = Omit<ThreeElements['mesh'], 'geometry' | 'scale'> & {
  scale: [number, number, number];
  primitive?: VoxelPrimitive;
};

export function SoftVoxelMesh({ scale, primitive = 'bevel', ...props }: Props) {
  const smooth = useWorldProjection((state) => state.graphicsQuality === 'high');
  const geometry = getSoftMeshGeometry(scale, primitive, smooth && primitive === 'soft');
  return (
    <mesh {...props} geometry={geometry ?? getBatchGeometry(primitive, false)}
      scale={geometry ? undefined : scale} />
  );
}
