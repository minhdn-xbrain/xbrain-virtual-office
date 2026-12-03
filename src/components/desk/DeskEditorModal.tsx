import React, { useEffect, useMemo, useState } from 'react';
import { Check, MapPin, Trash2, X } from 'lucide-react';
import { getCatalogItemById } from '../../config/itemCatalog';
import {
  DESK_SLOT_DEFINITIONS,
  createEmptyDeskSlots,
  findNearestClaimableDesk,
  getClaimableA02Desks,
  getDeskDisplayLabelVi,
  isItemDeskPlaceable,
} from '../../engine/deskSystem';
import { playerRuntime } from '../../engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../../map/officeMapData';
import { useEconomyStore } from '../../store/useEconomyStore';
import { networkAdapter, useGameStore } from '../../store/useGameStore';
import type { CatalogItem, DeskSlotId } from '../../types/v2';

export const DeskEditorModal: React.FC = () => {
  const closeActiveModal = useGameStore((s) => s.closeActiveModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const teleportToZone = useGameStore((s) => s.teleportToZone);
  const nickname = useGameStore((s) => s.nickname);

  const profile = useEconomyStore((s) => s.profile);
  const world = useEconomyStore((s) => s.world);
  const claimDesk = useEconomyStore((s) => s.claimDesk);
  const releaseDesk = useEconomyStore((s) => s.releaseDesk);
  const saveDeskLayout = useEconomyStore((s) => s.saveDeskLayout);
  const setActiveShopTab = useEconomyStore((s) => s.setActiveShopTab);

  const claimableDesks = useMemo(() => getClaimableA02Desks(OFFICE_MAP_DATA.desks), []);

  const nearestDesk = useMemo(
    () => findNearestClaimableDesk(playerRuntime.x, playerRuntime.z, OFFICE_MAP_DATA.desks, 100),
    [],
  );

  const [selectedDeskToClaim, setSelectedDeskToClaim] = useState<string>(
    profile.claimedDeskId ?? nearestDesk?.id ?? claimableDesks[0]?.id ?? 'desk-p1-n-0',
  );
  const [selectedSlotId, setSelectedSlotId] = useState<DeskSlotId>('slot_01');
  const [draftSlots, setDraftSlots] = useState<Record<DeskSlotId, string | null>>(() => {
    const existing = profile.claimedDeskId ? world.deskLayouts[profile.claimedDeskId] : null;
    return existing ? { ...existing.slots } : createEmptyDeskSlots();
  });

  const activeClaimedLayout = profile.claimedDeskId
    ? world.deskLayouts[profile.claimedDeskId] ?? null
    : null;

  useEffect(() => {
    if (activeClaimedLayout) {
      setDraftSlots({ ...activeClaimedLayout.slots });
    } else {
      setDraftSlots(createEmptyDeskSlots());
    }
  }, [activeClaimedLayout]);

  const ownedDecorItems = useMemo(() => {
    const list: CatalogItem[] = [];
    for (const entry of profile.inventory) {
      if (entry.quantity <= 0) continue;
      if (!isItemDeskPlaceable(entry.itemId)) continue;
      const item = getCatalogItemById(entry.itemId);
      if (item) list.push(item);
    }
    return list;
  }, [profile.inventory]);

  const handleClaimDesk = async (deskId: string) => {
    const res = await claimDesk(deskId, nickname || 'Bạn');
    if (res.ok && res.profile.claimedDeskId) {
      const nextLayout = res.world.deskLayouts[res.profile.claimedDeskId] ?? null;
      networkAdapter.updateLocalV2Meta?.({ claimedDeskId: res.profile.claimedDeskId });
      networkAdapter.broadcastDeskLayout?.(nextLayout, res.profile.claimedDeskId);
    }
  };

  const handleReleaseDesk = async () => {
    const prevDesk = profile.claimedDeskId;
    const res = await releaseDesk();
    if (res.ok && prevDesk) {
      networkAdapter.updateLocalV2Meta?.({ claimedDeskId: null });
      networkAdapter.broadcastDeskLayout?.(null, prevDesk);
    }
  };

  const handleAssignItem = async (itemId: string | null) => {
    if (!profile.claimedDeskId) return;
    const nextSlots: Record<DeskSlotId, string | null> = {
      ...draftSlots,
      [selectedSlotId]: itemId,
    };
    setDraftSlots(nextSlots);
    const res = await saveDeskLayout(profile.claimedDeskId, nextSlots);
    if (res.ok) {
      const updated = res.world.deskLayouts[profile.claimedDeskId] ?? null;
      networkAdapter.broadcastDeskLayout?.(updated, profile.claimedDeskId);
    }
  };

  const handleClearAll = async () => {
    if (!profile.claimedDeskId) return;
    const empty = createEmptyDeskSlots();
    setDraftSlots(empty);
    const res = await saveDeskLayout(profile.claimedDeskId, empty);
    if (res.ok) {
      const updated = res.world.deskLayouts[profile.claimedDeskId] ?? null;
      networkAdapter.broadcastDeskLayout?.(updated, profile.claimedDeskId);
    }
  };

  const handleTeleportToMyDesk = () => {
    const deskId = profile.claimedDeskId;
    if (!deskId) {
      teleportToZone('A02');
      closeActiveModal();
      return;
    }
    const desk = OFFICE_MAP_DATA.desks.find((d) => d.id === deskId);
    if (desk) {
      // Stand safely in front of claimed desk (+Z in local desk space)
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
      data-testid="desk-editor-modal"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeActiveModal();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Bàn làm việc của tôi (My Desk A02)
            </h2>
            <p className="text-xs text-slate-500">
              Nhận 1 bàn riêng trong 50 bàn A02 và trang trí 8 ô mặt bàn với vật phẩm Voxel 3D
            </p>
          </div>
          <div className="flex items-center gap-2">
            {profile.claimedDeskId && (
              <button
                type="button"
                data-testid="teleport-mydesk-btn"
                onClick={handleTeleportToMyDesk}
                className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <MapPin className="h-3.5 w-3.5" />
                Tới bàn của tôi
              </button>
            )}
            <button
              type="button"
              data-testid="close-desk-editor-btn"
              onClick={closeActiveModal}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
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
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    Trạng thái sở hữu
                  </div>
                  <div className="text-sm font-bold text-slate-900" data-testid="claimed-desk-status">
                    {profile.claimedDeskId
                      ? `Đang sở hữu: ${getDeskDisplayLabelVi(profile.claimedDeskId)}`
                      : 'Chưa nhận bàn làm việc A02'}
                  </div>
                </div>
                {profile.claimedDeskId && (
                  <button
                    type="button"
                    data-testid="release-desk-btn"
                    onClick={() => void handleReleaseDesk()}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    Trả bàn
                  </button>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  value={selectedDeskToClaim}
                  onChange={(e) => setSelectedDeskToClaim(e.target.value)}
                  data-testid="desk-select-dropdown"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  {claimableDesks.map((d) => {
                    const holder = world.deskLayouts[d.id];
                    const suffix = holder
                      ? holder.ownerId === profile.playerId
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
                  className="rounded-lg bg-[#223042] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#192433]"
                >
                  {profile.claimedDeskId ? 'Đổi sang bàn này' : 'Nhận bàn này'}
                </button>
              </div>
            </div>

            {/* Visual 8-Slot Top-Down Desk Schematic */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  Sơ đồ 8 ô trang trí mặt bàn (1.25m × 0.75m)
                </span>
                {profile.claimedDeskId && (
                  <button
                    type="button"
                    onClick={() => void handleClearAll()}
                    className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                    Dọn trống tất cả
                  </button>
                )}
              </div>

              <div className="relative h-56 w-full rounded-xl border-2 border-[#b8956a] bg-[#e9d5b8] shadow-inner">
                {/* Center reserved monitor/keyboard zone */}
                <div className="pointer-events-none absolute left-1/2 top-1/2 flex h-20 w-36 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-lg border border-dashed border-slate-500/50 bg-slate-800/10 text-[10px] font-semibold text-slate-600">
                  <span>Màn hình &amp; Bàn phím</span>
                  <span className="text-[9px] opacity-75">(Vùng cố định)</span>
                </div>

                {DESK_SLOT_DEFINITIONS.map((slot) => {
                  const placedId = draftSlots[slot.id];
                  const placedItem = placedId ? getCatalogItemById(placedId) : null;
                  const isSelected = selectedSlotId === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={!profile.claimedDeskId}
                      data-testid={`desk-slot-${slot.id}`}
                      onClick={() => setSelectedSlotId(slot.id)}
                      style={{
                        left: `${slot.uiX}%`,
                        top: `${slot.uiY}%`,
                      }}
                      className={`absolute flex h-11 w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-lg border-2 px-1 text-center transition-all ${
                        isSelected
                          ? 'z-10 border-blue-600 bg-blue-50 shadow-md ring-2 ring-blue-300'
                          : placedItem
                            ? 'border-emerald-500 bg-white/95 text-slate-800'
                            : 'border-dashed border-slate-500/60 bg-white/65 text-slate-500 hover:bg-white'
                      } disabled:opacity-50`}
                    >
                      {placedItem ? (
                        <>
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: placedItem.palette.primary }}
                          />
                          <span className="mt-0.5 w-full truncate text-[9px] font-bold text-slate-800">
                            {placedItem.nameVi}
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] font-semibold">
                          Ô {slot.id.slice(-2)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  Đang chọn:{' '}
                  <strong className="text-slate-800">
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
              <h3 className="text-xs font-bold text-slate-800">
                Đồ trang trí trong kho ({ownedDecorItems.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setActiveShopTab('shop');
                  setActiveModal('shop');
                }}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                + Mua thêm ở Cửa hàng
              </button>
            </div>

            {!profile.claimedDeskId ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                Hãy nhấn &ldquo;Nhận bàn này&rdquo; bên trái trước khi đặt đồ trang trí lên 8 ô mặt bàn.
              </div>
            ) : (
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                <button
                  type="button"
                  data-testid="desk-slot-clear-btn"
                  onClick={() => void handleAssignItem(null)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold ${
                    draftSlots[selectedSlotId] === null
                      ? 'border-blue-500 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span>Để trống ô này</span>
                  {draftSlots[selectedSlotId] === null && <Check className="h-3.5 w-3.5" />}
                </button>

                {ownedDecorItems.map((item) => {
                  const isPlacedHere = draftSlots[selectedSlotId] === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`assign-decor-${item.id}`}
                      onClick={() => void handleAssignItem(item.id)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                        isPlacedHere
                          ? 'border-emerald-500 bg-emerald-50'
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
                          <div className="text-[10px] text-slate-500">{item.descriptionVi}</div>
                        </div>
                      </div>
                      {isPlacedHere && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DeskEditorModal;
