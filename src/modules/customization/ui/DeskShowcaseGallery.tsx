import { Component, useEffect, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { Heart, X } from 'lucide-react';
import type { CatalogItem } from '../../../kernel/types/inventory';
import {
  DESK_SHOWCASE_THEMES,
  MAX_SHOWCASE_TITLE,
  type DeskLayout,
  type DeskShowcaseTheme,
} from '../../../kernel/types/customization';
import type { ShowcaseCard } from '../../../kernel/types/showcase';
import type { OfficeMomentKind } from '../../../kernel/types/officeMoment';
import { getIsoWeekKey } from '../../../kernel/types/dateKeys';
import { getVoxelAssetBoxes } from '../../../world/engine/voxelAssetFactory';
import { enhancedVoxelParts } from '../../../world/engine/enhancedVoxelAssets';
import { FunctionalDeskItem } from '../../../world/scene/FunctionalDeskItems';
import { VoxelInstancedGroup } from '../../../world/scene/VoxelInstancedGroup';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { DESK_SLOT_DEFINITIONS, getDeskDisplayLabelVi } from '../domain/deskSystem';
import { useCustomizationStore } from '../store/useCustomizationStore';

const themes: Record<DeskShowcaseTheme, string> = {
  cozy: 'Ấm cúng',
  tech: 'Công nghệ',
  green: 'Thiên nhiên',
  retro: 'Retro',
  seasonal: 'Theo mùa',
  minimal: 'Tối giản',
};
const themeSurfaces: Record<DeskShowcaseTheme, string> = {
  cozy: '#e6ceb0',
  tech: '#c7d4df',
  green: '#ccd8bf',
  retro: '#dbbea1',
  seasonal: '#d7ccd7',
  minimal: '#e0dfd7',
};
const moments: Record<OfficeMomentKind, string> = {
  'gift-received': 'Một đồng nghiệp đã nhận quà.',
  'collection-completed': 'Một đồng nghiệp đã hoàn thành bộ sưu tập.',
  'seasonal-completed': 'Một đồng nghiệp đã hoàn thành bộ sưu tập theo mùa.',
  'badge-unlocked': 'Một đồng nghiệp đã mở khóa huy hiệu.',
  'desk-published': 'Một bàn làm việc vừa được đưa lên trưng bày.',
  'desk-milestone': 'Một bàn trưng bày đã đạt mốc bình chọn.',
};
const button = `min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 ${FOCUS_RING}`;
type FindItem = (id: string, version?: number) => CatalogItem | undefined;
const deskParts: Parameters<typeof VoxelInstancedGroup>[0]['boxes'] = [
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

function deskItems(layout: DeskLayout, findItem: FindItem) {
  return DESK_SLOT_DEFINITIONS.flatMap((slot) => {
    const id = layout.slots[slot.id];
    const instance = layout.slotInstances?.[slot.id];
    const item = id ? findItem(id, instance?.definitionVersion ?? layout.slotDefinitionVersions?.[slot.id]) : undefined;
    return item ? [{ item, instance, slot, level: layout.slotEnhancements?.[slot.id] }] : [];
  });
}

function DeskPlan({ layout, findItem }: { layout: DeskLayout; findItem: FindItem }) {
  return (
    <div
      className="relative h-32 overflow-hidden rounded-xl border border-[#bc9d79]"
      style={{ background: layout.showcase ? themeSurfaces[layout.showcase.theme] : themeSurfaces.cozy }}
      aria-label="Sơ đồ bố cục bàn"
    >
      <div
        className="absolute left-1/2 top-1/2 h-7 w-14 -translate-x-1/2 -translate-y-1/2 rounded border border-slate-600 bg-slate-700"
        aria-hidden
      />
      {deskItems(layout, findItem).map(({ item, slot }) => {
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

function DeskPreview({ layout, findItem }: { layout: DeskLayout; findItem: FindItem }) {
  const fallback = <DeskPlan layout={layout} findItem={findItem} />;
  return (
    <div className="h-64 overflow-hidden rounded-xl bg-[#ebe6df]" aria-label="Mô hình bàn làm việc">
      <PreviewBoundary fallback={fallback}>
        <Canvas fallback={fallback} orthographic dpr={[1, 1.5]} camera={{ position: [1.65, 1.9, 2.5], zoom: 148 }}>
          <color attach="background" args={['#f0eae1']} />
          <hemisphereLight args={['#fff6ea', '#d6c8b6', 1.15]} />
          <directionalLight position={[3, 5, 3]} intensity={1.75} color="#fff7eb" />
          <directionalLight position={[-2.5, 2.5, -2]} intensity={0.5} color="#dcebff" />
          <group position={[0, -0.56, 0]}>
            <VoxelInstancedGroup boxes={deskParts} />
            {deskItems(layout, findItem).map(({ item, instance, slot, level }) => {
              const { body, effects } = enhancedVoxelParts(item, level);
              const position: [number, number, number] = [slot.localX, 0.75 + slot.localY, slot.localZ];
              return (
                <group key={slot.id}>
                  <group position={position}>
                    <VoxelInstancedGroup boxes={body} primitive="bevel" />
                    <VoxelInstancedGroup
                      boxes={effects}
                      primitive="chamfer"
                      emissive="#a58ed8"
                      emissiveIntensity={0.24}
                    />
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
        </Canvas>
      </PreviewBoundary>
    </div>
  );
}

function itemState(id: string, value: boolean | number | string) {
  if (id === 'growth') return `Giai đoạn ${Number(value) + 1}/3`;
  if (id === 'feed') return `Đã cho ăn ${value} lần`;
  return typeof value === 'boolean' ? (value ? 'Đang bật' : 'Đang tắt') : String(value);
}

export default function DeskShowcaseGallery({
  actorId,
  visitedDeskId,
  canPublish,
  canVote,
  publicCollections,
  findItem,
  badgeName,
  now,
  timeZone,
  close,
  select,
  approach,
}: {
  actorId?: string;
  visitedDeskId: string | null;
  canPublish: boolean;
  canVote: boolean;
  publicCollections: readonly ShowcaseCard[];
  findItem: FindItem;
  badgeName: (id: string) => string;
  now: () => number;
  timeZone: string;
  close: () => void;
  select: (deskId?: string) => void;
  approach: (deskId: string) => boolean;
}) {
  const {
    deskLayouts,
    claimedDeskId,
    deskShowcaseSettings,
    deskShowcaseVotes,
    officeMoments,
    setDeskShowcase,
    voteDeskShowcase,
  } = useCustomizationStore();
  const [title, setTitle] = useState(deskShowcaseSettings?.title ?? '');
  const [theme, setTheme] = useState<DeskShowcaseTheme>(deskShowcaseSettings?.theme ?? 'cozy');
  const [busy, setBusy] = useState(false);
  const [weekKey, setWeekKey] = useState(() => getIsoWeekKey(now(), timeZone));
  const [detailItem, setDetailItem] = useState<string>();
  useEffect(() => {
    const timer = setInterval(() => setWeekKey(getIsoWeekKey(now(), timeZone)), 30_000);
    return () => clearInterval(timer);
  }, [now, timeZone]);

  const claimedLayout = claimedDeskId ? deskLayouts[claimedDeskId] : undefined;
  const visited = visitedDeskId ? deskLayouts[visitedDeskId] : undefined;
  const weekly = (layout: DeskLayout) => (layout.showcaseScore?.weekKey === weekKey ? layout.showcaseScore.weekly : 0);
  const gallery = Object.values(deskLayouts)
    .filter((layout) => Boolean(layout.showcase))
    .sort(
      (a, b) =>
        weekly(b) - weekly(a) ||
        (b.showcaseScore?.total ?? 0) - (a.showcaseScore?.total ?? 0) ||
        a.deskId.localeCompare(b.deskId),
    );

  function voteButton(layout: DeskLayout) {
    if (!canVote || layout.ownerId === actorId || !layout.showcase) return null;
    const voted = deskShowcaseVotes?.weekKey === weekKey && deskShowcaseVotes.deskIds.includes(layout.deskId);
    return (
      <button
        type="button"
        disabled={Boolean(voted) || busy}
        className={button}
        onClick={async () => {
          setBusy(true);
          try {
            await voteDeskShowcase(layout.deskId);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Heart size={13} className="mr-1 inline" fill={voted ? 'currentColor' : 'none'} />
        {voted ? 'Đã bình chọn' : 'Bình chọn tuần này'}
      </button>
    );
  }

  function cardMeta(layout: DeskLayout) {
    const badge = publicCollections.find((card) => card.playerId === layout.ownerId)?.badgeId;
    return (
      <p className="text-xs text-slate-600">
        {layout.ownerName} · {getDeskDisplayLabelVi(layout.deskId)}
        {layout.showcase ? ` · ${themes[layout.showcase.theme]}` : ''}
        {badge ? ` · ${badgeName(badge)}` : ''}
      </p>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="desk-gallery-title"
      data-overlay-id="modal:deskShowcase"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] text-slate-900 shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <h2 id="desk-gallery-title" className="font-bold">
            {visitedDeskId ? 'Thăm bàn làm việc' : 'Bàn trưng bày'}
          </h2>
          <button type="button" onClick={close} aria-label="Đóng" className={button}>
            <X size={17} />
          </button>
        </header>
        <div className="space-y-4 overflow-y-auto p-4">
          {visitedDeskId ? (
            <>
              <button
                type="button"
                className={button}
                onClick={() => {
                  setDetailItem(undefined);
                  select();
                }}
              >
                ← Bàn trưng bày
              </button>
              {visited ? (
                <div className="grid gap-3 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                  <DeskPreview layout={visited} findItem={findItem} />
                  <section className="space-y-2">
                    <h3 className="font-bold">{visited.showcase?.title ?? `Bàn của ${visited.ownerName}`}</h3>
                    {cardMeta(visited)}
                    {visited.showcase && (
                      <p className="text-xs font-medium">
                        {weekly(visited)} lượt tuần này · {visited.showcaseScore?.total ?? 0} tổng lượt
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {voteButton(visited)}
                      <button
                        type="button"
                        className={button}
                        onClick={() => {
                          if (approach(visited.deskId)) close();
                        }}
                      >
                        Đi tới bàn
                      </button>
                    </div>
                    <ul className="grid gap-1 text-xs">
                      {deskItems(visited, findItem).map(({ item, instance, slot, level }) => (
                        <li key={slot.id} className="rounded-lg border border-slate-200 bg-white p-2">
                          <button
                            type="button"
                            className="font-semibold underline-offset-2 hover:underline"
                            aria-expanded={detailItem === slot.id}
                            onClick={() => setDetailItem(detailItem === slot.id ? undefined : slot.id)}
                          >
                            {item.nameVi}
                            {level ? ` +${level}` : ''}
                          </button>
                          <span className="ml-1 text-slate-600">· {slot.labelVi}</span>
                          {detailItem === slot.id && (
                            <div className="mt-1 text-slate-600">
                              <p>{item.descriptionVi}</p>
                              {item.behaviors?.map((behavior) => (
                                <p key={behavior.id}>
                                  {behavior.label} ·{' '}
                                  {itemState(behavior.id, instance?.behaviors[behavior.id] ?? behavior.initialState)}
                                </p>
                              ))}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>
              ) : (
                <p role="status" className="text-sm text-slate-600">
                  Bàn làm việc này hiện chưa có chủ.
                </p>
              )}
            </>
          ) : (
            <>
              {canPublish && claimedLayout && (
                <form
                  className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setBusy(true);
                    try {
                      await setDeskShowcase({ visible: true, title, theme });
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-semibold">
                    Tiêu đề bàn của tôi
                    <input
                      required
                      value={title}
                      maxLength={MAX_SHOWCASE_TITLE}
                      onChange={(event) => setTitle(event.target.value)}
                      className="min-h-9 rounded-lg border border-slate-300 px-2"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold">
                    Chủ đề
                    <select
                      value={theme}
                      onChange={(event) => setTheme(event.target.value as DeskShowcaseTheme)}
                      className="min-h-9 rounded-lg border border-slate-300 bg-white px-2"
                    >
                      {DESK_SHOWCASE_THEMES.map((id) => (
                        <option key={id} value={id}>
                          {themes[id]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className={button} disabled={busy}>
                    {claimedLayout.showcase ? 'Cập nhật' : 'Đăng bàn'}
                  </button>
                  {claimedLayout.showcase && (
                    <button
                      type="button"
                      className={button}
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await setDeskShowcase({ visible: false });
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Ẩn bàn
                    </button>
                  )}
                </form>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {gallery.map((layout) => (
                  <article key={layout.deskId} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                    <DeskPlan layout={layout} findItem={findItem} />
                    <h3 className="font-bold">{layout.showcase?.title}</h3>
                    {cardMeta(layout)}
                    <p className="text-xs text-slate-600">
                      {weekly(layout)} lượt tuần này · {layout.showcaseScore?.total ?? 0} tổng lượt
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={button} onClick={() => select(layout.deskId)}>
                        Xem bàn
                      </button>
                      {voteButton(layout)}
                    </div>
                  </article>
                ))}
              </div>
              {!gallery.length && <p className="text-sm text-slate-600">Chưa có bàn nào được đăng.</p>}
              <section className="rounded-xl border border-slate-200 bg-white p-3">
                <h3 className="text-sm font-bold">Khoảnh khắc văn phòng</h3>
                {officeMoments.length ? (
                  <ol className="mt-2 space-y-1 text-xs text-slate-700">
                    {officeMoments
                      .slice(-8)
                      .reverse()
                      .map((moment) => (
                        <li key={moment.id} className="flex flex-wrap justify-between gap-1">
                          <span>{moments[moment.kind]}</span>
                          <time dateTime={new Date(moment.occurredAt).toISOString()}>
                            {new Date(moment.occurredAt).toLocaleString('vi-VN', {
                              timeZone,
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </time>
                        </li>
                      ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-xs text-slate-600">Chưa có hoạt động mới.</p>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
