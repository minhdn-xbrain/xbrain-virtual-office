import { useMemo } from 'react';
import { Check, Hammer, Layers, MousePointerClick, Move, RotateCw, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  getObjectDefinitionById,
  getObjectDefinitionByItemId,
  supportsWallPlacement,
} from '../../../shared/world/objects';
import { evaluateObjectPermission } from '../../../shared/world/permissions';
import { DEFAULT_OFFICE_ZONE_DEFINITION, findWallSurfaceById } from '../../../shared/world/zone';
import { useCommerceStore } from '../../modules/commerce';
import { useCustomizationStore } from '../../modules/customization';
import { hasPermission, useIdentityStore } from '../../modules/identity';
import { useInventoryStore } from '../../modules/inventory';
import { evaluateLiveBuildPlacement, useBuildModeStore } from '../../world/store/useBuildModeStore';
import { useWorldProjection } from '../../world/store/useWorldProjection';
import { useWorldStore } from '../../world/store/useWorldStore';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { FOCUS_RING, getHudTheme } from './hudTheme';

/**
 * Role-aware Build Mode HUD:
 * - Administrators receive the full construction interface (object palette, tools, quotas, placement details).
 * - Employees receive a lightweight quickbar-driven placement bar without overwhelming admin construction controls.
 * Both flows execute through the exact same authoritative world command and permission pipeline.
 */
