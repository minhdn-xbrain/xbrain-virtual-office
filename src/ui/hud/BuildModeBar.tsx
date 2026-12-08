import { useMemo } from 'react';
import { Check, Hammer, MousePointerClick, Move, RotateCw, ShoppingBag, Trash2, X } from 'lucide-react';
import { getObjectDefinitionById, getObjectDefinitionByItemId } from '../../../shared/world/objects';
import { evaluateObjectPermission } from '../../../shared/world/permissions';
import { DEFAULT_OFFICE_ZONE_DEFINITION } from '../../../shared/world/zone';
import { useCommerceStore } from '../../modules/commerce';
import { useCustomizationStore } from '../../modules/customization';
import { useIdentityStore } from '../../modules/identity';
import { useInventoryStore } from '../../modules/inventory';
import { evaluateLiveBuildPlacement, useBuildModeStore } from '../../world/store/useBuildModeStore';
import { useWorldProjection } from '../../world/store/useWorldProjection';
import { useWorldStore } from '../../world/store/useWorldStore';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { FOCUS_RING, getHudTheme } from './hudTheme';

/**
 * Compact Corporate Cozy Build Mode HUD bar.
 * Integrates with existing inventory ownership, 3D ghost previews, and authoritative world commands.
 */
export function BuildModeBar() {
  const active = useBuildModeStore((s) => s.active);
  const tool = useBuildModeStore((s) => s.tool);
  const selectedItemId = useBuildModeStore((s) => s.selectedItemId);
  const selectedObjectId = useBuildModeStore((s) => s.selectedObjectId);
  const previewPosition = useBuildModeStore((s) => s.previewPosition);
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
        return { itemId: entry.itemId, nameVi: def.nameVi, available };
      })
      .filter((entry): entry is { itemId: string; nameVi: string; available: number } => entry !== null);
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

  const validation = useMemo(() => {
    if (!active) return null;
    void objects;
    return evaluateLiveBuildPlacement({
      tool,
      selectedItemId,
      selectedObjectId,
      previewPosition,
      rotationQuarterTurns,
    });
  }, [active, tool, selectedItemId, selectedObjectId, previewPosition, rotationQuarterTurns, objects]);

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

  return (
    <section
      aria-label="Thanh công cụ chế độ xây dựng"
      data-testid="build-mode-bar"
      className={`pointer-events-auto flex w-[min(94vw,640px)] flex-col gap-2 rounded-2xl border p-2.5 shadow-xl ${theme.panelStrong}`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#DF7138] text-white">
            <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <div className={`text-xs font-bold ${theme.textPrimary}`}>Chế độ Xây dựng</div>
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
            disabled={busy || (tool === 'select' && (!selectedObject || !canMoveSelected.allowed))}
            onClick={() => {
              if (tool === 'select' && selectedObject) {
                void rotateSelectedObject(1);
              } else {
                rotatePreview(1);
              }
            }}
            title="Xoay 90° (Phím T)"
            className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors disabled:opacity-40 ${FOCUS_RING} ${theme.buttonIdle}`}
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>Xoay ({rotationQuarterTurns * 90}°)</span>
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
              · v{selectedObject.revision} · ({selectedObject.x.toFixed(1)}, {selectedObject.z.toFixed(1)})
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
                    className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                      isSelected
                        ? 'border-[#DF7138] bg-[#DF7138] text-white shadow-sm'
                        : `${theme.isDark ? 'border-slate-600/80' : 'border-[#D8BB8E]/80'} ${theme.buttonIdle}`
                    }`}
                  >
                    <span className="max-w-[132px] truncate">{entry.nameVi}</span>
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
                className={`flex shrink-0 items-center gap-1 rounded-lg bg-[#DF7138] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#c85e2a] ${FOCUS_RING}`}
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
          {lastErrorVi
            ? lastErrorVi
            : validation
              ? validation.ok
                ? `Hợp lệ (${previewPosition.x.toFixed(1)}, ${previewPosition.z.toFixed(1)}) — Nhấn sàn 3D hoặc nút Đặt ngay`
                : validation.reasonVi
              : 'Chọn vật phẩm để đặt vào vùng xanh, hoặc nhấn vào vật thể đã đặt để chỉnh sửa.'}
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
