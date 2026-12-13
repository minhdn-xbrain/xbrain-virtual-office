import { OfficeConfirmation } from '../../../ui/shared/OfficeConfirmation';
import { useOfficeOverlayStore } from '../../../ui/overlay/useOfficeOverlayStore';
import { overlayManager } from '../../../ui/overlay/OverlayManager';
import { useModalTabFocus } from '../../../ui/overlay/useModalTabFocus';
import { useCustomizationStore } from '../store/useCustomizationStore';
import { networkAdapter } from '../../../world/store/worldBindings';
import React, { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  Check,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  MapPin,
  Settings2,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DESK_SLOT_DEFINITIONS,
  createEmptyDeskSlots,
  findNearestClaimableDesk,
  getClaimableA02Desks,
  getDeskDisplayLabelVi,
  isItemDeskPlaceable,
} from '../domain/deskSystem';
import { playerRuntime } from '../../../world/engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../../../world/map/officeMapData';
import { useWorldStore } from '../../../world/store/useWorldStore';
import type { CatalogItem, InventoryEntry } from '../../../kernel/types/inventory';
import {
  DESK_SHOWCASE_THEMES,
  MAX_SHOWCASE_TITLE,
  type DeskLayout,
  type DeskShowcaseTheme,
  type DeskSlotId,
} from '../../../kernel/types/customization';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { DESK_SHOWCASE_THEME_LABELS, DeskPreview3D } from './DeskPreview3D';
import { SavedPresets } from './SavedPresets';

interface DeskEditorProps {
  playerId: string;
  nickname: string;
  inventory: InventoryEntry[];
  assets: readonly InventoryAsset[];
  canPublish?: boolean;
  ItemVoxelBadge?: ComponentType<{ item: CatalogItem; compact?: boolean }>;
  getCatalogItemById: (itemId: string) => CatalogItem | undefined;
  openShop: () => void;
  openDeskShowcase?: () => void;
}

