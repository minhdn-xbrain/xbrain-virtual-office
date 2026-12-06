import { useOfficeOverlayStore } from '../../../ui/overlay/useOfficeOverlayStore';
import { useCustomizationStore } from '../store/useCustomizationStore';
import { networkAdapter } from '../../../world/store/worldBindings';
import React, { useMemo, useRef, useState } from 'react';
import { Check, MapPin, Trash2, X } from 'lucide-react';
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
import type { DeskSlotId } from '../../../kernel/types/customization';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { SavedPresets } from './SavedPresets';

interface DeskEditorProps {
  playerId: string;
  nickname: string;
  inventory: InventoryEntry[];
  assets: readonly InventoryAsset[];
  getCatalogItemById: (itemId: string) => CatalogItem | undefined;
  openShop: () => void;
}

export const DeskEditorModal: React.FC<DeskEditorProps> = ({
  playerId,
  nickname,
  inventory,
  assets,
  getCatalogItemById,
  openShop,
}) => {
  const closeActiveModal = useOfficeOverlayStore((s) => s.closeActiveModal);
  const teleportToZone = useWorldStore((s) => s.teleportToZone);

  const claimedDeskId = useCustomizationStore((s) => s.claimedDeskId);
  const deskLayouts = useCustomizationStore((s) => s.deskLayouts);
  const claimDesk = useCustomizationStore((s) => s.claimDesk);
  const releaseDesk = useCustomizationStore((s) => s.releaseDesk);
  const saveDeskLayout = useCustomizationStore((s) => s.saveDeskLayout);
  const deskPresets = useCustomizationStore((s) => s.deskPresets);
  const manageDeskPreset = useCustomizationStore((s) => s.manageDeskPreset);
  const placementAssets = useCustomizationStore((s) => s.deskPlacementAssetIds);

  const claimableDesks = useMemo(() => getClaimableA02Desks(OFFICE_MAP_DATA.desks), []);

  const nearestDesk = useMemo(
    () => findNearestClaimableDesk(playerRuntime.x, playerRuntime.z, OFFICE_MAP_DATA.desks, 100),
    [],
  );

  const [selectedDeskToClaim, setSelectedDeskToClaim] = useState<string>(
    claimedDeskId ?? nearestDesk?.id ?? claimableDesks[0]?.id ?? 'desk-p1-n-0',
  );
  const [selectedSlotId, setSelectedSlotId] = useState<DeskSlotId>('slot_01');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const activeClaimedLayout = claimedDeskId ? (deskLayouts[claimedDeskId] ?? null) : null;
  const confirmedSlots = activeClaimedLayout?.slots ?? createEmptyDeskSlots();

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

  const ownedDecorItems = useMemo(() => {
    const list: CatalogItem[] = [];
    for (const entry of inventory) {
      if (entry.quantity <= 0) continue;
      if (!isItemDeskPlaceable(getCatalogItemById(entry.itemId))) continue;
      const item = getCatalogItemById(entry.itemId);
      if (item) list.push(item);
    }
    return list;
  }, [inventory, getCatalogItemById]);

  const handleClaimDesk = async (deskId: string) => {
    const res = await claimDesk(deskId, nickname || 'Bạn');
    if (res.ok && res.profile.claimedDeskId) {
      const nextLayout = res.world.deskLayouts[res.profile.claimedDeskId] ?? null;
      networkAdapter.updateLocalOfficeMetadata?.({ claimedDeskId: res.profile.claimedDeskId });
      networkAdapter.broadcastDeskLayout?.(nextLayout, res.profile.claimedDeskId);
    }
  };

  const handleReleaseDesk = async () => {
    if (savingRef.current) return;
    const prevDesk = claimedDeskId;
    const res = await releaseDesk();
    if (res.ok && prevDesk) {
      networkAdapter.updateLocalOfficeMetadata?.({ claimedDeskId: null });
      networkAdapter.broadcastDeskLayout?.(null, prevDesk);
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="desk-editor-modal-title"
      data-testid="desk-editor-modal"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeActiveModal();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div>
            <h2 id="desk-editor-modal-title" className="text-base font-bold text-slate-900">
              Bàn làm việc của tôi (My Desk A02)
            </h2>
            <p className="text-xs text-slate-600">
              Nhận 1 bàn riêng trong 50 bàn A02 và trang trí 8 ô mặt bàn với vật phẩm Voxel 3D
            </p>
          </div>
          <div className="flex items-center gap-2">
            {claimedDeskId && (
              <button
                type="button"
                data-testid="teleport-mydesk-btn"
                onClick={handleTeleportToMyDesk}
                className={`flex min-h-[36px] items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 ${FOCUS_RING}`}
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Tới bàn của tôi
              </button>
            )}
            <button
              type="button"
              data-testid="close-desk-editor-btn"
              aria-label="Đóng trình trang trí bàn"
              onClick={closeActiveModal}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[1.15fr_1fr]">
          {/* Left: Desk Claim & 8-Slot Visual Top-Down Schematic */}
          <div className="space-y-4">
            {/* Ownership bar */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">Trạng thái sở hữu</div>
                  <div className="text-sm font-bold text-slate-900" data-testid="claimed-desk-status">
                    {claimedDeskId
                      ? `Đang sở hữu: ${getDeskDisplayLabelVi(claimedDeskId)}`
                      : 'Chưa nhận bàn làm việc A02'}
                  </div>
                </div>
                {claimedDeskId && (
                  <button
                    type="button"
                    data-testid="release-desk-btn"
                    disabled={saving}
                    onClick={() => void handleReleaseDesk()}
                    className={`min-h-[34px] rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 ${FOCUS_RING}`}
                  >
                    Trả bàn
                  </button>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label htmlFor="desk-select-field" className="sr-only">
                  Chọn bàn A02
                </label>
                <select
                  id="desk-select-field"
                  value={selectedDeskToClaim}
                  onChange={(e) => setSelectedDeskToClaim(e.target.value)}
                  data-testid="desk-select-dropdown"
                  className={`min-h-[36px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 ${FOCUS_RING}`}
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
                <button
                  type="button"
                  data-testid="claim-desk-btn"
                  onClick={() => void handleClaimDesk(selectedDeskToClaim)}
                  className={`min-h-[36px] rounded-lg bg-[#223042] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
                >
                  {claimedDeskId ? 'Đổi sang bàn này' : 'Nhận bàn này'}
                </button>
              </div>
            </div>

            {(claimedDeskId || deskPresets.length > 0) && (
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
            )}

            {/* Visual 8-Slot Top-Down Desk Schematic */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Sơ đồ 8 ô trang trí mặt bàn (1.25m × 0.75m)</span>
                {claimedDeskId && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleClearAll()}
                    className={`flex min-h-[30px] items-center gap-1 rounded px-1.5 text-[11px] font-semibold text-slate-600 transition-colors hover:text-rose-700 ${FOCUS_RING}`}
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Dọn trống tất cả
                  </button>
                )}
              </div>

              {saving && (
                <p role="status" className="mb-2 text-xs text-slate-600">
                  Đang lưu bố cục bàn…
                </p>
              )}
              <div className="relative h-56 w-full rounded-xl border-2 border-[#b8956a] bg-[#e9d5b8] shadow-inner">
                {/* Center reserved monitor/keyboard zone */}
                <div className="pointer-events-none absolute left-1/2 top-1/2 flex h-20 w-36 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-lg border border-dashed border-slate-600/60 bg-slate-900/10 text-[10px] font-semibold text-slate-700">
                  <span>Màn hình &amp; Bàn phím</span>
                  <span className="text-[9px] text-slate-600">(Vùng cố định)</span>
                </div>

                {DESK_SLOT_DEFINITIONS.map((slot) => {
                  const placedId = confirmedSlots[slot.id];
                  const placedItem = placedId ? getCatalogItemById(placedId) : null;
                  const isSelected = selectedSlotId === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={!claimedDeskId}
                      data-testid={`desk-slot-${slot.id}`}
                      title={!claimedDeskId ? 'Hãy nhận bàn A02 trước khi chọn ô' : slot.labelVi}
                      onClick={() => setSelectedSlotId(slot.id)}
                      style={{
                        left: `${slot.uiX}%`,
                        top: `${slot.uiY}%`,
                      }}
                      className={`absolute flex h-11 w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-lg border-2 px-1 text-center transition-all ${FOCUS_RING} ${
                        isSelected
                          ? 'z-10 border-blue-600 bg-blue-50 shadow-md ring-2 ring-blue-300'
                          : placedItem
                            ? 'border-emerald-600 bg-white/95 text-slate-900'
                            : 'border-dashed border-slate-600/60 bg-white/75 text-slate-700 hover:bg-white'
                      } disabled:opacity-55`}
                    >
                      {placedItem ? (
                        <>
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: placedItem.palette.primary }}
                          />
                          <span className="mt-0.5 w-full truncate text-[9px] font-bold text-slate-900">
                            {placedItem.nameVi}
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] font-semibold">Ô {slot.id.slice(-2)}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-600">
                <span>
                  Đang chọn:{' '}
                  <strong className="text-slate-900">
                    {DESK_SLOT_DEFINITIONS.find((s) => s.id === selectedSlotId)?.labelVi}
                  </strong>
                </span>
                <span>Mép trước (người ngồi)</span>
              </div>
            </div>
          </div>

          {/* Right: Owned Desk Decor Picker */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800">Đồ trang trí trong kho ({ownedDecorItems.length})</h3>
              <button
                type="button"
                onClick={openShop}
                className={`rounded px-1.5 py-0.5 text-xs font-semibold text-blue-700 hover:underline ${FOCUS_RING}`}
              >
                + Mua thêm ở Cửa hàng
              </button>
            </div>

            {!claimedDeskId ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs text-slate-600">
                <p>Hãy nhấn &ldquo;Nhận bàn này&rdquo; bên trái trước khi đặt đồ trang trí lên 8 ô mặt bàn.</p>
                <button
                  type="button"
                  onClick={() => void handleClaimDesk(selectedDeskToClaim)}
                  className={`min-h-[36px] rounded-lg bg-[#223042] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
                >
                  Nhận nhanh bàn gợi ý
                </button>
              </div>
            ) : (
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                <button
                  type="button"
                  disabled={saving}
                  data-testid="desk-slot-clear-btn"
                  onClick={() => void handleAssignItem(null)}
                  className={`flex min-h-[38px] w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                    confirmedSlots[selectedSlotId] === null
                      ? 'border-blue-500 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>Để trống ô này</span>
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
                      className={`min-h-[34px] rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-700 ${FOCUS_RING}`}
                    >
                      Mở Cửa hàng đồ trang trí
                    </button>
                  </div>
                ) : (
                  ownedDecorItems.map((item) => {
                    const isPlacedHere = confirmedSlots[selectedSlotId] === item.id;
                    const instances = assets.filter((asset) => asset.itemId === item.id && asset.kind === 'instance');
                    return (
                      <div key={item.id}>
                        <button
                          type="button"
                          disabled={saving}
                          data-testid={`assign-decor-${item.id}`}
                          onClick={() => void handleAssignItem(item.id)}
                          className={`flex min-h-[44px] w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${FOCUS_RING} ${
                            isPlacedHere
                              ? 'border-emerald-600 bg-emerald-50'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-5 w-5 shrink-0 rounded-md border border-slate-200"
                              style={{ backgroundColor: item.palette.primary }}
                            />
                            <div>
                              <div className="text-xs font-bold text-slate-900">{item.nameVi}</div>
                              <div className="text-[11px] text-slate-600">{item.descriptionVi}</div>
                            </div>
                          </div>
                          {isPlacedHere && <Check className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />}
                        </button>
                        {instances.length > 0 && (
                          <label className="block px-2 py-1 text-xs">
                            Đặt hoặc di chuyển bản thể {item.nameVi}
                            <select
                              className={`mt-1 w-full rounded border border-slate-300 bg-white p-1 ${FOCUS_RING}`}
                              disabled={saving}
                              value={isPlacedHere ? (placementAssets[selectedSlotId] ?? '') : ''}
                              onChange={(event) => {
                                if (event.target.value) void handleAssignItem(item.id, event.target.value);
                              }}
                            >
                              <option value="">Chọn bản thể</option>
                              {instances.map((asset) => (
                                <option key={asset.assetId} value={asset.assetId}>
                                  +{asset.enhancement} · {asset.assetId.slice(-8)}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>

        {/* Consistent Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-white px-5 py-2.5 text-xs text-slate-600">
          <span>Nhấn Esc để đóng trình trang trí bàn</span>
          <button
            type="button"
            onClick={closeActiveModal}
            className={`min-h-[34px] rounded-lg bg-[#223042] px-3.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeskEditorModal;
