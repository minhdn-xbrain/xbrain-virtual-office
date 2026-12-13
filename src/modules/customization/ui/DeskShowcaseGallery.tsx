import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useModalTabFocus } from '../../../ui/overlay/useModalTabFocus';
import { overlayManager } from '../../../ui/overlay/OverlayManager';
import { moveListFocus } from '../../../ui/shared/moveListFocus';
import { Compass, Heart, LayoutGrid, MapPin, Sparkles, X } from 'lucide-react';
import { DESK_SHOWCASE_THEMES, type DeskLayout, type DeskShowcaseTheme } from '../../../kernel/types/customization';
import type { ShowcaseCard } from '../../../kernel/types/showcase';
import type { OfficeMomentKind } from '../../../kernel/types/officeMoment';
import { getIsoWeekKey } from '../../../kernel/types/dateKeys';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { getDeskDisplayLabelVi } from '../domain/deskSystem';
import { useCustomizationStore } from '../store/useCustomizationStore';
import {
  DESK_SHOWCASE_THEME_LABELS,
  DeskPlan2D,
  DeskPreview3D,
  resolveDeskPlacedItems,
  type FindDeskItem,
} from './DeskPreview3D';

const OFFICE_MOMENT_COPY: Record<OfficeMomentKind, string> = {
  'gift-received': 'Một đồng nghiệp đã nhận quà.',
  'collection-completed': 'Một đồng nghiệp đã hoàn thành bộ sưu tập.',
  'seasonal-completed': 'Một đồng nghiệp đã hoàn thành bộ sưu tập theo mùa.',
  'badge-unlocked': 'Một đồng nghiệp đã mở khóa huy hiệu mới.',
  'desk-published': 'Một bàn làm việc vừa được đưa lên Khám phá bàn.',
  'desk-milestone': 'Một bàn trưng bày đã đạt mốc bình chọn cộng đồng.',
};

const secondaryButtonClass = `inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 ${FOCUS_RING}`;

