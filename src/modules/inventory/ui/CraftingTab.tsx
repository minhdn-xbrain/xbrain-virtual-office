import { useState } from 'react';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { CRAFTING_RECIPES, type CraftingRecipe } from '../domain/craftingRecipes';
import { getCatalogItemById } from '../domain/itemCatalog';
import { getInventoryQuantity } from '../domain/ownership';
import { useInventoryStore } from '../store/useInventoryStore';
import { ItemVoxelBadge } from './PetManagerTab';

export function CraftingTab({ canCraft, walletBalance, claimedCollections }: {
  canCraft: boolean; walletBalance: number; claimedCollections: readonly string[];
}) {
  const inventory = useInventoryStore((state) => state.inventory);
  const protectedIds = useInventoryStore((state) => state.protectedCatalogItemIds);
  const submit = useInventoryStore((state) => state.craftItem);
  const assets = useInventoryStore((state) => state.inventoryAssets);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [review, setReview] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const craft = async (recipe: CraftingRecipe) => {
    if (busy || !canCraft || review !== recipe.id) return;
    setBusy(recipe.id);
    try {
      const id = selected[recipe.id];
      if (await submit({ recipeId: recipe.id, revision: recipe.revision,
        ...(recipe.inputInstanceId ? { instance: { assetId: id, expectedLevel: 0 } } : {}),
      })) setReview(null);
    } finally { setBusy(null); }
  };
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {CRAFTING_RECIPES.filter((recipe) => recipe.status === 'active').map((recipe) => {
        const output = getCatalogItemById(recipe.outputId);
        if (!output) return null;
        const owned = getInventoryQuantity(inventory, output.id) > 0;
        const blueprint = !recipe.blueprintCollectionId || claimedCollections.includes(recipe.blueprintCollectionId);
        const choices = assets.filter((asset) => asset.itemId === recipe.inputInstanceId && asset.kind === 'instance' && asset.enhancement === 0 && !protectedIds.includes(asset.itemId));
        const selectedValid = !recipe.inputInstanceId || choices.some((asset) => asset.assetId === selected[recipe.id]);
        const locked = recipe.inputs.some(({ itemId }) => protectedIds.includes(itemId));
        const enough = recipe.inputs.every(({ itemId, quantity }) => getInventoryQuantity(inventory, itemId) >= quantity);
        const allowed = canCraft && !owned && !locked && enough && blueprint && selectedValid && walletBalance >= recipe.coinCost && !busy;
        return (
          <section key={recipe.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <h3 className="font-bold">{recipe.nameVi}</h3>
            <div className="flex flex-wrap items-center gap-2 text-sm"><ItemVoxelBadge item={output} />Sản phẩm: {output.nameVi}<ItemRankBadge rank={output.rank} /></div>
            {recipe.blueprintCollectionId && <p className="text-xs">{blueprint ? 'Đã mở khóa bản vẽ' :
              `Cần nhận thưởng bộ sưu tập ${recipe.blueprintCollectionId === 'desk-garden' ? 'Vườn trên bàn' : 'Cyber Office'} để mở bản vẽ.`}</p>}
            {recipe.coinCost > 0 && <p className="text-sm">Phí {recipe.coinCost} OC · Ví hiện có {walletBalance} OC.</p>}
            {recipe.inputInstanceId && <label className="block text-sm">
              {getCatalogItemById(recipe.inputInstanceId)?.nameVi} +0 cần dùng
              <select className={`block w-full rounded border p-1 ${FOCUS_RING}`} value={selected[recipe.id] ?? ''}
                onChange={(event) => { setSelected({ ...selected, [recipe.id]: event.target.value }); setReview(null); }}>
                <option value="">Chọn bản thể</option>{choices.map((asset) => <option key={asset.assetId} value={asset.assetId}>{asset.assetId}</option>)}
              </select>
              <span className="text-xs">Món đang đặt hoặc đang trang bị sẽ bị từ chối.</span>
            </label>}
            <ul className="space-y-1 text-sm">
              {recipe.inputs.map(({ itemId, quantity }) => (
                <li key={itemId}>{getCatalogItemById(itemId)?.nameVi ?? itemId}: {getInventoryQuantity(inventory, itemId)}/{quantity}
                  {protectedIds.includes(itemId) ? ' (đang bảo vệ)' : ''}
                </li>
              ))}
            </ul>
            {review === recipe.id ? <div className="space-y-1 rounded border p-2 text-sm">
              <p>Xác nhận dùng các món đã liệt kê{recipe.coinCost > 0 ? ` và trả ${recipe.coinCost} OC` : ''} để nhận {output.nameVi}.</p>
              <button type="button" disabled={!allowed} className={`rounded border px-2 py-1 ${FOCUS_RING}`}
                onClick={() => void craft(recipe)}>{busy ? 'Đang chế tạo…' : 'Xác nhận chế tạo'}</button>
              <button type="button" disabled={Boolean(busy)} className={`ml-2 rounded border px-2 py-1 ${FOCUS_RING}`} onClick={() => setReview(null)}>Hủy</button>
            </div> : <button type="button" disabled={!allowed} onClick={() => setReview(recipe.id)}
              className={`min-h-9 rounded bg-slate-900 px-3 text-sm text-white disabled:bg-slate-500 ${FOCUS_RING}`}>
              {owned ? 'Đã sở hữu sản phẩm' : !blueprint ? 'Chưa mở bản vẽ' : locked ? 'Nguyên liệu đang bảo vệ' : !enough ? 'Thiếu nguyên liệu' : 'Xem trước chế tạo'}
            </button>}
          </section>
        );
      })}
    </div>
  );
}
