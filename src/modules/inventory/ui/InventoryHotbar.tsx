import { useInventoryStore } from '../store/useInventoryStore';
import { getItemDefinition } from '../domain/itemCatalog';
import { ItemVoxelBadge } from './PetManagerTab';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { HOTBAR_SLOT_INDICES, type HotbarSlotIndex } from '../../../ui/hud/hotbarLogic';

export interface InventoryHotbarProps {
  activeSlot: HotbarSlotIndex | null;
  isDark: boolean;
  onSelectSlot: (slot: HotbarSlotIndex) => void;
  onHoverItemChange: (itemName: string | null) => void;
  onOpenInventory: () => void;
}

/**
 * Renders the 4 fixed Minecraft-style Quick Item Hotbar slots (1–4)
 * inside the unified 6-slot Bottom Dock.
 */
export function InventoryHotbar({
  activeSlot,
  isDark,
  onSelectSlot,
  onHoverItemChange,
  onOpenInventory,
}: InventoryHotbarProps) {
  const quickbarItemIds = useInventoryStore((state) => state.quickbarItemIds);
  const inventory = useInventoryStore((state) => state.inventory);
  const revisions = useInventoryStore((state) => state.catalogRevisions);

  return (
    <div className="flex items-center gap-1 lg:gap-1.5" role="group" aria-label="Ô vật phẩm nhanh 1 đến 4">
      {HOTBAR_SLOT_INDICES.map((slotIndex) => {
        const itemId = quickbarItemIds[slotIndex];
        const definition = itemId ? getItemDefinition(itemId, revisions) : undefined;
        const quantity = itemId ? (inventory.find((entry) => entry.itemId === itemId)?.quantity ?? 0) : 0;
        const isPopulated = Boolean(definition && quantity > 0);
        const isActive = activeSlot === slotIndex;
        const slotNumber = slotIndex + 1;

        const ariaLabel = isPopulated && definition
          ? `${definition.nameVi} (Ô ${slotNumber}${quantity > 1 ? `, số lượng ${quantity}` : ''})`
          : `Ô thanh nhanh ${slotNumber} (trống)`;

        const slotClasses = isActive
          ? isDark
            ? 'border-[#DF7138] bg-[#DF7138]/20 ring-2 ring-[#DF7138]/45 shadow-sm'
            : 'border-[#DF7138] bg-[#fff1e8] ring-2 ring-[#DF7138]/35 shadow-sm'
          : isPopulated
            ? isDark
              ? 'border-slate-600/90 bg-slate-800/90 hover:border-slate-400 hover:bg-slate-800'
              : 'border-[#D8BB8E]/80 bg-white/95 hover:border-[#DF7138]/70 hover:bg-[#fffaf4]'
            : isDark
              ? 'border-slate-700/80 bg-slate-800/55 hover:border-slate-500/80 hover:bg-slate-800/80'
              : 'border-[#D8BB8E]/55 bg-[#f3ede2]/75 hover:border-[#D8BB8E] hover:bg-[#efe6d8]';

        return (
          <button
            key={slotNumber}
            type="button"
            data-testid={`hotbar-slot-${slotNumber}`}
            data-slot-index={slotIndex}
            data-active={isActive ? 'true' : 'false'}
            data-populated={isPopulated ? 'true' : 'false'}
            aria-label={ariaLabel}
            aria-pressed={isActive}
            onClick={(e) => {
              onSelectSlot(slotIndex);
              e.currentTarget.blur();
            }}
            onDoubleClick={() => {
              if (isPopulated) {
                onOpenInventory();
              }
            }}
            onMouseEnter={() => onHoverItemChange(isPopulated && definition ? definition.nameVi : null)}
            onMouseLeave={() => onHoverItemChange(null)}
            onFocus={() => onHoverItemChange(isPopulated && definition ? definition.nameVi : null)}
            onBlur={() => onHoverItemChange(null)}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all duration-150 lg:h-11 lg:w-11 ${FOCUS_RING} ${slotClasses}`}
          >
            {/* Subtle corner keybind label (1-4) */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0.5 left-1 z-10 font-mono-num text-[9px] font-bold leading-none ${
                isActive
                  ? 'text-[#DF7138]'
                  : isDark
                    ? 'text-slate-400'
                    : 'text-[#626568]/85'
              }`}
            >
              {slotNumber}
            </span>

            {isPopulated && definition ? (
              <>
                <div className="pointer-events-none scale-[0.88] lg:scale-95">
                  <ItemVoxelBadge item={definition} compact />
                </div>
                {quantity > 1 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none font-mono-num absolute right-0.5 bottom-0.5 rounded bg-slate-900/90 px-1 text-[9px] font-bold leading-tight text-white"
                  >
                    {quantity}
                  </span>
                )}
              </>
            ) : (
              <span
                aria-hidden="true"
                className={`pointer-events-none h-1.5 w-1.5 rounded-full transition-opacity ${
                  isActive
                    ? 'bg-[#DF7138]/75 opacity-100'
                    : isDark
                      ? 'bg-slate-600/50 opacity-70'
                      : 'bg-[#D8BB8E]/70 opacity-75'
                }`}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
