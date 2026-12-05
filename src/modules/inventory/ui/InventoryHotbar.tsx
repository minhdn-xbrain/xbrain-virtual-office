import { useState } from 'react';
import { Grid3X3 } from 'lucide-react';
import { useInventoryStore } from '../store/useInventoryStore';
import { getItemDefinition } from '../domain/itemCatalog';
import { ItemVoxelBadge } from './PetManagerTab';

export function InventoryHotbar({ openInventory, openDesk }: { openInventory: () => void; openDesk: () => void }) {
  const items = useInventoryStore((state) => state.quickbarItemIds);
  const inventory = useInventoryStore((state) => state.inventory);
  const revisions = useInventoryStore((state) => state.catalogRevisions);
  const selected = useInventoryStore((state) => state.selectedItemId);
  const [actionsOpen, setActionsOpen] = useState(false);
  const item = actionsOpen && items.includes(selected ?? '') ? getItemDefinition(selected!, revisions) : undefined;
  return (
    <div className="relative flex items-center gap-1">
      {item && <div className="absolute bottom-full left-1/2 mb-2 min-w-40 -translate-x-1/2 rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-800 shadow-lg">
        <strong className="block px-1 pb-1">{item.nameVi}</strong>
        <button type="button" className="block min-h-8 w-full text-left hover:underline" onClick={() => { setActionsOpen(false); openInventory(); }}>Mở vật phẩm</button>
        {item.capabilities.place && <button type="button" className="block min-h-8 w-full text-left hover:underline"
          onClick={() => { setActionsOpen(false); openDesk(); }}>Đặt lên bàn</button>}
      </div>}
      {items.map((id) => {
        const definition = getItemDefinition(id, revisions);
        const quantity = inventory.find((entry) => entry.itemId === id)?.quantity ?? 0;
        return definition && <button key={id} type="button" title={definition.nameVi} aria-label={`${definition.nameVi}, ${quantity}`}
          aria-pressed={selected === id} onClick={() => {
            useInventoryStore.setState({ selectedItemId: id });
            setActionsOpen(selected !== id || !actionsOpen);
          }}
          onDoubleClick={() => { setActionsOpen(false); openInventory(); }}
          className={`relative grid h-9 w-[clamp(1.65rem,9vw,2.25rem)] place-items-center overflow-hidden rounded-lg border sm:h-11 sm:w-11 ${selected === id ? 'border-[#df7138] bg-orange-100' : 'border-slate-400/50'}`}>
          <ItemVoxelBadge item={definition} compact />
          {quantity > 1 && <span className="absolute right-0.5 bottom-0 rounded bg-slate-900 px-0.5 text-[9px] text-white">{quantity}</span>}
        </button>;
      })}
      <button type="button" aria-label="Mở toàn bộ kho đồ" onClick={() => { setActionsOpen(false); openInventory(); }}
        className="grid min-h-9 min-w-9 place-items-center rounded-lg px-1 text-[10px] font-semibold hover:bg-slate-400/20">
        <Grid3X3 size={15} />Tất cả
      </button>
    </div>
  );
}
