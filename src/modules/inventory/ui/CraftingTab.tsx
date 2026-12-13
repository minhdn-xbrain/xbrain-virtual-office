import { useState } from 'react';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { CRAFTING_RECIPES, type CraftingRecipe } from '../domain/craftingRecipes';
import { getItemDefinition } from '../domain/itemCatalog';
import { getInventoryQuantity } from '../domain/ownership';
import { useInventoryStore } from '../store/useInventoryStore';
import { ItemVoxelBadge } from './ItemVoxelBadge';

export function CraftingTab({
  canCraft,
  walletBalance,
  claimedCollections,
}: {
  canCraft: boolean;
  walletBalance: number;
  claimedCollections: readonly string[];
}) {
  const inventory = useInventoryStore((state) => state.inventory);
  const protectedIds = useInventoryStore((state) => state.protectedCatalogItemIds);
  const reservations = useInventoryStore((state) => state.reservations);
  const catalogRevisions = useInventoryStore((state) => state.catalogRevisions);
  const submit = useInventoryStore((state) => state.craftItem);
  const assets = useInventoryStore((state) => state.inventoryAssets);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [review, setReview] = useState<string | null>(null);
  const [result, setResult] = useState<{ recipeId: string; ok: boolean }>();
  const [busy, setBusy] = useState<string | null>(null);
  const craft = async (recipe: CraftingRecipe) => {
    if (busy || !canCraft || review !== recipe.id) return;
    setBusy(recipe.id);
    try {
      const id = selected[recipe.id];
      const success = await submit({
        recipeId: recipe.id,
        revision: recipe.revision,
        ...(recipe.inputInstanceId ? { instance: { assetId: id, expectedLevel: 0 } } : {}),
      });
      setResult({ recipeId: recipe.id, ok: Boolean(success) });
      if (success) setReview(null);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {CRAFTING_RECIPES.filter((recipe) => recipe.status === 'active').map((recipe) => {
        const output = getItemDefinition(recipe.outputId, catalogRevisions);
        if (!output) return null;
        const owned = getInventoryQuantity(inventory, output.id) > 0;
        const blueprint = !recipe.blueprintCollectionId || claimedCollections.includes(recipe.blueprintCollectionId);
        const choices = assets.filter(
          (asset) =>
            asset.itemId === recipe.inputInstanceId &&
            asset.kind === 'instance' &&
            asset.enhancement === 0 &&
            !protectedIds.includes(asset.itemId) &&
            !reservations.has(asset.assetId),
        );
        const selectedValid = !recipe.inputInstanceId || choices.some((asset) => asset.assetId === selected[recipe.id]);
        const locked = recipe.inputs.some(({ itemId }) => protectedIds.includes(itemId));
        const enough = recipe.inputs.every(
          ({ itemId, quantity }) => getInventoryQuantity(inventory, itemId) >= quantity,
        );
        const enoughCoins = walletBalance >= recipe.coinCost;
        const allowed = canCraft && !owned && !locked && enough && blueprint && selectedValid && enoughCoins && !busy;
        const inputInstanceName = recipe.inputInstanceId
          ? (getItemDefinition(recipe.inputInstanceId, catalogRevisions)?.nameVi ?? recipe.inputInstanceId)
          : '';
        return (
          <section key={recipe.id} className="space-y-2 border-b border-office-border px-1 py-3">
            <h3 className="font-bold text-slate-900">{recipe.nameVi}</h3>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-800">
              <ItemVoxelBadge item={output} />
              Sản phẩm: {output.nameVi}
              <ItemRankBadge rank={output.rank} />
            </div>
            {recipe.blueprintCollectionId && (
              <p className="text-xs text-slate-600">
                {blueprint
                  ? 'Đã mở khóa bản vẽ'
                  : `Cần nhận thưởng bộ sưu tập ${recipe.blueprintCollectionId === 'desk-garden' ? 'Vườn trên bàn' : 'Cyber Office'} để mở bản vẽ.`}
              </p>
            )}
            {recipe.coinCost > 0 && (
              <p className="text-sm text-slate-700">
                Phí {recipe.coinCost} OC · Ví hiện có {walletBalance} OC.
              </p>
            )}
            {recipe.inputInstanceId && (
              <label className="block text-sm text-slate-800">
                {inputInstanceName} +0 cần dùng
                <select
                  className={`mt-1 block min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm ${FOCUS_RING}`}
                  value={selected[recipe.id] ?? ''}
                  onChange={(event) => {
                    setSelected({ ...selected, [recipe.id]: event.target.value });
                    setReview(null);
                  }}
                >
                  <option value="">
                    {choices.length > 0 ? 'Chọn bản thể khả dụng' : 'Chưa có bản thể +0 khả dụng'}
                  </option>
                  {choices.map((asset) => (
                    <option key={asset.assetId} value={asset.assetId}>
                      {inputInstanceName} +{asset.enhancement} · #{asset.assetId.slice(-8)}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-slate-600">
                  Món đang đặt trên bàn, đang trang bị hoặc đang bảo vệ đã được ẩn khỏi danh sách.
                </span>
              </label>
            )}
            <ul className="space-y-1 text-sm text-slate-700">
              {recipe.inputs.map(({ itemId, quantity }) => (
                <li key={itemId}>
                  {getItemDefinition(itemId, catalogRevisions)?.nameVi ?? itemId}:{' '}
                  {getInventoryQuantity(inventory, itemId)}/{quantity}
                  {protectedIds.includes(itemId) ? ' (đang bảo vệ)' : ''}
                </li>
              ))}
            </ul>
            {result?.recipeId === recipe.id && (
              <p role="status" className={result.ok ? 'text-sm text-emerald-800' : 'text-sm text-rose-800'}>
                {result.ok ? `Đã chế tạo ${output.nameVi}.` : 'Chưa thể chế tạo. Kiểm tra điều kiện và thử lại.'}
              </p>
            )}
            {review === recipe.id ? (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-800">
                <p>
                  Xác nhận dùng các món đã liệt kê
                  {recipe.coinCost > 0
                    ? ` và trả ${recipe.coinCost} OC (còn lại dự kiến ${Math.max(0, walletBalance - recipe.coinCost)} OC)`
                    : ''}{' '}
                  để nhận {output.nameVi}.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!allowed}
                    className={`min-h-9 rounded-lg bg-[#223042] px-3 py-1.5 font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`}
                    onClick={() => void craft(recipe)}
                  >
                    {busy ? 'Đang chế tạo…' : 'Xác nhận chế tạo'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}
                    onClick={() => setReview(null)}
                  >
                    Hủy
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={!allowed}
                onClick={() => setReview(recipe.id)}
                className={`min-h-9 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] disabled:bg-slate-400 ${FOCUS_RING}`}
              >
                {owned
                  ? 'Đã sở hữu sản phẩm'
                  : !blueprint
                    ? 'Chưa mở bản vẽ'
                    : locked
                      ? 'Nguyên liệu đang bảo vệ'
                      : !enough
                        ? 'Thiếu nguyên liệu'
                        : !selectedValid
                          ? 'Chọn bản thể'
                          : !enoughCoins
                            ? 'Thiếu OC'
                            : 'Xem trước chế tạo'}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
