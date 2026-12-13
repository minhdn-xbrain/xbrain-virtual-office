import { Component, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RotateCcw } from 'lucide-react';
import type { CatalogItem } from '../../../kernel/types/inventory';
import type { DeskLayout, DeskShowcaseTheme, DeskSlotId } from '../../../kernel/types/customization';
import { getVoxelAssetBoxes } from '../../../world/engine/voxelAssetFactory';
import { enhancedVoxelParts } from '../../../world/engine/enhancedVoxelAssets';
import { FunctionalDeskItem } from '../../../world/scene/FunctionalDeskItems';
import { VoxelInstancedGroup } from '../../../world/scene/VoxelInstancedGroup';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { DESK_SLOT_DEFINITIONS } from '../domain/deskSystem';

export const DESK_SHOWCASE_THEME_LABELS: Record<DeskShowcaseTheme, string> = {
  cozy: 'Ấm cúng',
  tech: 'Công nghệ',
  green: 'Thiên nhiên',
  retro: 'Retro',
  seasonal: 'Theo mùa',
  minimal: 'Tối giản',
};

export const DESK_SHOWCASE_THEME_SURFACES: Record<DeskShowcaseTheme, string> = {
  cozy: '#e6ceb0',
  tech: '#c7d4df',
  green: '#ccd8bf',
  retro: '#dbbea1',
  seasonal: '#d7ccd7',
  minimal: '#e0dfd7',
};

export type FindDeskItem = (id: string, version?: number) => CatalogItem | undefined;

const DESK_VOXEL_PARTS: Parameters<typeof VoxelInstancedGroup>[0]['boxes'] = [
  { pos: [0, 0.72, 0], scale: [1.25, 0.06, 0.75], color: '#c9a47b', primitive: 'bevel', material: 'oak' },
  { pos: [0, 0.684, 0], scale: [1.14, 0.024, 0.64], color: '#46545c', primitive: 'chamfer', material: 'powderCoat' },
  ...[-0.54, 0.54].flatMap((x) =>
    [-0.28, 0.28].map((z) => ({
      pos: [x, 0.34, z] as [number, number, number],
      scale: [0.056, 0.68, 0.056] as [number, number, number],
      color: '#46545c',
      primitive: 'chamfer' as const,
      material: 'powderCoat' as const,
    })),
  ),
  { pos: [0, 0.94, -0.14], scale: [0.34, 0.21, 0.036], color: '#334752', primitive: 'bevel', material: 'mattePlastic' },
  { pos: [0, 0.94, -0.119], scale: [0.3, 0.175, 0.008], color: '#7ea8be', primitive: 'box', material: 'screen' },
  {
    pos: [0, 0.8, -0.15],
    scale: [0.038, 0.12, 0.038],
    color: '#5b6971',
    primitive: 'chamfer',
    material: 'brushedMetal',
  },
  { pos: [0, 0.758, -0.14], scale: [0.14, 0.016, 0.1], color: '#46545c', primitive: 'chamfer', material: 'powderCoat' },
  {
    pos: [0, 0.764, 0.08],
    scale: [0.25, 0.022, 0.088],
    color: '#6a7478',
    primitive: 'chamfer',
    material: 'mattePlastic',
  },
];

export function resolveDeskPlacedItems(layout: DeskLayout, findItem: FindDeskItem) {
  return DESK_SLOT_DEFINITIONS.flatMap((slot) => {
    const id = layout.slots[slot.id];
    const instance = layout.slotInstances?.[slot.id];
    const item = id ? findItem(id, instance?.definitionVersion ?? layout.slotDefinitionVersions?.[slot.id]) : undefined;
    return item ? [{ item, instance, slot, level: layout.slotEnhancements?.[slot.id] }] : [];
  });
}