export const DeskEditorModal: React.FC<DeskEditorProps> = ({
  playerId,
  nickname,
  inventory,
  assets,
  canPublish = false,
  ItemVoxelBadge,
  getCatalogItemById,
  openShop,
  openDeskShowcase,
}) => {
  const closeActiveModal = useOfficeOverlayStore((s) => s.closeActiveModal);
  const teleportToZone = useWorldStore((s) => s.teleportToZone);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalTabFocus('modal:deskEditor', dialogRef);

  const closeDialog = () => {
    if (!overlayManager.close('modal:deskEditor')) closeActiveModal();
  };

  const claimedDeskId = useCustomizationStore((s) => s.claimedDeskId);
  const deskLayouts = useCustomizationStore((s) => s.deskLayouts);
  const claimDesk = useCustomizationStore((s) => s.claimDesk);
  const releaseDesk = useCustomizationStore((s) => s.releaseDesk);
  const saveDeskLayout = useCustomizationStore((s) => s.saveDeskLayout);
  const deskPresets = useCustomizationStore((s) => s.deskPresets);
  const manageDeskPreset = useCustomizationStore((s) => s.manageDeskPreset);
  const placementAssets = useCustomizationStore((s) => s.deskPlacementAssetIds);
  const deskShowcaseSettings = useCustomizationStore((s) => s.deskShowcaseSettings);
  const setDeskShowcase = useCustomizationStore((s) => s.setDeskShowcase);

  const claimableDesks = useMemo(() => getClaimableA02Desks(OFFICE_MAP_DATA.desks), []);

  const recommendedDesk = useMemo(() => {
    const nearest = findNearestClaimableDesk(playerRuntime.x, playerRuntime.z, OFFICE_MAP_DATA.desks, 100);
    if (nearest && !deskLayouts[nearest.id]) return nearest;
    return claimableDesks.find((desk) => !deskLayouts[desk.id]) ?? nearest ?? claimableDesks[0];
  }, [claimableDesks, deskLayouts]);

  const [selectedDeskToClaim, setSelectedDeskToClaim] = useState<string>(
    claimedDeskId ?? recommendedDesk?.id ?? 'desk-p1-n-0',
  );
  const [selectedSlotId, setSelectedSlotId] = useState<DeskSlotId>('slot_01');
  const [saving, setSaving] = useState(false);
  const [manageDeskOpen, setManageDeskOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [showcaseTitle, setShowcaseTitle] = useState(deskShowcaseSettings?.title ?? '');
  const [showcaseTheme, setShowcaseTheme] = useState<DeskShowcaseTheme>(deskShowcaseSettings?.theme ?? 'cozy');
  const [publishing, setPublishing] = useState(false);

  const savingRef = useRef(false);
  const [deskReview, setDeskReview] = useState<'clear' | 'release' | null>(null);
  const reviewOpener = useRef<HTMLButtonElement | null>(null);
  const closeReview = () => {
    setDeskReview(null);
    reviewOpener.current?.focus({ preventScroll: true });
  };
  const activeClaimedLayout = claimedDeskId ? (deskLayouts[claimedDeskId] ?? null) : null;
  const confirmedSlots = activeClaimedLayout?.slots ?? createEmptyDeskSlots();
  const occupiedCount = Object.values(confirmedSlots).filter(Boolean).length;

  useEffect(() => {
    if (deskShowcaseSettings?.title !== undefined) setShowcaseTitle(deskShowcaseSettings.title);
    if (deskShowcaseSettings?.theme) setShowcaseTheme(deskShowcaseSettings.theme);
  }, [deskShowcaseSettings?.title, deskShowcaseSettings?.theme]);

  const previewLayout: DeskLayout = useMemo(
    () =>
      activeClaimedLayout ?? {
        deskId: selectedDeskToClaim,
        ownerId: playerId,
        ownerName: nickname || 'Bạn',
        slots: createEmptyDeskSlots(),
        updatedAt: 0,
        version: 0,
      },
    [activeClaimedLayout, selectedDeskToClaim, playerId, nickname],
  );

  const withDeskWrite = async (write: () => Promise<boolean>) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      return await write();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const { ownedDecorItems, nonDeskOwnedCount } = useMemo(() => {
    const list: Array<{ item: CatalogItem; quantity: number }> = [];
    let otherCount = 0;
    for (const entry of inventory) {
      if (entry.quantity <= 0) continue;
      const item = getCatalogItemById(entry.itemId);
      if (!item) continue;
      if (isItemDeskPlaceable(item)) {
        list.push({ item, quantity: entry.quantity });
      } else {
        otherCount += 1;
      }
    }
    return { ownedDecorItems: list, nonDeskOwnedCount: otherCount };
  }, [inventory, getCatalogItemById]);

  const placedCountsByItem = useMemo(() => {
    const counts = new Map<string, number>();
    for (const itemId of Object.values(confirmedSlots)) {
      if (itemId) counts.set(itemId, (counts.get(itemId) ?? 0) + 1);
    }
    return counts;
  }, [confirmedSlots]);

  const handleClaimDesk = async (deskId: string) => {
    const res = await claimDesk(deskId, nickname || 'Bạn');
    if (res.ok && res.profile.claimedDeskId) {
      const nextLayout = res.world.deskLayouts[res.profile.claimedDeskId] ?? null;
      networkAdapter.updateLocalOfficeMetadata?.({ claimedDeskId: res.profile.claimedDeskId });
      networkAdapter.broadcastDeskLayout?.(nextLayout, res.profile.claimedDeskId);
      setManageDeskOpen(false);
    }
  };

  const handleReleaseDesk = async () => {
    if (savingRef.current) return;
    const prevDesk = claimedDeskId;
    const res = await releaseDesk();
    if (res.ok && prevDesk) {
      networkAdapter.updateLocalOfficeMetadata?.({ claimedDeskId: null });
      networkAdapter.broadcastDeskLayout?.(null, prevDesk);
      setManageDeskOpen(false);
    }
  };

  const persistSlots = async (
    slots: Record<DeskSlotId, string | null>,
    slotAssets?: Partial<Record<DeskSlotId, string>>,
  ) => {
    if (!claimedDeskId || !activeClaimedLayout) return;
    await withDeskWrite(async () => {
      const res = await saveDeskLayout(claimedDeskId, slots, undefined, slotAssets, activeClaimedLayout.version);
      if (res.ok) networkAdapter.broadcastDeskLayout?.(res.world.deskLayouts[claimedDeskId] ?? null, claimedDeskId);
      return res.ok;
    });
  };

  const handleAssignItem = async (itemId: string | null, assetId?: string) => {
    const nextSlots: Record<DeskSlotId, string | null> = {
      ...confirmedSlots,
      [selectedSlotId]: itemId,
    };
    if (assetId) {
      const previous = (Object.keys(placementAssets) as DeskSlotId[]).find((slot) => placementAssets[slot] === assetId);
      if (previous && previous !== selectedSlotId) nextSlots[previous] = null;
    }
    await persistSlots(nextSlots, assetId ? { [selectedSlotId]: assetId } : undefined);
  };

  const handleClearAll = () => persistSlots(createEmptyDeskSlots());

  const handleTeleportToMyDesk = () => {
    if (!claimedDeskId) {
      teleportToZone('A02');
      closeActiveModal();
      return;
    }
    const desk = OFFICE_MAP_DATA.desks.find((d) => d.id === claimedDeskId);
    if (desk && networkAdapter.mode === 'multiplayer') {
      if (networkAdapter.requestTravel?.({ deskId: desk.id })) closeActiveModal();
      return;
    }
    if (desk) {
      const cos = Math.cos(desk.rotationY);
      const sin = Math.sin(desk.rotationY);
      playerRuntime.x = desk.x + 1.15 * sin;
      playerRuntime.z = desk.z + 1.15 * cos;
      playerRuntime.rotationY = desk.rotationY + Math.PI;
      networkAdapter.updateLocalTransform(playerRuntime.x, 0, playerRuntime.z, playerRuntime.rotationY);
    } else {
      teleportToZone('A02');
    }
    closeActiveModal();
  };

  const selectedSlotDef = DESK_SLOT_DEFINITIONS.find((s) => s.id === selectedSlotId);
  const selectedSlotItemId = confirmedSlots[selectedSlotId];
  const selectedSlotItem = selectedSlotItemId ? getCatalogItemById(selectedSlotItemId) : null;
  const isPublished = Boolean(activeClaimedLayout?.showcase);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="desk-editor-modal-title"
      tabIndex={-1}
      data-overlay-id="modal:deskEditor"
      data-testid="desk-editor-modal"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDialog();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#dcd4c7] bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#e8e1d5] bg-white px-5 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="desk-editor-modal-title" className="text-base font-bold text-slate-900">
                Bàn của tôi
              </h2>
              {claimedDeskId && (
                <span
                  data-testid="claimed-desk-status"
                  className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-900"
                >
                  {getDeskDisplayLabelVi(claimedDeskId)} · {occupiedCount}/8 ô
                </span>
              )}
              {isPublished && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Đang trưng bày
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {claimedDeskId
                ? 'Chọn ô trực tiếp trên mô hình 3D để đặt vật phẩm trang trí và quản lý hiển thị bàn riêng'
                : 'Nhận một bàn làm việc riêng tại khu A02 để bắt đầu trang trí 8 ô mặt bàn 3D'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {claimedDeskId && (
              <button
                type="button"
                data-testid="teleport-mydesk-btn"
                onClick={handleTeleportToMyDesk}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-office-action px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-office-action-hover ${FOCUS_RING}`}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Tới bàn của tôi
              </button>
            )}
            {openDeskShowcase && (
              <button
                type="button"
                onClick={openDeskShowcase}
                className={`hidden min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 sm:inline-flex ${FOCUS_RING}`}
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                Khám phá bàn
              </button>
            )}
            <button
              type="button"
              autoFocus
              data-testid="close-desk-editor-btn"
              aria-label="Đóng Bàn của tôi"
              onClick={closeDialog}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div
          className={`grid min-h-0 flex-1 content-start grid-cols-1 gap-4 overflow-y-auto p-4 shop-split:p-5 ${
            claimedDeskId ? 'shop-split:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]' : 'mx-auto w-full max-w-2xl'
          }`}
        >
          {/* LEFT COLUMN: Prominent 3D Preview + Slot Bar + Secondary Controls */}
          <div className="min-w-0 space-y-3.5">
            {/* Unclaimed Primary Onboarding CTA */}
            {!claimedDeskId && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e3c7a7] bg-[#fff7ef] p-4">
                <div className="min-w-0">
                  <div
                    className="text-xs font-bold uppercase tracking-wide text-[#b44e1d]"
                    data-testid="claimed-desk-status"
                  >
                    Chưa nhận bàn làm việc A02
                  </div>
                  <p className="mt-0.5 text-xs text-slate-700">
                    Gợi ý bàn trống gần nhất:{' '}
                    <strong>{getDeskDisplayLabelVi(recommendedDesk?.id ?? selectedDeskToClaim)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="claim-desk-btn"
                  onClick={() => void handleClaimDesk(recommendedDesk?.id ?? selectedDeskToClaim)}
                  className={`min-h-[38px] rounded-lg bg-[#223042] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
                >
                  Nhận bàn gợi ý ngay
                </button>
              </div>
            )}

            {deskReview && (
              <OfficeConfirmation
                label={deskReview === 'clear' ? 'Xem lại dọn bàn' : 'Xem lại trả bàn'}
                confirmLabel={deskReview === 'clear' ? 'Xác nhận dọn bàn' : 'Xác nhận trả bàn'}
                onCancel={closeReview}
                onConfirm={() => {
                  if (deskReview === 'clear') void handleClearAll();
                  else void handleReleaseDesk();
                  closeReview();
                }}
                busy={saving}
              >
                {deskReview === 'clear'
                  ? `Gỡ ${occupiedCount} món trang trí khỏi mặt bàn. Vật phẩm vẫn thuộc kho đồ của bạn.`
                  : `Trả ${getDeskDisplayLabelVi(claimedDeskId ?? '')}. Bàn này sẽ được mở lại cho đồng nghiệp.`}
              </OfficeConfirmation>
            )}

            {/* Interactive 3D Desk Stage */}
            {claimedDeskId && (
              <section aria-label="Bố trí mặt bàn" className="space-y-2.5 border-t border-office-border pt-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900">
                    Xem trước 3D mặt bàn{' '}
                    <span className="font-mono-num font-semibold text-slate-500">({occupiedCount}/8 ô đã đặt)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {saving && (
                      <span role="status" className="text-[11px] font-semibold text-[#b44e1d]">
                        Đang lưu…
                      </span>
                    )}
                    {claimedDeskId && occupiedCount > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={(event) => {
                          reviewOpener.current = event.currentTarget;
                          setDeskReview('clear');
                        }}
                        className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700 ${FOCUS_RING}`}
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Dọn sạch bàn
                      </button>
                    )}
                  </div>
                </div>

                <DeskPreview3D
                  layout={previewLayout}
                  findItem={(id) => getCatalogItemById(id)}
                  selectedSlotId={selectedSlotId}
                  onSelectSlot={setSelectedSlotId}
                  disabled={saving}
                  heightClass="h-60 sm:h-68"
                />

                {/* Accessible 8-Slot Strip synchronized with 3D Pads */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>
                      Ô đang chọn:{' '}
                      <strong className="text-slate-900">{selectedSlotDef?.labelVi ?? selectedSlotId}</strong>
                      {selectedSlotItem ? ` · ${selectedSlotItem.nameVi}` : ' · Đang trống'}
                    </span>
                    <span className="text-[10px] text-slate-500">Vùng màn hình &amp; bàn phím được bảo vệ</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="8 ô trang trí mặt bàn">
                    {DESK_SLOT_DEFINITIONS.map((slot) => {
                      const placedId = confirmedSlots[slot.id];
                      const placedItem = placedId ? getCatalogItemById(placedId) : null;
                      const isSelected = selectedSlotId === slot.id;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          data-testid={`desk-slot-${slot.id}`}
                          aria-pressed={isSelected}
                          title={slot.labelVi}
                          onClick={() => setSelectedSlotId(slot.id)}
                          className={`flex min-h-[38px] flex-col items-start justify-center rounded-lg border px-2 py-1 text-left transition-all disabled:opacity-50 ${FOCUS_RING} ${
                            isSelected
                              ? 'border-[#DF7138] bg-[#fff5ee] text-slate-900 ring-2 ring-[#DF7138]/30'
                              : placedItem
                                ? 'border-emerald-300 bg-emerald-50/50 text-slate-900 hover:bg-emerald-50'
                                : 'border-dashed border-slate-300 bg-slate-50 text-slate-600 hover:bg-white'
                          }`}
                        >
                          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                            Ô {slot.id.slice(-2)}
                          </span>
                          <span className="w-full truncate text-[11px] font-semibold">
                            {placedItem ? placedItem.nameVi : 'Trống'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* Publish to Desk Showcase (Owned by My Desk) */}
            {canPublish && claimedDeskId && activeClaimedLayout && (
              <div className="border-t border-office-border px-1 py-3.5">
                <button
                  type="button"
                  aria-expanded={publishOpen}
                  data-testid="mydesk-publish-toggle"
                  onClick={() => setPublishOpen((prev) => !prev)}
                  className={`flex w-full items-center justify-between gap-2 text-left ${FOCUS_RING}`}
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Hiển thị trên Khám phá bàn
                      <span
                        className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          isPublished ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isPublished ? 'Đang công khai' : 'Riêng tư'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {isPublished
                        ? `"${activeClaimedLayout.showcase?.title}" · Chủ đề ${DESK_SHOWCASE_THEME_LABELS[activeClaimedLayout.showcase!.theme]}`
                        : 'Chia sẻ góc làm việc để đồng nghiệp ghé thăm và bình chọn hàng tuần'}
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${publishOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                {publishOpen && (
                  <form
                    data-testid="mydesk-publish-form"
                    className="mt-3 space-y-2.5 border-t border-slate-100 pt-3"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setPublishing(true);
                      try {
                        await setDeskShowcase({
                          visible: true,
                          title: showcaseTitle.trim() || `Bàn của ${nickname || 'tôi'}`,
                          theme: showcaseTheme,
                        });
                      } finally {
                        setPublishing(false);
                      }
                    }}
                  >
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px]">
                      <label className="flex flex-col gap-1 text-[11px] font-semibold text-slate-700">
                        Tiêu đề trưng bày
                        <input
                          required
                          value={showcaseTitle}
                          maxLength={MAX_SHOWCASE_TITLE}
                          placeholder={`VD: Góc làm việc của ${nickname || 'tôi'}`}
                          onChange={(event) => setShowcaseTitle(event.target.value)}
                          className={`min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 ${FOCUS_RING}`}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] font-semibold text-slate-700">
                        Chủ đề
                        <select
                          value={showcaseTheme}
                          onChange={(event) => setShowcaseTheme(event.target.value as DeskShowcaseTheme)}
                          className={`min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 ${FOCUS_RING}`}
                        >
                          {DESK_SHOWCASE_THEMES.map((id) => (
                            <option key={id} value={id}>
                              {DESK_SHOWCASE_THEME_LABELS[id]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={publishing}
                        data-testid="mydesk-publish-submit"
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#223042] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        {isPublished ? 'Cập nhật trưng bày' : 'Đăng lên Khám phá bàn'}
                      </button>
                      {isPublished && (
                        <button
                          type="button"
                          disabled={publishing}
                          data-testid="mydesk-unpublish-btn"
                          onClick={async () => {
                            setPublishing(true);
                            try {
                              await setDeskShowcase({ visible: false });
                            } finally {
                              setPublishing(false);
                            }
                          }}
                          className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 ${FOCUS_RING}`}
                        >
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          Ẩn khỏi trưng bày
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Collapsible Secondary Controls: Change/Release Desk & Saved Presets */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#e5ddd0] bg-white p-3">
                <button
                  type="button"
                  aria-expanded={manageDeskOpen}
                  onClick={() => setManageDeskOpen((prev) => !prev)}
                  className={`flex w-full items-center justify-between gap-2 text-left text-xs font-bold text-slate-800 ${FOCUS_RING}`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Settings2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    {claimedDeskId ? 'Đổi hoặc trả bàn' : 'Chọn bàn A02 thủ công'}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-slate-500 transition-transform ${manageDeskOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {manageDeskOpen && (
                  <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5">
                    <label htmlFor="desk-select-field" className="sr-only">
                      Chọn bàn A02
                    </label>
                    <select
                      id="desk-select-field"
                      value={selectedDeskToClaim}
                      onChange={(e) => setSelectedDeskToClaim(e.target.value)}
                      data-testid="desk-select-dropdown"
                      className={`min-h-[34px] w-full rounded-lg border border-slate-300 bg-slate-50 px-2 text-xs text-slate-800 ${FOCUS_RING}`}
                    >
                      {claimableDesks.map((d) => {
                        const holder = deskLayouts[d.id];
                        const suffix = holder
                          ? holder.ownerId === playerId
                            ? ' (Của bạn)'
                            : ` (Đã có chủ: ${holder.ownerName})`
                          : ' (Trống)';
                        return (
                          <option key={d.id} value={d.id}>
                            {getDeskDisplayLabelVi(d.id)}
                            {suffix}
                          </option>
                        );
                      })}
                    </select>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        data-testid={claimedDeskId ? 'change-desk-btn' : 'claim-desk-manual-btn'}
                        onClick={() => void handleClaimDesk(selectedDeskToClaim)}
                        className={`min-h-[32px] flex-1 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] ${FOCUS_RING}`}
                      >
                        {claimedDeskId ? 'Đổi sang bàn này' : 'Nhận bàn đã chọn'}
                      </button>
                      {claimedDeskId && (
                        <button
                          type="button"
                          data-testid="release-desk-btn"
                          disabled={saving}
                          onClick={(event) => {
                            reviewOpener.current = event.currentTarget;
                            setDeskReview('release');
                          }}
                          className={`min-h-[32px] rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 ${FOCUS_RING}`}
                        >
                          Trả bàn
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {(claimedDeskId || deskPresets.length > 0) && (
                <div className="rounded-xl border border-[#e5ddd0] bg-white p-3">
                  <button
                    type="button"
                    aria-expanded={presetsOpen}
                    onClick={() => setPresetsOpen((prev) => !prev)}
                    className={`flex w-full items-center justify-between gap-2 text-left text-xs font-bold text-slate-800 ${FOCUS_RING}`}
                  >
                    <span>Bố cục đã lưu ({deskPresets.length})</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-500 transition-transform ${presetsOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {presetsOpen && (
                    <div className="mt-2.5 border-t border-slate-100 pt-2.5">
                      <SavedPresets
                        title="Bố cục bàn đã lưu"
                        entries={deskPresets}
                        canSave={Boolean(claimedDeskId) && !saving}
                        canApply={Boolean(claimedDeskId) && !saving}
                        update={(request) =>
                          withDeskWrite(async () => {
                            const result = await manageDeskPreset(request);
                            if (result?.ok && request.action === 'apply' && claimedDeskId) {
                              networkAdapter.broadcastDeskLayout?.(
                                result.world.deskLayouts[claimedDeskId] ?? null,
                                claimedDeskId,
                              );
                            }
                            return result?.ok ?? false;
                          })
                        }
                        preview={(preset) => (
                          <dl className="grid grid-cols-2 gap-1 pt-1">
                            {DESK_SLOT_DEFINITIONS.map((slot) => {
                              const id = preset.slots[slot.id];
                              return (
                                <div key={slot.id}>
                                  <dt className="font-medium">{slot.labelVi}</dt>
                                  <dd>{id ? (getCatalogItemById(id)?.nameVi ?? id) : 'Trống'}</dd>
                                </div>
                              );
                            })}
                          </dl>
                        )}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Visual Desk-Placeable Inventory */}
          {claimedDeskId && (
            <section className="flex min-w-0 flex-col border-t border-office-border py-3 shop-split:border-t-0 shop-split:border-l shop-split:pl-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 wrap-anywhere">
                  <h3 className="text-xs font-bold text-slate-900">Đồ đặt bàn trong kho ({ownedDecorItems.length})</h3>
                  <p className="text-[11px] text-slate-500">Đang chỉnh: {selectedSlotDef?.labelVi ?? selectedSlotId}</p>
                </div>
                {ownedDecorItems.length > 0 && (
                  <button
                    type="button"
                    onClick={openShop}
                    className={`inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-[#dfd7ca] bg-[#faf6ef] px-2.5 text-[11px] font-semibold text-[#b44e1d] transition-colors hover:bg-[#f2e9db] ${FOCUS_RING}`}
                  >
                    <ShoppingBag className="h-3 w-3" aria-hidden="true" />
                    Mua đồ bàn
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={saving}
                  data-testid="desk-slot-clear-btn"
                  onClick={() => void handleAssignItem(null)}
                  className={`flex min-h-[38px] w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                    confirmedSlots[selectedSlotId] === null
                      ? 'border-[#DF7138] bg-[#fff5ee] text-[#b44e1d]'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>Để trống {selectedSlotDef?.labelVi ?? 'ô này'}</span>
                  {confirmedSlots[selectedSlotId] === null && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>

                {ownedDecorItems.length === 0 ? (
                  <div className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center">
                    <p className="text-xs text-slate-600">
                      Kho chưa có đồ trang trí bàn nào. Ghé Cửa hàng để mua cây xanh, đèn bàn, mô hình Voxel!
                    </p>
                    <button
                      type="button"
                      onClick={openShop}
                      className={`min-h-[34px] rounded-lg bg-office-action px-3.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-office-action-hover ${FOCUS_RING}`}
                    >
                      Mở Cửa hàng đồ trang trí
                    </button>
                  </div>
                ) : (
                  ownedDecorItems.map(({ item, quantity }) => {
                    const isPlacedHere = confirmedSlots[selectedSlotId] === item.id;
                    const placedTotal = placedCountsByItem.get(item.id) ?? 0;
                    const instances = assets
                      .filter((asset) => asset.itemId === item.id && asset.kind === 'instance')
                      .sort((a, b) => a.acquiredAt - b.acquiredAt || a.assetId.localeCompare(b.assetId));
                    return (
                      <div key={item.id}>
                        <button
                          type="button"
                          disabled={saving}
                          data-testid={`assign-decor-${item.id}`}
                          onClick={() => void handleAssignItem(item.id)}
                          className={`flex min-h-[54px] w-full items-center justify-between gap-2.5 rounded-xl border p-2.5 text-left transition-all ${FOCUS_RING} ${
                            isPlacedHere
                              ? 'border-emerald-600 bg-emerald-50/80 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-[#d4c4ae] hover:bg-[#fbf8f2]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {ItemVoxelBadge ? (
                              <ItemVoxelBadge item={item} compact />
                            ) : (
                              <span
                                className="h-8 w-8 shrink-0 rounded-lg border border-slate-200"
                                style={{ backgroundColor: item.palette.primary }}
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="min-w-0 text-xs font-bold wrap-anywhere text-slate-900">
                                  {item.nameVi}
                                </span>
                                <span className="font-mono-num shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                  ×{quantity}
                                </span>
                              </div>
                              <div className="text-[11px] wrap-anywhere text-slate-500">{item.descriptionVi}</div>
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            {isPlacedHere ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                <Check className="h-3 w-3" aria-hidden="true" />
                                Đang ở ô này
                              </span>
                            ) : placedTotal > 0 ? (
                              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                Đang đặt ({placedTotal})
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#b44e1d]">Đặt vào ô</span>
                            )}
                          </div>
                        </button>
                        {instances.length > 0 && (
                          <label className="block px-2 py-1 text-xs wrap-anywhere text-slate-600">
                            Chọn bản thể {item.nameVi}
                            <select
                              className={`mt-1 w-full rounded border border-slate-300 bg-white p-1 text-xs ${FOCUS_RING}`}
                              disabled={saving}
                              value={isPlacedHere ? (placementAssets[selectedSlotId] ?? '') : ''}
                              onChange={(event) => {
                                if (event.target.value) void handleAssignItem(item.id, event.target.value);
                              }}
                            >
                              <option value="">Bản thể mặc định</option>
                              {instances.map((asset, index) => (
                                <option key={asset.assetId} value={asset.assetId}>
                                  Bản thể {index + 1} · +{asset.enhancement}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    );
                  })
                )}

                {nonDeskOwnedCount > 0 && (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                    {nonDeskOwnedCount} vật phẩm khác trong kho (thú cưng, trang phục, quà tặng…) không đặt được lên mặt
                    bàn.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export default DeskEditorModal;
