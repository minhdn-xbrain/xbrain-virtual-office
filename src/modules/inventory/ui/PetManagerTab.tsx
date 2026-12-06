import { getItemPreviewParts } from '../../../world/engine/enhancedVoxelAssets';
import React, { useEffect, useState } from 'react';
import { getItemDefinition } from '../domain/itemCatalog';
import { useInventoryStore } from '../store/useInventoryStore';
import type { CatalogItem, EquippedPetLoadout } from '../../../kernel/types/inventory';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

export function ItemVoxelBadge({ item, compact = false }: { item: CatalogItem; compact?: boolean }) {
  const body = getItemPreviewParts(item).body;
  const pieces = body
    .slice(0, 28)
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

  const handleSelectPet = async (petItem: CatalogItem, petAssetId?: string) => {
    const nextNick =
      petNicknameInput.trim() || (equippedPet?.petId === petItem.id ? equippedPet.nickname : petItem.nameVi);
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
    <div className="space-y-4" data-testid="pet-manager-panel">
      {/* Active Pet Summary */}
      <div className="rounded-xl border border-orange-200 bg-orange-50/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-orange-800">Thú cưng đang đồng hành</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {equippedPet
                ? `${equippedPet.nickname} (${
                    getItemDefinition(equippedPet.petId, catalogRevisions)?.nameVi ?? equippedPet.petId
                  })`
                : 'Chưa chọn thú cưng đi cùng'}
            </div>
          </div>
          {equippedPet && (
            <button
              type="button"
              onClick={() => void onEquipPet(null)}
              data-testid="unequip-pet-btn"
              className={`min-h-[36px] rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-semibold text-orange-800 transition-colors hover:bg-orange-100 ${FOCUS_RING}`}
            >
              Cất vào kho
            </button>
          )}
        </div>

        {equippedPet && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label htmlFor="pet-nickname-field" className="sr-only">
              Biệt danh thú cưng
            </label>
            <input
              id="pet-nickname-field"
              type="text"
              value={petNicknameInput}
              maxLength={18}
              onChange={(e) => setPetNicknameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSavePetNickname();
                }
              }}
              placeholder="Đặt biệt danh thú cưng..."
              data-testid="pet-nickname-input"
              className={`min-h-[36px] w-52 rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-500 ${FOCUS_RING}`}
            />
            <button
              type="button"
              onClick={() => void handleSavePetNickname()}
              className={`min-h-[36px] rounded-lg bg-orange-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-orange-800 ${FOCUS_RING}`}
            >
              Lưu biệt danh
            </button>
          </div>
        )}
      </div>

      {/* Owned Pets */}
      <div>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Thú cưng đã sở hữu</h3>
        {ownedPets.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
            <p className="max-w-md text-xs text-slate-600">
              Bạn chưa sở hữu thú cưng nào. Hãy chọn Corgi, Mèo Mướp, Shiba hoặc Vịt Bông để đi cùng quanh văn phòng!
            </p>
            <button
              type="button"
              onClick={onOpenShopPets}
              className={`min-h-[36px] rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 ${FOCUS_RING}`}
            >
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
                    className={`flex min-h-[64px] w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${FOCUS_RING} ${
                      active ? 'border-orange-500 bg-orange-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <ItemVoxelBadge item={item} />
                    <div>
                      <div className="text-sm font-bold text-slate-900">{item.nameVi}</div>
                      <div className="text-[11px] font-medium text-orange-800">
                        {active ? 'Đang đi theo bạn' : 'Nhấn để dẫn đi'}
                      </div>
                    </div>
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
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Phụ kiện thú cưng</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void onSelectAccessory(null)}
            className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
              equippedPet && !equippedPet.accessoryId
                ? 'border-slate-900 bg-slate-900 text-white'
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
                  className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                    active
                      ? 'border-orange-700 bg-orange-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.nameVi}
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
    <label className="block pt-1 text-xs">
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