export function DeskPlan2D({
  layout,
  findItem,
  selectedSlotId,
  onSelectSlot,
  heightClass = 'h-32',
}: {
  layout: DeskLayout;
  findItem: FindDeskItem;
  selectedSlotId?: DeskSlotId;
  onSelectSlot?: (slotId: DeskSlotId) => void;
  heightClass?: string;
}) {
  const placed = resolveDeskPlacedItems(layout, findItem);
  return (
    <div
      className={`relative ${heightClass} overflow-hidden rounded-xl border border-[#bc9d79]`}
      style={{
        background: layout.showcase
          ? DESK_SHOWCASE_THEME_SURFACES[layout.showcase.theme]
          : DESK_SHOWCASE_THEME_SURFACES.cozy,
      }}
      aria-label="Sơ đồ bố cục bàn"
    >
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 flex h-9 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded border border-dashed border-slate-600/70 bg-slate-800/15 text-[9px] font-semibold text-slate-700"
        aria-hidden
      >
        Màn hình
      </div>
      {onSelectSlot
        ? DESK_SLOT_DEFINITIONS.map((slot) => {
            const entry = placed.find((p) => p.slot.id === slot.id);
            const selected = selectedSlotId === slot.id;
            return (
              <button
                key={slot.id}
                type="button"
                onClick={() => onSelectSlot(slot.id)}
                title={entry ? `${slot.labelVi}: ${entry.item.nameVi}` : `${slot.labelVi} (Trống)`}
                className={`absolute flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-lg border-2 text-[9px] font-bold transition-all ${FOCUS_RING} ${
                  selected
                    ? 'z-10 border-[#DF7138] bg-[#fff3eb] text-[#b44e1d] ring-2 ring-[#DF7138]/35'
                    : entry
                      ? 'border-emerald-600 bg-white/90 text-slate-900'
                      : 'border-dashed border-slate-500/70 bg-white/70 text-slate-600 hover:bg-white'
                }`}
                style={{ left: `${slot.uiX}%`, top: `${slot.uiY}%` }}
              >
                {entry ? (
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: entry.item.palette.primary }} />
                ) : (
                  slot.id.slice(-2)
                )}
              </button>
            );
          })
        : placed.map(({ item, slot }) => {
            const boxes = getVoxelAssetBoxes(item);
            return (
              <div
                key={slot.id}
                title={item.nameVi}
                aria-label={`${slot.labelVi} · ${item.nameVi}`}
                className="absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${slot.uiX}%`, top: `${slot.uiY}%` }}
              >
                {boxes.slice(0, 64).map((box, index) => (
                  <span
                    key={index}
                    aria-hidden
                    className="absolute rounded-[1px]"
                    style={{
                      left: 16 + box.pos[0] * 95 - box.scale[0] * 48,
                      top: 24 - box.pos[1] * 73 - box.pos[2] * 34 - box.scale[1] * 36,
                      width: Math.max(2, box.scale[0] * 96),
                      height: Math.max(2, box.scale[1] * 74),
                      background: box.color,
                    }}
                  />
                ))}
              </div>
            );
          })}
    </div>
  );
}

class PreviewBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { unavailable: boolean }> {
  state = { unavailable: false };
  static getDerivedStateFromError() {
    return { unavailable: true };
  }
  render() {
    return this.state.unavailable ? this.props.fallback : this.props.children;
  }
}

function InteractiveDeskScene({
  layout,
  findItem,
  yaw,
  selectedSlotId,
  onSelectSlot,
  disabled,
}: {
  layout: DeskLayout;
  findItem: FindDeskItem;
  yaw: number;
  selectedSlotId?: DeskSlotId;
  onSelectSlot?: (slotId: DeskSlotId) => void;
  disabled?: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const placed = resolveDeskPlacedItems(layout, findItem);
  const placedBySlot = new Map(placed.map((entry) => [entry.slot.id, entry]));

  useFrame((_state, delta) => {
    const group = groupRef.current;
    if (!group) return;
    group.rotation.y = THREE.MathUtils.damp(group.rotation.y, yaw, 10, Math.min(delta, 0.1));
  });

  return (
    <group ref={groupRef} position={[0, -0.56, 0]}>
      <VoxelInstancedGroup boxes={DESK_VOXEL_PARTS} />

      {/* Subtle reserved monitor/keyboard protection footprint in interactive mode */}
      {onSelectSlot && (
        <mesh position={[0, 0.753, -0.03]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.42, 0.36]} />
          <meshBasicMaterial color="#334155" transparent opacity={0.12} depthWrite={false} />
        </mesh>
      )}

      {/* 8 Decoration Slot Pads (Interactive in My Desk) */}
      {onSelectSlot &&
        DESK_SLOT_DEFINITIONS.map((slot) => {
          const isOccupied = placedBySlot.has(slot.id);
          const isSelected = selectedSlotId === slot.id;
          const padColor = isSelected ? '#DF7138' : isOccupied ? '#10b981' : '#64748b';
          const padOpacity = isSelected ? 0.5 : isOccupied ? 0.24 : 0.18;
          return (
            <group key={slot.id} position={[slot.localX, 0.754, slot.localZ]}>
              <mesh
                rotation={[-Math.PI / 2, 0, 0]}
                onClick={(event) => {
                  if (disabled) return;
                  event.stopPropagation();
                  onSelectSlot(slot.id);
                }}
              >
                <planeGeometry args={[0.17, 0.16]} />
                <meshBasicMaterial color={padColor} transparent opacity={padOpacity} depthWrite={false} />
              </mesh>
              {isSelected && (
                <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.075, 0.095, 24]} />
                  <meshBasicMaterial color="#DF7138" transparent opacity={0.95} depthWrite={false} />
                </mesh>
              )}
            </group>
          );
        })}

      {/* Placed 3D Voxel Items */}
      {placed.map(({ item, instance, slot, level }) => {
        const { body, effects } = enhancedVoxelParts(item, level);
        const position: [number, number, number] = [slot.localX, 0.75 + slot.localY, slot.localZ];
        return (
          <group
            key={slot.id}
            onClick={
              onSelectSlot
                ? (event) => {
                    if (disabled) return;
                    event.stopPropagation();
                    onSelectSlot(slot.id);
                  }
                : undefined
            }
          >
            <group position={position}>
              <VoxelInstancedGroup boxes={body} primitive="bevel" />
              <VoxelInstancedGroup boxes={effects} primitive="chamfer" emissive="#a58ed8" emissiveIntensity={0.24} />
            </group>
            {item.behaviors?.length ? (
              <FunctionalDeskItem
                model={item.baseModel}
                state={instance?.behaviors}
                palette={item.palette}
                scale={item.scale}
                position={position}
                yaw={0}
              />
            ) : null}
          </group>
        );
      })}
    </group>
  );
}

