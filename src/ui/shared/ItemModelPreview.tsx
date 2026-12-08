import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Group } from 'three';
import type { CatalogItem } from '../../kernel/types/inventory';
import { getItemPreviewParts } from '../../world/engine/enhancedVoxelAssets';
import { VoxelInstancedGroup } from '../../world/scene/VoxelInstancedGroup';
import { FOCUS_RING } from '../hud/hudTheme';
import { ItemRankBadge } from '../hud/ItemRankBadge';
import { AvatarPreviewSvg } from './AvatarPreviewSvg';

const fallback = (
  <p role="status" className="grid h-full place-items-center p-4 text-sm text-slate-700">
    Không thể hiển thị mô hình 3D trên thiết bị này.
  </p>
);

class ModelBoundary extends Component<{ children: ReactNode }, { unavailable: boolean }> {
  state = { unavailable: false };
  static getDerivedStateFromError() {
    return { unavailable: true };
  }
  render() {
    return this.state.unavailable ? fallback : this.props.children;
  }
}

function CameraZoom({ zoom }: { zoom: number }) {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if ('zoom' in camera && typeof camera.zoom === 'number') {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      invalidate();
    }
  }, [camera, invalidate, zoom]);
  return null;
}

function VoxelModel({
  item,
  angle,
  level,
  spinning,
}: {
  item: CatalogItem;
  angle: number;
  level: number;
  spinning: boolean;
}) {
  const model = useRef<Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  const { body, effects, centerY, fit } = useMemo(() => {
    const parts = getItemPreviewParts(item, level);
    const all = [...parts.body, ...parts.effects];
    const top = Math.max(0.01, ...all.map((box) => box.pos[1] + box.scale[1] / 2));
    const bottom = Math.min(0, ...all.map((box) => box.pos[1] - box.scale[1] / 2));
    const span = Math.max(
      top - bottom,
      ...all.map((box) => Math.hypot(box.pos[0], box.pos[2]) * 2 + Math.max(box.scale[0], box.scale[2])),
    );
    return { ...parts, centerY: (top + bottom) / 2, fit: 1.45 / span };
  }, [item, level]);

  useEffect(() => {
    if (model.current) {
      model.current.rotation.y = angle;
      invalidate();
    }
  }, [angle, invalidate]);

  useFrame((_state, delta) => {
    if (spinning && model.current) model.current.rotation.y += delta * 0.8;
  });

  return (
    <group ref={model} rotation-y={angle} scale={fit}>
      <group position-y={-centerY}>
        <mesh position={[0, -0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.24, 16]} />
          <meshBasicMaterial color="#ddd4c5" transparent opacity={0.55} depthWrite={false} />
        </mesh>
        <VoxelInstancedGroup boxes={body} primitive="bevel" castShadow={false} receiveShadow={false} />
        <VoxelInstancedGroup
          boxes={effects}
          primitive="chamfer"
          emissive="#b9a6ff"
          emissiveIntensity={0.25}
          castShadow={false}
        />
      </group>
    </group>
  );
}

export default function ItemModelPreview({
  item,
  enhancement,
  avatarPresetId,
  onClose,
}: {
  item: CatalogItem;
  enhancement?: number;
  avatarPresetId: string;
  onClose?: () => void;
}) {
  const [angle, setAngle] = useState(0.35);
  const [zoom, setZoom] = useState(1);
  const [spinning, setSpinning] = useState(false);
  const [level, setLevel] = useState(enhancement ?? 0);
  const style = item.avatarStylePayload;
  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5" data-testid="item-model-preview">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-slate-900">{item.nameVi}</strong>
          <ItemRankBadge rank={item.rank} />
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
          >
            Đóng mô hình
          </button>
        )}
      </div>
      {style ? (
        <div className="flex justify-center rounded-lg border border-slate-200 bg-white p-3">
          <AvatarPreviewSvg
            presetId={avatarPresetId}
            clothingColorId={style.clothingColorId ?? 'sky'}
            hasGlasses={style.unlockGlasses}
            hasHeadphones={style.unlockHeadphones}
            size={140}
          />
        </div>
      ) : (
        <>
          <div
            className="h-52 overflow-hidden rounded-lg border border-stone-200 bg-[#f6f2eb]"
            role="img"
            aria-label={`Mô hình 3D ${item.nameVi}`}
          >
            <ModelBoundary>
              <Canvas
                fallback={fallback}
                frameloop={spinning ? 'always' : 'demand'}
                orthographic
                dpr={[1, 1.5]}
                camera={{ position: [3, 2.2, 4], zoom: 90 }}
              >
                <color attach="background" args={['#f6f2eb']} />
                <CameraZoom zoom={90 * zoom} />
                <hemisphereLight args={['#fff7ec', '#d8cab8', 1.15]} />
                <directionalLight position={[4, 7, 4.5]} intensity={1.75} color="#fff7eb" />
                <directionalLight position={[-3.5, 3, -3]} intensity={0.55} color="#dcebff" />
                <VoxelModel item={item} angle={angle} level={level} spinning={spinning} />
              </Canvas>
            </ModelBoundary>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
            <label className="flex items-center gap-1.5">
              Xoay
              <input
                type="range"
                aria-label="Góc xoay mô hình"
                min={0}
                max={6.28}
                step={0.05}
                value={angle}
                onChange={(event) => setAngle(Number(event.target.value))}
              />
            </label>
            <label className="flex items-center gap-1.5">
              Thu phóng ({Math.round(zoom * 100)}%)
              <input
                type="range"
                aria-label="Mức thu phóng mô hình"
                min={0.55}
                max={1.55}
                step={0.05}
                value={zoom}
                onChange={(event) => setZoom(Number(event.target.value))}
              />
            </label>
            <button
              type="button"
              aria-pressed={spinning}
              onClick={() => setSpinning(!spinning)}
              className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
            >
              {spinning ? 'Dừng xoay' : 'Tự xoay'}
            </button>
            {item.deskPlaceable && (
              <label className="flex items-center gap-1.5">
                Xem thử nâng cấp +{level}
                <input
                  type="range"
                  aria-label="Cấp nâng cấp xem trước"
                  min={0}
                  max={10}
                  value={level}
                  onChange={(event) => setLevel(Number(event.target.value))}
                />
              </label>
            )}
          </div>
        </>
      )}
      <div className="flex items-center gap-2 text-xs text-slate-600">
        <span>Tỉ lệ {item.scale}×</span>
        {Object.entries(item.palette).map(([name, color]) => (
          <span
            key={name}
            title={color}
            aria-label={color}
            style={{ backgroundColor: color }}
            className="inline-block h-4 w-4 rounded border border-slate-400"
          />
        ))}
      </div>
    </div>
  );
}
