import { Canvas, useFrame } from '@react-three/fiber';
import { Component, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Group } from 'three';
import type { CatalogItem } from '../../kernel/types/inventory';
import { enhancedVoxelParts } from '../../world/engine/enhancedVoxelAssets';
import { VoxelInstancedGroup } from '../../world/scene/VoxelInstancedGroup';
import { FOCUS_RING } from '../hud/hudTheme';
import { ItemRankBadge } from '../hud/ItemRankBadge';
import { AvatarPreviewSvg } from './AvatarPreviewSvg';

const fallback = <p role="status" className="grid h-full place-items-center p-4 text-sm">Không thể hiển thị mô hình 3D trên thiết bị này.</p>;

class ModelBoundary extends Component<{ children: ReactNode }, { unavailable: boolean }> {
  state = { unavailable: false };
  static getDerivedStateFromError() { return { unavailable: true }; }
  render() { return this.state.unavailable ? fallback : this.props.children; }
}

function VoxelModel({ item, angle, level, spinning }: { item: CatalogItem; angle: number; level: number; spinning: boolean }) {
  const model = useRef<Group>(null);
  const { body, effects, centerY, fit } = useMemo(() => {
    const parts = enhancedVoxelParts(item, level);
    const all = [...parts.body, ...parts.effects];
    const top = Math.max(0.01, ...all.map((box) => box.pos[1] + box.scale[1] / 2));
    const bottom = Math.min(0, ...all.map((box) => box.pos[1] - box.scale[1] / 2));
    const span = Math.max(top - bottom, ...all.map((box) => Math.hypot(box.pos[0], box.pos[2]) * 2 + Math.max(box.scale[0], box.scale[2])));
    return { ...parts, centerY: (top + bottom) / 2, fit: 1.45 / span };
  }, [item, level]);
  useFrame((_state, delta) => {
    if (spinning && model.current) model.current.rotation.y += delta * 0.8;
  });
  return <group key={angle} ref={model} rotation-y={angle} scale={fit}>
    <group position-y={-centerY}>
      <VoxelInstancedGroup boxes={body} castShadow={false} receiveShadow={false} />
      <VoxelInstancedGroup boxes={effects} emissive="#b9a6ff" emissiveIntensity={0.25} castShadow={false} />
    </group>
  </group>;
}

export default function ItemModelPreview({ item, enhancement, avatarPresetId }: { item: CatalogItem; enhancement?: number; avatarPresetId: string }) {
  const [angle, setAngle] = useState(0.35);
  const [zoom, setZoom] = useState(1);
  const [spinning, setSpinning] = useState(false);
  const [level, setLevel] = useState(enhancement ?? 0);
  const style = item.avatarStylePayload;
  return <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
    <div className="flex flex-wrap items-center gap-2 text-sm"><strong>{item.nameVi}</strong><ItemRankBadge rank={item.rank} /></div>
    {style ? <div className="flex justify-center rounded-lg bg-white p-2">
      <AvatarPreviewSvg presetId={avatarPresetId} clothingColorId={style.clothingColorId ?? 'sky'}
        hasGlasses={style.unlockGlasses} hasHeadphones={style.unlockHeadphones} size={140} />
    </div> : <>
      <div className="h-44 overflow-hidden rounded-lg bg-white" role="img" aria-label={`Mô hình 3D ${item.nameVi}`}>
        <ModelBoundary>
          <Canvas fallback={fallback} frameloop={spinning ? 'always' : 'demand'} orthographic dpr={[1, 1.5]}
            camera={{ position: [3, 2.2, 4], zoom: 90 * zoom }}>
            <ambientLight intensity={1.65} />
            <directionalLight position={[4, 7, 3]} intensity={2} />
            <VoxelModel item={item} angle={angle} level={level} spinning={spinning} />
          </Canvas>
        </ModelBoundary>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1">Xoay<input type="range" min={0} max={6.28} step={0.05} value={angle}
          onChange={(event) => setAngle(Number(event.target.value))} /></label>
        <label className="flex items-center gap-1">Thu phóng<input type="range" min={0.55} max={1.55} step={0.05} value={zoom}
          onChange={(event) => setZoom(Number(event.target.value))} /></label>
        <button type="button" aria-pressed={spinning} onClick={() => setSpinning(!spinning)}
          className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2 ${FOCUS_RING}`}>{spinning ? 'Dừng xoay' : 'Tự xoay'}</button>
        {item.deskPlaceable && <label className="flex items-center gap-1">Nâng cấp +{level}
          <input type="range" min={0} max={10} value={level} onChange={(event) => setLevel(Number(event.target.value))} /></label>}
      </div>
    </>}
    <div className="flex items-center gap-2 text-xs">
      <span>Tỉ lệ {item.scale}×</span>
      {Object.entries(item.palette).map(([name, color]) => <span key={name} title={color} aria-label={color}
        style={{ backgroundColor: color }} className="inline-block h-4 w-4 rounded border border-slate-400" />)}
    </div>
  </div>;
}
