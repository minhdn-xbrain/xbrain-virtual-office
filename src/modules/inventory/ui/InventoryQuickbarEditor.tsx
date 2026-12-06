import { useState } from 'react';
import { X } from 'lucide-react';
import type { CatalogRevision } from '../../../kernel/types/catalogManagement';
import { MAX_INVENTORY_QUICKBAR } from '../../../kernel/types/inventory';
import type { ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { getItemDefinition } from '../domain/itemCatalog';
import { ItemVoxelBadge } from './PetManagerTab';

export const INVENTORY_ITEM_DRAG_TYPE = 'application/x-office-item';
export const QUICKBAR_SLOT_DRAG_TYPE = 'application/x-office-quickbar-slot';

interface InventoryQuickbarEditorProps {
  quickbarItemIds: readonly string[];
  catalogRevisions: readonly CatalogRevision[];
  selectedItem: ItemDefinition | undefined;
  busy: boolean;
  onAssignSlot: (itemId: string, targetIndex: number) => void;
  onReorderSlot: (fromIndex: number, toIndex: number) => void;
  onRemoveItem: (itemId: string) => void;
  onSelectItem: (itemId: string) => void;
}

export function InventoryQuickbarEditor({
  quickbarItemIds,
  catalogRevisions,
  selectedItem,
  busy,
  onAssignSlot,
  onReorderSlot,
  onRemoveItem,
  onSelectItem,
}: InventoryQuickbarEditorProps) {
  const [dragOverSlot, setDragOverSlot] = useState<number | null>(null);

  return (
    <section
      aria-label="Chỉnh sửa thanh nhanh"
      data-testid="inventory-quickbar-editor"
      className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-white p-3"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-slate-900">Thanh nhanh</h3>
        <span className="truncate text-[11px] text-slate-500">
          Kéo vật phẩm vào ô hoặc kéo giữa các ô để sắp xếp
        </span>
      </div>

      <div className="grid min-w-0 grid-cols-4 gap-1.5 sm:grid-cols-8">
        {Array.from({ length: MAX_INVENTORY_QUICKBAR }, (_, index) => {
          const itemId = quickbarItemIds[index];
          const pinned = itemId ? getItemDefinition(itemId, catalogRevisions) : undefined;
          const isDropTarget = dragOverSlot === index;
          const isSelected = Boolean(itemId && selectedItem?.id === itemId);

          return (
            <div
              key={index}
              data-testid={`quickbar-editor-slot-${index + 1}`}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (dragOverSlot !== index) setDragOverSlot(index);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDragOverSlot((prev) => (prev === index ? null : prev));
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragOverSlot(null);
                const fromSlotRaw = event.dataTransfer.getData(QUICKBAR_SLOT_DRAG_TYPE);
                if (fromSlotRaw !== '') {
                  const fromSlot = Number(fromSlotRaw);
                  if (Number.isInteger(fromSlot)) {
                    onReorderSlot(fromSlot, index);
                    return;
                  }
                }
                const draggedItemId = event.dataTransfer.getData(INVENTORY_ITEM_DRAG_TYPE);
                if (draggedItemId) {
                  onAssignSlot(draggedItemId, index);
                }
              }}
              className="group relative min-w-0"
            >
              <button
                type="button"
                draggable={Boolean(itemId)}
                disabled={busy}
                aria-label={
                  pinned
                    ? `Ô ${index + 1}: ${pinned.nameVi}`
                    : selectedItem
                      ? `Ô ${index + 1} trống · Nhấn để ghim ${selectedItem.nameVi}`
                      : `Ô ${index + 1} trống`
                }
                title={
                  pinned
                    ? `Ô ${index + 1}: ${pinned.nameVi} (Kéo để đổi vị trí, Delete để bỏ ghim)`
                    : selectedItem
                      ? `Ô ${index + 1} trống · Nhấn để ghim ${selectedItem.nameVi}`
                      : `Ô ${index + 1} trống`
                }
                onDragStart={(event) => {
                  if (!itemId) return;
                  event.dataTransfer.setData(INVENTORY_ITEM_DRAG_TYPE, itemId);
                  event.dataTransfer.setData(QUICKBAR_SLOT_DRAG_TYPE, String(index));
                  event.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={() => setDragOverSlot(null)}
                onClick={() => {
                  if (pinned && itemId) {
                    onSelectItem(itemId);
                  } else if (selectedItem) {
                    onAssignSlot(selectedItem.id, index);
                  }
                }}
                onKeyDown={(event) => {
                  if (!itemId) return;
                  if (event.key === 'Delete' || event.key === 'Backspace') {
                    event.preventDefault();
                    onRemoveItem(itemId);
                  } else if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    onReorderSlot(index, Math.max(0, index - 1));
                  } else if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    onReorderSlot(index, Math.min(quickbarItemIds.length - 1, index + 1));
                  }
                }}
                className={`relative flex aspect-square w-full min-w-0 items-center justify-center overflow-hidden rounded-lg border transition-all ${FOCUS_RING} ${
                  isDropTarget
                    ? 'border-[#DF7138] bg-[#fff4ec] ring-2 ring-[#DF7138]/40'
                    : isSelected
                      ? 'border-[#DF7138] bg-[#fffaf6] ring-1 ring-[#DF7138]/50'
                      : pinned
                        ? 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50'
                        : 'border-dashed border-slate-300 bg-slate-50/75 text-slate-400 hover:border-[#DF7138]/60 hover:bg-[#fffaf6]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1 left-1 z-10 font-mono-num text-[10px] font-bold leading-none ${
                    isSelected || isDropTarget ? 'text-[#DF7138]' : 'text-slate-500'
                  }`}
                >
                  {index + 1}
                </span>

                {pinned ? (
                  <div className="pointer-events-none">
                    <ItemVoxelBadge item={pinned} compact />
                  </div>
                ) : (
                  <span className="sr-only">Trống</span>
                )}
              </button>

              {pinned && itemId && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Bỏ ghim ${pinned.nameVi} khỏi ô ${index + 1}`}
                  title={`Bỏ ghim ${pinned.nameVi}`}
                  data-testid={`quickbar-remove-slot-${index + 1}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemoveItem(itemId);
                  }}
                  className={`absolute -top-1 -right-1 z-20 flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 opacity-0 shadow-sm transition-opacity hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 ${FOCUS_RING}`}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
