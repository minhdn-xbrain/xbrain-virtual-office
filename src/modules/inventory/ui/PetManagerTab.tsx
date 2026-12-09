import { getItemPreviewParts } from '../../../world/engine/enhancedVoxelAssets';
import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Check, PawPrint, ShoppingBag, Sparkles } from 'lucide-react';
import { getItemDefinition } from '../domain/itemCatalog';
import { useInventoryStore } from '../store/useInventoryStore';
import type { CatalogItem, EquippedPetLoadout } from '../../../kernel/types/inventory';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

const VoxelPreviewStage = lazy(() => import('../../../ui/shared/VoxelPreviewStage'));

export function ItemVoxelBadge({ item, compact = false }: { item: CatalogItem; compact?: boolean }) {
  const body = getItemPreviewParts(item).body;
  const pieces = body
    .slice(0, 80)
    .map((part) => {
      const [x, y, z] = part.pos;
      const [width, height, depth] = part.scale;
      return {
        x: x - z * 0.36,
        y: -y + (x + z) * 0.25,
        width: width + depth * 0.2,
        height,
        far: x + z,
        color: part.color,
      };
    })
    .sort((a, b) => a.far - b.far);
  const left = Math.min(0, ...pieces.map((part) => part.x - part.width / 2));
  const top = Math.min(0, ...pieces.map((part) => part.y - part.height / 2));
  const right = Math.max(0.01, ...pieces.map((part) => part.x + part.width / 2));
  const bottom = Math.max(0.01, ...pieces.map((part) => part.y + part.height / 2));
  const fit = (0.76 * 36) / Math.max(right - left, bottom - top);
  const originX = 18 - ((left + right) / 2) * fit;
  const originY = 18 - ((top + bottom) / 2) * fit;
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-lg border border-slate-200/80 shadow-inner ${compact ? 'h-8 w-8' : 'h-12 w-12'}`}
      style={{ backgroundColor: `${item.palette.primary}18` }}
    >
      <svg viewBox="0 0 36 36" className={compact ? 'h-7 w-7' : 'h-10 w-10'} aria-hidden="true">
        {pieces.map((part, index) => (
          <rect
            key={index}
            fill={part.color}
            stroke="#111827"
            strokeOpacity={0.13}
            strokeWidth={0.25}
            x={originX + (part.x - part.width / 2) * fit}
            y={originY + (part.y - part.height / 2) * fit}
            width={Math.max(1, part.width * fit)}
            height={Math.max(1, part.height * fit)}
            rx={0.6}
          />
        ))}
      </svg>
    </div>
  );
}

interface PetManagerTabProps {
  equippedPet: EquippedPetLoadout | null;
  assets: readonly InventoryAsset[];
  ownedPets: Array<{ item: CatalogItem }>;
  ownedPetAccessories: Array<{ item: CatalogItem }>;
  onEquipPet: (next: EquippedPetLoadout | null) => Promise<unknown>;
  onSelectAccessory: (accessoryId: string | null, assetId?: string) => Promise<void>;
  onOpenShopPets: () => void;
}

export const PetManagerTab: React.FC<PetManagerTabProps> = ({
  equippedPet,
  assets,
  ownedPets,
  ownedPetAccessories,
  onEquipPet,
  onSelectAccessory,
  onOpenShopPets,
}) => {
  const catalogRevisions = useInventoryStore((state) => state.catalogRevisions);
  const [petNicknameInput, setPetNicknameInput] = useState<string>(equippedPet?.nickname ?? '');

  useEffect(() => {
    setPetNicknameInput(equippedPet?.nickname ?? '');
  }, [equippedPet?.petId, equippedPet?.nickname]);

  const activePetDef = useMemo(
    () => (equippedPet ? getItemDefinition(equippedPet.petId, catalogRevisions) : undefined),
    [equippedPet, catalogRevisions],
  );
  const activeAccessoryDef = useMemo(
    () => (equippedPet?.accessoryId ? getItemDefinition(equippedPet.accessoryId, catalogRevisions) : undefined),
    [equippedPet?.accessoryId, catalogRevisions],
  );
  const previewPetItem = activePetDef ?? ownedPets[0]?.item ?? null;

  const handleSelectPet = async (petItem: CatalogItem, petAssetId?: string) => {
    const nextNick =
      equippedPet?.petId === petItem.id ? petNicknameInput.trim() || equippedPet.nickname : petItem.nameVi;
    await onEquipPet({
      petId: petItem.id,
      ...(petAssetId ? { petAssetId } : {}),
      accessoryId: equippedPet?.accessoryId ?? null,
      nickname: nextNick,
    });
    setPetNicknameInput(nextNick);
  };

  const handleSavePetNickname = async () => {
    if (!equippedPet) return;
    await onEquipPet({
      ...equippedPet,
      nickname: petNicknameInput.trim() || 'Bạn nhỏ',
    });
  };

  return (
    <div className="space-y-5" data-testid="pet-manager-panel">
      {/* Prominent Companion Showcase & Active Summary */}
      <div className="grid gap-4 rounded-2xl border border-[#e6d5bf] bg-gradient-to-br from-[#fff8f0] via-white to-[#fdf4e8] p-4 shadow-xs md:grid-cols-[240px_minmax(0,1fr)]">
        {/* Live 3D Voxel Pet Preview */}
        <div className="flex flex-col justify-center">
          {previewPetItem ? (
            <Suspense
              fallback={
                <div className="grid h-44 place-items-center rounded-xl border border-[#e3dacb] bg-[#f4efe6] text-xs text-slate-600">
                  Đang tải 3D thú cưng…
                </div>
              }
            >
              <VoxelPreviewStage
                item={previewPetItem}
                enhancementLevel={0}
                avatarPresetId="minh"
                stageHeightClass="h-44"
              />
            </Suspense>
          ) : (
            <div className="flex h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#dfd2be] bg-[#faf5ec] p-4 text-center">
              <PawPrint className="h-8 w-8 text-[#DF7138]/70" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-600">Chưa có bạn đồng hành</span>
            </div>
          )}
        </div>

        {/* Active Companion Controls */}
        <div className="flex flex-col justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#b44e1d]">
                <PawPrint className="h-3.5 w-3.5" aria-hidden="true" />
                Thú cưng đang đồng hành
              </span>
              {equippedPet && (
                <button
                  type="button"
                  onClick={() => void onEquipPet(null)}
                  data-testid="unequip-pet-btn"
                  className={`min-h-[32px] rounded-lg border border-orange-300 bg-white px-3 py-1 text-xs font-semibold text-orange-800 transition-colors hover:bg-orange-100 ${FOCUS_RING}`}
                >
                  Cất vào kho
                </button>
              )}
            </div>

            {equippedPet ? (
              <>
                <h3 className="mt-1 text-lg font-extrabold text-slate-900">
                  {equippedPet.nickname}
                  <span className="ml-2 text-xs font-semibold text-slate-500">
                    ({activePetDef?.nameVi ?? equippedPet.petId})
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  {activePetDef?.descriptionVi ?? 'Luôn đồng hành bên bạn trong văn phòng.'}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Nhấn vào thú cưng trong phòng 3D để Vuốt ve, Chơi cùng, Theo chủ hoặc Nghỉ ngơi
                  </span>
                  {activeAccessoryDef && (
                    <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">
                      Phụ kiện: {activeAccessoryDef.nameVi}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="mt-1.5">
                <p className="text-sm font-bold text-slate-800">Chưa chọn thú cưng đi cùng</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Chọn một thú cưng đã sở hữu bên dưới hoặc ghé Cửa hàng để đón Corgi, Mèo Mướp, Shiba hay Vịt Bông.
                </p>
              </div>
            )}
          </div>

          {equippedPet && (
            <form
              className="flex flex-wrap items-center gap-2 border-t border-orange-100 pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSavePetNickname();
              }}
            >
              <label htmlFor="pet-nickname-field" className="text-xs font-semibold text-slate-700">
                Biệt danh:
              </label>
              <input
                id="pet-nickname-field"
                type="text"
                value={petNicknameInput}
                maxLength={18}
                onChange={(e) => setPetNicknameInput(e.target.value)}
                placeholder="Đặt biệt danh thú cưng..."
                data-testid="pet-nickname-input"
                className={`min-h-[34px] min-w-[160px] flex-1 rounded-lg border border-orange-300 bg-white px-3 py-1 text-xs text-slate-900 placeholder:text-slate-400 sm:max-w-[220px] ${FOCUS_RING}`}
              />
              <button
                type="submit"
                className={`min-h-[34px] rounded-lg bg-[#DF7138] px-3.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#c85e2a] ${FOCUS_RING}`}
              >
                Lưu biệt danh
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Owned Pets */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Thú cưng đã sở hữu ({ownedPets.length})
          </h3>
          {ownedPets.length > 0 && (
            <button
              type="button"
              onClick={onOpenShopPets}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#b44e1d] hover:bg-[#fff1e8] ${FOCUS_RING}`}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              Đón thêm thú cưng
            </button>
          )}
        </div>
        {ownedPets.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
            <p className="max-w-md text-xs text-slate-600">
              Bạn chưa sở hữu thú cưng nào. Hãy chọn Corgi, Mèo Mướp, Shiba hoặc Vịt Bông để đi cùng quanh văn phòng!
            </p>
            <button
              type="button"
              onClick={onOpenShopPets}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#223042] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              Xem Thú cưng tại Cửa hàng
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {ownedPets.map(({ item }) => {
              const active = equippedPet?.petId === item.id;
              const instances = assets.filter((asset) => asset.itemId === item.id && asset.kind === 'instance');
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    onClick={() => void handleSelectPet(item)}
                    data-testid={`equip-pet-${item.id}`}
                    aria-pressed={active}
                    className={`flex min-h-[68px] w-full items-center justify-between gap-2.5 rounded-xl border p-3 text-left transition-all ${FOCUS_RING} ${
                      active
                        ? 'border-[#DF7138] bg-[#fff5ee] ring-2 ring-[#DF7138]/25'
                        : 'border-slate-200 bg-white hover:border-[#d4c4ae] hover:bg-[#fbf8f2]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <ItemVoxelBadge item={item} />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-slate-900">{item.nameVi}</div>
                        <div className={`text-[11px] font-semibold ${active ? 'text-[#b44e1d]' : 'text-slate-500'}`}>
                          {active ? 'Đang đi cùng bạn' : 'Nhấn để dẫn đi'}
                        </div>
                      </div>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-[#DF7138]" aria-hidden="true" />}
                  </button>
                  {instances.length > 1 && (
                    <InstancePicker
                      name={item.nameVi}
                      assets={instances}
                      selected={active ? equippedPet.petAssetId : undefined}
                      select={(id) => handleSelectPet(item, id)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Owned Accessories */}
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
          Phụ kiện thú cưng ({ownedPetAccessories.length})
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void onSelectAccessory(null)}
            aria-pressed={Boolean(equippedPet && !equippedPet.accessoryId)}
            className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
              equippedPet && !equippedPet.accessoryId
                ? 'border-[#223042] bg-[#223042] text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Không phụ kiện
          </button>
          {ownedPetAccessories.map(({ item }) => {
            const active = equippedPet?.accessoryId === item.id;
            const instances = assets.filter((asset) => asset.itemId === item.id && asset.kind === 'instance');
            return (
              <div key={item.id}>
                <button
                  type="button"
                  onClick={() => void onSelectAccessory(item.id)}
                  data-testid={`equip-pet-acc-${item.id}`}
                  aria-pressed={active}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                    active
                      ? 'border-[#DF7138] bg-[#DF7138] text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-[#d4c4ae] hover:bg-[#fbf8f2]'
                  }`}
                >
                  <ItemVoxelBadge item={item} compact />
                  <span>{item.nameVi}</span>
                </button>
                {instances.length > 1 && (
                  <InstancePicker
                    name={item.nameVi}
                    assets={instances}
                    selected={active ? equippedPet.accessoryAssetId : undefined}
                    select={(id) => onSelectAccessory(item.id, id)}
                  />
                )}
              </div>
            );
          })}
          {ownedPetAccessories.length === 0 && (
            <p className="self-center text-xs text-slate-500">
              Chưa có phụ kiện thú cưng — bạn có thể mua nơ, kính râm, khăn choàng ở Cửa hàng.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

function InstancePicker({
  name,
  assets,
  selected,
  select,
}: {
  name: string;
  assets: readonly InventoryAsset[];
  selected?: string;
  select: (id: string) => Promise<void>;
}) {
  return (
    <label className="block pt-1 text-xs text-slate-600">
      Bản thể {name}
      <select
        className={`ml-1 rounded border border-slate-300 bg-white p-1 ${FOCUS_RING}`}
        value={selected ?? ''}
        onChange={(event) => {
          if (event.target.value) void select(event.target.value);
        }}
      >
        <option value="">Chọn bản thể</option>
        {assets.map((asset) => (
          <option key={asset.assetId} value={asset.assetId}>
            +{asset.enhancement} · {asset.assetId.slice(-8)}
          </option>
        ))}
      </select>
    </label>
  );
}