function formatItemBehaviorState(id: string, value: boolean | number | string) {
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
  openMyDesk,
}: {
  actorId?: string;
  visitedDeskId: string | null;
  canPublish: boolean;
  canVote: boolean;
  publicCollections: readonly ShowcaseCard[];
  findItem: FindDeskItem;
  badgeName: (id: string) => string;
  now: () => number;
  timeZone: string;
  close: () => void;
  select: (deskId?: string) => void;
  approach: (deskId: string) => boolean;
  openMyDesk?: () => void;
}) {
  const { deskLayouts, deskShowcaseVotes, officeMoments, voteDeskShowcase } = useCustomizationStore();
  const [pendingVote, setPendingVote] = useState<string>();
  const [voteError, setVoteError] = useState<string>();
  const [weekKey, setWeekKey] = useState(() => getIsoWeekKey(now(), timeZone));
  const [detailItem, setDetailItem] = useState<string>();
  const dialogRef = useRef<HTMLDivElement>(null);
  const galleryScroll = useRef(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const visitedFromGallery = useRef<string | null>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!bodyRef.current) return;
    bodyRef.current.scrollTop = visitedDeskId ? 0 : galleryScroll.current;
    if (visitedDeskId) backRef.current?.focus({ preventScroll: true });
    else if (visitedFromGallery.current) {
      const previous = CSS.escape(visitedFromGallery.current);
      bodyRef.current
        .querySelector<HTMLButtonElement>(`[data-visit-desk="${previous}"]`)
        ?.focus({ preventScroll: true });
    }
  }, [visitedDeskId]);
  const tabId = useId();
  useModalTabFocus('modal:deskShowcase', dialogRef);
  const dismiss = () => {
    if (!overlayManager.close('modal:deskShowcase')) close();
  };
  const [activeSection, setActiveSection] = useState<'gallery' | 'moments'>('gallery');
  const [themeFilter, setThemeFilter] = useState<'all' | DeskShowcaseTheme>('all');

  useEffect(() => {
    const timer = setInterval(() => setWeekKey(getIsoWeekKey(now(), timeZone)), 30_000);
    return () => clearInterval(timer);
  }, [now, timeZone]);

  const visited = visitedDeskId ? deskLayouts[visitedDeskId] : undefined;
  const weekly = (layout: DeskLayout) => (layout.showcaseScore?.weekKey === weekKey ? layout.showcaseScore.weekly : 0);

  const allPublished = useMemo(
    () =>
      Object.values(deskLayouts)
        .filter((layout) => Boolean(layout.showcase))
        .sort(
          (a, b) =>
            weekly(b) - weekly(a) ||
            (b.showcaseScore?.total ?? 0) - (a.showcaseScore?.total ?? 0) ||
            a.deskId.localeCompare(b.deskId),
        ),
    [deskLayouts, weekKey],
  );

  const gallery = useMemo(
    () =>
      themeFilter === 'all' ? allPublished : allPublished.filter((layout) => layout.showcase?.theme === themeFilter),
    [allPublished, themeFilter],
  );

  function voteButton(layout: DeskLayout) {
    if (!canVote || layout.ownerId === actorId || !layout.showcase) return null;
    const voted = deskShowcaseVotes?.weekKey === weekKey && deskShowcaseVotes.deskIds.includes(layout.deskId);
    return (
      <button
        type="button"
        aria-disabled={Boolean(voted || pendingVote)}
        data-testid={`vote-desk-${layout.deskId}`}
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors aria-disabled:opacity-65 ${FOCUS_RING} ${
          voted
            ? 'border-rose-200 bg-rose-50 text-rose-700'
            : 'border-slate-300 bg-white text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700'
        }`}
        onClick={async () => {
          if (voted || pendingVote) return;
          setPendingVote(layout.deskId);
          setVoteError(undefined);
          try {
            const result = await voteDeskShowcase(layout.deskId);
            if (!result?.ok) setVoteError('Chưa lưu được bình chọn. Vui lòng thử lại.');
          } finally {
            setPendingVote(undefined);
          }
        }}
      >
        <Heart size={13} fill={voted ? 'currentColor' : 'none'} aria-hidden="true" />
        <span>{voted ? 'Đã bình chọn' : pendingVote === layout.deskId ? 'Đang bình chọn…' : 'Bình chọn tuần này'}</span>
      </button>
    );
  }

  function cardMeta(layout: DeskLayout) {
    const badge = publicCollections.find((card) => card.playerId === layout.ownerId)?.badgeId;
    return (
      <p className="text-xs text-slate-600">
        {layout.ownerName} · {getDeskDisplayLabelVi(layout.deskId)}
        {layout.showcase ? ` · ${DESK_SHOWCASE_THEME_LABELS[layout.showcase.theme]}` : ''}
        {badge ? ` · ${badgeName(badge)}` : ''}
      </p>
    );
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="desk-gallery-title"
      data-overlay-id="modal:deskShowcase"
      data-testid="desk-showcase-modal"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3"
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#dcd4c7] bg-[#fbfaf7] text-slate-900 shadow-2xl">
        {/* Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#e8e1d5] bg-white px-5 py-3">
          <div>
            <h2 id="desk-gallery-title" className="text-base font-bold text-slate-900">
              {visitedDeskId ? 'Thăm bàn làm việc' : 'Khám phá bàn'}
            </h2>
            {visited && (
              <p className="text-xs text-slate-600">
                {visited.ownerId === actorId ? 'Bàn của bạn' : `Bàn của ${visited.ownerName}`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {!visitedDeskId && canPublish && openMyDesk && (
              <button
                type="button"
                data-testid="showcase-open-mydesk-btn"
                onClick={openMyDesk}
                className={secondaryButtonClass}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Quản lý bàn của tôi</span>
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={dismiss}
              aria-label="Đóng Khám phá bàn"
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
        </header>

        {voteError && (
          <p role="alert" className="px-5 py-2 text-xs text-rose-800">
            {voteError}
          </p>
        )}

        {/* Dedicated Community Section Switcher (Desk Discovery vs Office Moments Feed) */}
        {!visitedDeskId && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e8e1d5] bg-white px-5 py-2">
            <div
              role="tablist"
              aria-label="Mục cộng đồng văn phòng"
              onKeyDown={(event) => moveListFocus(event, 'button[role="tab"]', 'horizontal')}
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                role="tab"
                id={`${tabId}-tab-gallery`}
                aria-selected={activeSection === 'gallery'}
                aria-controls={`${tabId}-panel-gallery`}
                tabIndex={activeSection === 'gallery' ? 0 : -1}
                data-testid="showcase-tab-gallery"
                onClick={() => setActiveSection('gallery')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                  activeSection === 'gallery'
                    ? 'bg-[#223042] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Khám phá bàn ({allPublished.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                id={`${tabId}-tab-moments`}
                aria-selected={activeSection === 'moments'}
                aria-controls={`${tabId}-panel-moments`}
                tabIndex={activeSection === 'moments' ? 0 : -1}
                data-testid="showcase-tab-moments"
                onClick={() => setActiveSection('moments')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                  activeSection === 'moments'
                    ? 'bg-[#223042] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Khoảnh khắc văn phòng ({officeMoments.length})</span>
              </button>
            </div>

            {activeSection === 'gallery' && allPublished.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto" role="group" aria-label="Lọc theo chủ đề bàn">
                <button
                  type="button"
                  aria-pressed={themeFilter === 'all'}
                  onClick={() => setThemeFilter('all')}
                  className={`min-h-7 rounded-md border px-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                    themeFilter === 'all'
                      ? 'border-[#DF7138] bg-[#fff3eb] text-[#b44e1d]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Tất cả
                </button>
                {DESK_SHOWCASE_THEMES.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={themeFilter === id}
                    onClick={() => setThemeFilter(id)}
                    className={`min-h-7 rounded-md border px-2 text-[11px] font-semibold whitespace-nowrap transition-colors ${FOCUS_RING} ${
                      themeFilter === id
                        ? 'border-[#DF7138] bg-[#fff3eb] text-[#b44e1d]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {DESK_SHOWCASE_THEME_LABELS[id]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        {!visitedDeskId && <div id={`${tabId}-panel-${activeSection === 'gallery' ? 'moments' : 'gallery'}`} hidden />}
        <div
          ref={bodyRef}
          id={visitedDeskId ? undefined : `${tabId}-panel-${activeSection}`}
          role={visitedDeskId ? undefined : 'tabpanel'}
          aria-labelledby={visitedDeskId ? undefined : `${tabId}-tab-${activeSection}`}
          tabIndex={visitedDeskId ? undefined : 0}
          className="flex-1 space-y-4 overflow-y-auto p-5"
        >
          {visitedDeskId ? (
            <>
              <button
                ref={backRef}
                type="button"
                className={secondaryButtonClass}
                onClick={() => {
                  setDetailItem(undefined);
                  select();
                }}
              >
                ← Quay lại Khám phá bàn
              </button>
              {visited ? (
                <div className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                  <DeskPreview3D layout={visited} findItem={findItem} heightClass="h-72" />
                  <section className="space-y-3 rounded-xl border border-[#e5ddd0] bg-white p-4">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        {visited.showcase?.title ?? `Bàn của ${visited.ownerName}`}
                      </h3>
                      {cardMeta(visited)}
                      {visited.showcase && (
                        <p className="mt-1 text-xs font-semibold text-amber-900">
                          {weekly(visited)} lượt tuần này · {visited.showcaseScore?.total ?? 0} tổng lượt
                        </p>
                      )}
                      {visited.showcase?.publishedAt && (
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Đăng lúc{' '}
                          {new Date(visited.showcase.publishedAt).toLocaleString('vi-VN', {
                            timeZone,
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-office-action px-3.5 text-xs font-bold text-white transition-colors hover:bg-office-action-hover ${FOCUS_RING}`}
                        onClick={() => {
                          if (approach(visited.deskId)) close();
                        }}
                      >
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        Đi tới bàn này
                      </button>
                      {voteButton(visited)}
                    </div>

                    <div>
                      <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Vật phẩm trên bàn
                      </h4>
                      <ul className="grid gap-1.5 text-xs">
                        {resolveDeskPlacedItems(visited, findItem).map(({ item, instance, slot, level }) => (
                          <li key={slot.id} className="rounded-lg border border-slate-200 bg-[#fbfaf7] p-2">
                            <button
                              type="button"
                              className="font-semibold text-slate-900 underline-offset-2 hover:underline"
                              aria-expanded={detailItem === slot.id}
                              onClick={() => setDetailItem(detailItem === slot.id ? undefined : slot.id)}
                            >
                              {item.nameVi}
                              {level ? ` +${level}` : ''}
                            </button>
                            <span className="ml-1 text-slate-500">· {slot.labelVi}</span>
                            {detailItem === slot.id && (
                              <div className="mt-1 text-slate-600">
                                <p>{item.descriptionVi}</p>
                                {item.behaviors?.map((behavior) => (
                                  <p key={behavior.id}>
                                    {behavior.label} ·{' '}
                                    {formatItemBehaviorState(
                                      behavior.id,
                                      instance?.behaviors[behavior.id] ?? behavior.initialState,
                                    )}
                                  </p>
                                ))}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </section>
                </div>
              ) : (
                <p
                  role="status"
                  className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600"
                >
                  Bàn làm việc này hiện chưa có chủ.
                </p>
              )}
            </>
          ) : activeSection === 'gallery' ? (
            <>
              {gallery.length > 0 ? (
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {gallery.map((layout) => {
                    const itemCount = Object.values(layout.slots).filter(Boolean).length;
                    return (
                      <article
                        key={layout.deskId}
                        className="flex flex-col justify-between space-y-2.5 rounded-xl border border-[#e5ddd0] bg-white p-3 shadow-xs transition-shadow hover:shadow-md"
                      >
                        <div className="space-y-2">
                          <DeskPlan2D layout={layout} findItem={findItem} />
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="truncate text-sm font-bold text-slate-900">{layout.showcase?.title}</h3>
                              <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {itemCount}/8 món
                              </span>
                            </div>
                            {cardMeta(layout)}
                            <p className="mt-1 text-xs font-medium text-amber-900">
                              {weekly(layout)} lượt tuần này · {layout.showcaseScore?.total ?? 0} tổng lượt
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            className={`inline-flex min-h-8 flex-1 items-center justify-center rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
                            data-visit-desk={layout.deskId}
                            onClick={() => {
                              galleryScroll.current = bodyRef.current?.scrollTop ?? 0;
                              visitedFromGallery.current = layout.deskId;
                              select(layout.deskId);
                            }}
                          >
                            Xem 3D
                          </button>
                          <button
                            type="button"
                            title="Đi tới bàn này trong văn phòng"
                            className={`inline-flex min-h-8 items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
                            onClick={() => {
                              if (approach(layout.deskId)) close();
                            }}
                          >
                            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          {voteButton(layout)}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
                  <p className="text-sm font-semibold text-slate-700">
                    {allPublished.length === 0
                      ? 'Chưa có bàn làm việc nào được đăng lên Khám phá bàn.'
                      : 'Chưa có bàn nào thuộc chủ đề này.'}
                  </p>
                  {canPublish && openMyDesk && allPublished.length === 0 && (
                    <button
                      type="button"
                      onClick={openMyDesk}
                      className={`min-h-9 rounded-lg bg-office-action px-4 text-xs font-bold text-white hover:bg-office-action-hover ${FOCUS_RING}`}
                    >
                      Trang trí &amp; đăng bàn của bạn
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <section
              aria-label="Bảng tin Khoảnh khắc văn phòng"
              data-testid="office-moments-feed"
              className="rounded-xl border border-[#e5ddd0] bg-white p-4 shadow-xs"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Khoảnh khắc văn phòng</h3>
                  <p className="text-xs text-slate-500">
                    Hoạt động cộng đồng mới nhất về quà tặng, bộ sưu tập, huy hiệu và bàn trưng bày
                  </p>
                </div>
              </div>
              {officeMoments.length ? (
                <ol className="divide-y divide-slate-100 text-xs text-slate-700">
                  {officeMoments
                    .slice(-16)
                    .reverse()
                    .map((moment) => (
                      <li key={moment.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <span className="font-medium text-slate-800">{OFFICE_MOMENT_COPY[moment.kind]}</span>
                        <time
                          className="font-mono-num text-[11px] text-slate-500"
                          dateTime={new Date(moment.occurredAt).toISOString()}
                        >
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
                <p className="py-6 text-center text-xs text-slate-500">Chưa có hoạt động cộng đồng mới.</p>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