export function DeskPreview3D({
  layout,
  findItem,
  selectedSlotId,
  onSelectSlot,
  disabled = false,
  heightClass = 'h-64',
}: {
  layout: DeskLayout;
  findItem: FindDeskItem;
  selectedSlotId?: DeskSlotId;
  onSelectSlot?: (slotId: DeskSlotId) => void;
  disabled?: boolean;
  heightClass?: string;
}) {
  const [yaw, setYaw] = useState(0);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const occupiedCount = Object.values(layout.slots).filter(Boolean).length;

  const fallback = (
    <DeskPlan2D
      layout={layout}
      findItem={findItem}
      selectedSlotId={selectedSlotId}
      onSelectSlot={disabled ? undefined : onSelectSlot}
      heightClass={heightClass}
    />
  );

  return (
    <div
      className={`relative ${heightClass} select-none overflow-hidden rounded-xl border border-office-border bg-office-preview`}
      role="group"
      aria-label={layout.showcase?.title ? `Mô hình 3D ${layout.showcase.title}` : 'Mô hình 3D bàn làm việc'}
      data-testid="desk-3d-preview"
      onPointerDown={(e) => {
        dragRef.current = { active: true, lastX: e.clientX };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        setYaw((prev) => prev + dx * 0.01);
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerLeave={() => {
        dragRef.current.active = false;
      }}
    >
      <PreviewBoundary fallback={fallback}>
        <Canvas fallback={fallback} orthographic dpr={[1, 1.5]} camera={{ position: [1.65, 1.9, 2.5], zoom: 148 }}>
          <color attach="background" args={['#f0eae1']} />
          <hemisphereLight args={['#fff6ea', '#d6c8b6', 1.15]} />
          <directionalLight position={[3, 5, 3]} intensity={1.75} color="#fff7eb" />
          <directionalLight position={[-2.5, 2.5, -2]} intensity={0.5} color="#dcebff" />
          <InteractiveDeskScene
            layout={layout}
            findItem={findItem}
            yaw={yaw}
            selectedSlotId={selectedSlotId}
            onSelectSlot={onSelectSlot}
            disabled={disabled}
          />
        </Canvas>
      </PreviewBoundary>

      {/* Subtle Interactive Hint & Angle Reset */}
      <div className="pointer-events-none absolute top-2 left-2.5 right-2.5 flex items-center justify-between gap-2">
        <span className="rounded-md bg-slate-900/85 px-2 py-0.5 text-[10px] font-semibold text-white">
          {onSelectSlot
            ? occupiedCount === 0
              ? 'Kéo để xoay 3D · Nhấn vào ô mặt bàn để bắt đầu trang trí'
              : 'Kéo để xoay 3D · Nhấn trực tiếp vào ô trên mặt bàn'
            : 'Kéo ngang để xoay góc nhìn 3D'}
        </span>
        {Math.abs(yaw) > 0.05 && (
          <button
            type="button"
            onClick={() => setYaw(0)}
            title="Đặt lại góc xoay bàn"
            className={`pointer-events-auto inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-slate-800 shadow-xs hover:bg-white ${FOCUS_RING}`}
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Góc chuẩn
          </button>
        )}
      </div>
    </div>
  );
}