export function BuildModeBar() {
  const active = useBuildModeStore((s) => s.active);
  const quickPlacement = useBuildModeStore((s) => s.quickPlacement);
  const tool = useBuildModeStore((s) => s.tool);
  const selectedItemId = useBuildModeStore((s) => s.selectedItemId);
  const selectedObjectId = useBuildModeStore((s) => s.selectedObjectId);
  const previewPosition = useBuildModeStore((s) => s.previewPosition);
  const previewSurface = useBuildModeStore((s) => s.previewSurface);
  const previewWallSurfaceId = useBuildModeStore((s) => s.previewWallSurfaceId);
  const previewNormal = useBuildModeStore((s) => s.previewNormal);
  const rotationQuarterTurns = useBuildModeStore((s) => s.rotationQuarterTurns);
  const busy = useBuildModeStore((s) => s.busy);
  const lastErrorVi = useBuildModeStore((s) => s.lastErrorVi);

  const exitBuildMode = useBuildModeStore((s) => s.exitBuildMode);
  const selectPlaceItem = useBuildModeStore((s) => s.selectPlaceItem);
  const selectPlacedObject = useBuildModeStore((s) => s.selectPlacedObject);
  const startMoveSelected = useBuildModeStore((s) => s.startMoveSelected);
  const cancelMove = useBuildModeStore((s) => s.cancelMove);
  const rotatePreview = useBuildModeStore((s) => s.rotatePreview);
  const placeCurrentObject = useBuildModeStore((s) => s.placeCurrentObject);
  const moveSelectedObject = useBuildModeStore((s) => s.moveSelectedObject);
  const rotateSelectedObject = useBuildModeStore((s) => s.rotateSelectedObject);
  const removeSelectedObject = useBuildModeStore((s) => s.removeSelectedObject);

  const lightingMode = useWorldStore((s) => s.lightingMode);
  const sessionUser = useIdentityStore((s) => s.sessionUser);
  const inventory = useInventoryStore((s) => s.inventory);
  const catalogRevisions = useInventoryStore((s) => s.catalogRevisions);
  const deskLayouts = useCustomizationStore((s) => s.deskLayouts);
  const objects = useWorldProjection((s) => s.replicatedWorld.objects);
  const setActiveShopTab = useCommerceStore((s) => s.setActiveShopTab);
  const setActiveModal = useOfficeOverlayStore((s) => s.setActiveModal);

  const theme = getHudTheme(lightingMode);
  const isAdmin = hasPermission(sessionUser, 'admin.office.configure');
  const isEmployeeQuickMode = !isAdmin && quickPlacement;

  const placeableItems = useMemo(() => {
    const deskCounts = new Map<string, number>();
    if (sessionUser) {
      for (const layout of Object.values(deskLayouts)) {
        if (layout.ownerId !== sessionUser.id) continue;
        for (const itemId of Object.values(layout.slots)) {
          if (itemId) deskCounts.set(itemId, (deskCounts.get(itemId) ?? 0) + 1);
        }
      }
    }
    return inventory
      .map((entry) => {
        const def = getObjectDefinitionByItemId(entry.itemId, catalogRevisions);
        if (!def) return null;
        const available = Math.max(0, entry.quantity - (deskCounts.get(entry.itemId) ?? 0));
        if (available <= 0) return null;
        return {
          itemId: entry.itemId,
          nameVi: def.nameVi,
          available,
          wallSupported: supportsWallPlacement(def),
        };
      })
      .filter(
        (entry): entry is { itemId: string; nameVi: string; available: number; wallSupported: boolean } =>
          entry !== null,
      );
  }, [inventory, catalogRevisions, deskLayouts, sessionUser]);

  const selectedObject = useMemo(
    () => (selectedObjectId ? objects.find((obj) => obj.id === selectedObjectId) : undefined),
    [objects, selectedObjectId],
  );

  const selectedObjectDef = useMemo(
    () =>
      selectedObject
        ? getObjectDefinitionById(selectedObject.definitionId, catalogRevisions, selectedObject.itemDefinitionVersion)
        : undefined,
    [selectedObject, catalogRevisions],
  );

  const selectedPlaceDef = useMemo(
    () => (selectedItemId ? getObjectDefinitionByItemId(selectedItemId, catalogRevisions) : undefined),
    [selectedItemId, catalogRevisions],
  );

  const activeDef = tool === 'place' ? selectedPlaceDef : selectedObjectDef;

  const validation = useMemo(() => {
    if (!active) return null;
    void objects;
    return evaluateLiveBuildPlacement({
      tool,
      selectedItemId,
      selectedObjectId,
      previewPosition,
      previewSurface,
      previewWallSurfaceId,
      previewNormal,
      rotationQuarterTurns,
    });
  }, [
    active,
    tool,
    selectedItemId,
    selectedObjectId,
    previewPosition,
    previewSurface,
    previewWallSurfaceId,
    previewNormal,
    rotationQuarterTurns,
    objects,
  ]);

  if (!active) return null;

  const canMoveSelected = selectedObject
    ? evaluateObjectPermission(sessionUser, 'move', {
        zone: DEFAULT_OFFICE_ZONE_DEFINITION,
        object: selectedObject,
        definition: selectedObjectDef,
      })
    : { allowed: false, reasonVi: undefined };
  const canRemoveSelected = selectedObject
    ? evaluateObjectPermission(sessionUser, 'remove', {
        zone: DEFAULT_OFFICE_ZONE_DEFINITION,
        object: selectedObject,
        definition: selectedObjectDef,
      })
    : { allowed: false, reasonVi: undefined };

  const activeIsWall =
    tool === 'select' && selectedObject ? selectedObject.placementSurface === 'wall' : previewSurface === 'wall';
  const activeWallSurface = findWallSurfaceById(
    tool === 'select' && selectedObject ? selectedObject.wallSurfaceId : (previewWallSurfaceId ?? undefined),
  );
  const canRotateActive =
    !busy &&
    !activeIsWall &&
    (activeDef ? activeDef.placement.rotatable && activeDef.placement.allowedQuarterTurns.length > 1 : true) &&
    (tool !== 'select' || (Boolean(selectedObject) && canMoveSelected.allowed));

  const rotateTitle = activeIsWall
    ? 'Vật thể gắn tường tự động xoay theo mặt tường'
    : activeDef && !activeDef.placement.rotatable
      ? 'Vật thể này không hỗ trợ xoay'
      : 'Xoay 90° (Phím R hoặc T)';

  const surfaceBadgeLabel = activeIsWall ? 'Gắn tường' : 'Đặt sàn';
  const wallHintEligible = (tool === 'place' || tool === 'move') && supportsWallPlacement(activeDef);

  const statusText = lastErrorVi
    ? lastErrorVi
    : validation
      ? validation.ok
        ? activeIsWall
          ? `Hợp lệ trên ${activeWallSurface?.labelVi ?? 'tường'} (cao ${previewPosition.y.toFixed(1)}m) — Nhấn tường hoặc Đặt ngay`
          : `Hợp lệ (${previewPosition.x.toFixed(1)}, ${previewPosition.z.toFixed(1)}) · Góc ${rotationQuarterTurns * 90}° — Nhấn sàn 3D hoặc Đặt ngay`
        : validation.reasonVi
      : isEmployeeQuickMode
        ? 'Chọn vật phẩm ở thanh nhanh bên dưới để đặt, hoặc nhấn vào vật thể của bạn để chỉnh sửa.'
        : 'Chọn vật phẩm để đặt vào vùng xanh (hoặc tường xanh dương nếu hỗ trợ), hoặc nhấn vào vật thể đã đặt để chỉnh sửa.';

  // ── Streamlined Employee Quickbar Placement Mode ─────────────────────────
  if (isEmployeeQuickMode) {
    return (
      <section
        aria-label="Đặt vật phẩm nhanh"
        data-testid="build-mode-bar"
        data-mode="employee-quickbar"
        className={`pointer-events-auto flex w-[min(94vw,472px)] flex-col gap-1.5 rounded-2xl border px-3 py-2 shadow-xl ${theme.panelStrong}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-office-action text-white">
              <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className={`truncate text-xs font-bold ${theme.textPrimary}`}>
                  {selectedObject
                    ? (selectedObjectDef?.nameVi ?? selectedObject.itemId)
                    : (selectedPlaceDef?.nameVi ?? 'Đặt vật phẩm')}
                </span>
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                    activeIsWall
                      ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                      : 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                  }`}
                >
                  {surfaceBadgeLabel}
                </span>
              </div>
              {wallHintEligible && !activeIsWall && (
                <div className={`text-[10px] ${theme.textMuted}`}>Hỗ trợ đặt sàn hoặc gắn lên tường đặc</div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid="build-rotate-btn"
              disabled={!canRotateActive}
              onClick={() => {
                if (tool === 'select' && selectedObject) {
                  void rotateSelectedObject(1);
                } else {
                  rotatePreview(1);
                }
              }}
              title={rotateTitle}
              className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors disabled:opacity-40 ${FOCUS_RING} ${theme.buttonIdle}`}
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>{activeIsWall ? 'Khớp tường' : `${rotationQuarterTurns * 90}°`}</span>
              {!activeIsWall && (
                <kbd className={`hidden rounded px-1 py-0.5 font-mono text-[9px] sm:inline-block ${theme.kbd}`}>R</kbd>
              )}
            </button>

            {tool === 'place' && selectedItemId && (
              <button
                type="button"
                data-testid="build-confirm-place-btn"
                disabled={busy || !validation?.ok}
                onClick={() => void placeCurrentObject()}
                className={`flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 ${FOCUS_RING}`}
              >
                <Check className="h-3.5 w-3.5" />
                <span>{busy ? 'Đang đặt…' : 'Đặt ngay'}</span>
              </button>
            )}

            {selectedObject && tool === 'move' && (
              <>
                <button
                  type="button"
                  data-testid="build-confirm-move-btn"
                  disabled={busy || !validation?.ok}
                  onClick={() => void moveSelectedObject()}
                  className={`flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 ${FOCUS_RING}`}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Lưu</span>
                </button>
                <button
                  type="button"
                  data-testid="build-cancel-move-btn"
                  onClick={cancelMove}
                  className={`flex h-7 items-center rounded-lg px-2 text-[11px] font-semibold ${FOCUS_RING} ${theme.buttonIdle}`}
                >
                  Hủy
                </button>
              </>
            )}

            {selectedObject && tool === 'select' && (
              <>
                <button
                  type="button"
                  data-testid="build-start-move-btn"
                  disabled={busy || !canMoveSelected.allowed}
                  title={canMoveSelected.allowed ? 'Di chuyển vật thể' : canMoveSelected.reasonVi}
                  onClick={startMoveSelected}
                  className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold disabled:opacity-40 ${FOCUS_RING} ${theme.buttonIdle}`}
                >
                  <Move className="h-3.5 w-3.5" />
                  <span>Dời</span>
                </button>
                <button
                  type="button"
                  data-testid="build-remove-object-btn"
                  disabled={busy || !canRemoveSelected.allowed}
                  title={canRemoveSelected.allowed ? 'Gỡ bỏ và hoàn trả vào kho' : canRemoveSelected.reasonVi}
                  onClick={() => void removeSelectedObject()}
                  className={`flex h-7 items-center gap-1 rounded-lg bg-rose-600 px-2 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-40 ${FOCUS_RING}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Gỡ</span>
                </button>
              </>
            )}

            <button
              type="button"
              data-testid="build-exit-btn"
              onClick={exitBuildMode}
              title="Hủy đặt đồ (Esc)"
              className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${theme.buttonIdle}`}
            >
              <X className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Hủy</span>
            </button>
          </div>
        </div>

        <div
          data-testid="build-validation-status"
          className={`truncate text-[11px] font-medium ${
            lastErrorVi
              ? 'text-rose-600 dark:text-rose-400'
              : validation
                ? validation.ok
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
                : theme.textMuted
          }`}
        >
          {statusText}
        </div>
      </section>
    );
  }

  // ── Full Administrator Construction Panel ────────────────────────────────
  return (
    <section
      aria-label="Thanh công cụ chế độ xây dựng"
      data-testid="build-mode-bar"
      data-mode="admin"
      className={`pointer-events-auto flex w-[min(94vw,640px)] flex-col gap-2 rounded-2xl border p-2.5 shadow-xl ${theme.panelStrong}`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-office-action text-white">
            <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className={`text-xs font-bold ${theme.textPrimary}`}>Chế độ Xây dựng</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                  activeIsWall
                    ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                    : 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                }`}
              >
                {surfaceBadgeLabel}
              </span>
            </div>
            <div className={`text-[10px] ${theme.textMuted}`}>
              {DEFAULT_OFFICE_ZONE_DEFINITION.nameVi} · Lưới {DEFAULT_OFFICE_ZONE_DEFINITION.rules.buildGridSize}m ·{' '}
              {objects.length}/{DEFAULT_OFFICE_ZONE_DEFINITION.rules.maxObjects} vật thể
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="build-tool-select-btn"
            onClick={() => selectPlacedObject(selectedObjectId)}
            className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
              tool === 'select' ? theme.accentActive : theme.buttonIdle
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            <span>Chọn</span>
          </button>

          <button
            type="button"
            data-testid="build-rotate-btn"
            disabled={!canRotateActive}
            onClick={() => {
              if (tool === 'select' && selectedObject) {
                void rotateSelectedObject(1);
              } else {
                rotatePreview(1);
              }
            }}
            title={rotateTitle}
            className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors disabled:opacity-40 ${FOCUS_RING} ${theme.buttonIdle}`}
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>{activeIsWall ? 'Khớp tường' : `Xoay (${rotationQuarterTurns * 90}°)`}</span>
            {!activeIsWall && (
              <kbd className={`hidden rounded px-1 py-0.5 font-mono text-[9px] sm:inline-block ${theme.kbd}`}>R</kbd>
            )}
          </button>

          <button
            type="button"
            data-testid="build-exit-btn"
            onClick={exitBuildMode}
            title="Thoát chế độ xây dựng (B / Esc)"
            className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${theme.buttonIdle}`}
          >
            <X className="h-3.5 w-3.5" />
            <span>Thoát</span>
          </button>
        </div>
      </div>

      {/* Selected Placed Object Inspector */}
      {selectedObject ? (
        <div
          data-testid="build-selected-object-panel"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
            theme.isDark ? 'border-amber-500/40 bg-amber-950/35' : 'border-amber-300 bg-amber-50/90'
          }`}
        >
          <div className="min-w-0 leading-tight">
            <div className={`truncate text-xs font-bold ${theme.textPrimary}`}>
              {selectedObjectDef?.nameVi ?? selectedObject.itemId}
            </div>
            <div className={`text-[10px] ${theme.textMuted}`}>
              {selectedObject.ownerId === sessionUser?.id ? 'Vật thể của bạn' : `Chủ sở hữu: ${selectedObject.ownerId}`}{' '}
              · {selectedObject.placementSurface === 'wall' ? 'Tường' : 'Sàn'} · v{selectedObject.revision} · (
              {selectedObject.x.toFixed(1)}, {selectedObject.y.toFixed(1)}, {selectedObject.z.toFixed(1)})
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {tool === 'move' ? (
              <>
                <button
                  type="button"
                  data-testid="build-confirm-move-btn"
                  disabled={busy || !validation?.ok}
                  onClick={() => void moveSelectedObject()}
                  className={`flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 ${FOCUS_RING}`}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Lưu vị trí</span>
                </button>
                <button
                  type="button"
                  data-testid="build-cancel-move-btn"
                  onClick={cancelMove}
                  className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold ${FOCUS_RING} ${theme.buttonIdle}`}
                >
                  <span>Hủy</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="build-start-move-btn"
                  disabled={busy || !canMoveSelected.allowed}
                  title={canMoveSelected.allowed ? 'Di chuyển vật thể' : canMoveSelected.reasonVi}
                  onClick={startMoveSelected}
                  className={`flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-40 ${FOCUS_RING} ${theme.buttonIdle}`}
                >
                  <Move className="h-3.5 w-3.5" />
                  <span>Di chuyển</span>
                </button>
                <button
                  type="button"
                  data-testid="build-remove-object-btn"
                  disabled={busy || !canRemoveSelected.allowed}
                  title={canRemoveSelected.allowed ? 'Gỡ bỏ và hoàn trả vào kho' : canRemoveSelected.reasonVi}
                  onClick={() => void removeSelectedObject()}
                  className={`flex h-7 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-40 ${FOCUS_RING}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Gỡ bỏ</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Eligible Placeable Items Strip */
        <div className="flex flex-col gap-1.5">
          {placeableItems.length > 0 ? (
            <div data-testid="build-item-palette" className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {placeableItems.map((entry) => {
                const isSelected = tool === 'place' && selectedItemId === entry.itemId;
                return (
                  <button
                    key={entry.itemId}
                    type="button"
                    data-testid={`build-item-${entry.itemId}`}
                    onClick={() => selectPlaceItem(entry.itemId)}
                    title={
                      entry.wallSupported ? `${entry.nameVi} (Đặt sàn hoặc gắn tường)` : `${entry.nameVi} (Đặt sàn)`
                    }
                    className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                      isSelected
                        ? 'border-[#DF7138] bg-office-action text-white shadow-sm'
                        : `${theme.isDark ? 'border-slate-600/80' : 'border-[#D8BB8E]/80'} ${theme.buttonIdle}`
                    }`}
                  >
                    <span className="max-w-[132px] truncate">{entry.nameVi}</span>
                    {entry.wallSupported && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                        Tường
                      </span>
                    )}
                    <span
                      className={`rounded-md px-1 py-0.5 text-[10px] font-bold ${
                        isSelected ? 'bg-black/20 text-white' : theme.kbd
                      }`}
                    >
                      ×{entry.available}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-amber-400/60 px-2.5 py-1.5 text-[11px]">
              <span className={theme.textMuted}>Chưa có vật phẩm trang trí khả dụng trong kho để đặt.</span>
              <button
                type="button"
                onClick={() => {
                  exitBuildMode();
                  setActiveShopTab('shop');
                  setActiveModal('shop');
                }}
                className={`flex shrink-0 items-center gap-1 rounded-lg bg-office-action px-2.5 py-1 text-[11px] font-bold text-white hover:bg-office-action-hover ${FOCUS_RING}`}
              >
                <ShoppingBag className="h-3 w-3" />
                <span>Mở Cửa hàng</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Footer Status & Confirm Placement */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div
          data-testid="build-validation-status"
          className={`min-w-0 flex-1 truncate font-medium ${
            lastErrorVi
              ? 'text-rose-600 dark:text-rose-400'
              : validation
                ? validation.ok
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
                : theme.textMuted
          }`}
        >
          {statusText}
        </div>

        {tool === 'place' && selectedItemId && (
          <button
            type="button"
            data-testid="build-confirm-place-btn"
            disabled={busy || !validation?.ok}
            onClick={() => void placeCurrentObject()}
            className={`flex h-7 shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-45 ${FOCUS_RING}`}
          >
            <Check className="h-3.5 w-3.5" />
            <span>{busy ? 'Đang đặt…' : 'Đặt ngay'}</span>
          </button>
        )}
      </div>
    </section>
  );
}
