import type { CatalogItem, EquippedPetLoadout, InventoryEntry } from '../../../kernel/types/inventory';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { CATALOG_CATEGORY_LABELS_VI } from '../domain/itemCatalog';
import { ItemVoxelBadge } from './PetManagerTab';

interface InventoryTabProps {
  ownedItems: Array<{ entry: InventoryEntry; item: CatalogItem }>;
  equippedPet: EquippedPetLoadout | null;
  clothingColorId: string;
  hasGlasses: boolean;
  hasHeadphones: boolean;
  openShop: () => void;
  dropItem?: (item: CatalogItem) => Promise<void>;
  droppingItemId?: string | null;
  openDeskEditor: () => void;
  handleEquipAvatarStyle: (item: CatalogItem) => void;
  handleSelectPetFromInventory: (item: CatalogItem) => Promise<void>;
  handleSelectPetAccessory: (accessoryId: string | null) => Promise<void>;
}

export function InventoryTab({
  ownedItems, equippedPet, clothingColorId, hasGlasses, hasHeadphones, openShop, openDeskEditor,
  handleEquipAvatarStyle, handleSelectPetFromInventory, handleSelectPetAccessory, dropItem, droppingItemId,
}: InventoryTabProps) {
  return (
    <div className="space-y-3">
      {ownedItems.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-600">
            Kho đồ đang trống. Hãy ghé Cửa hàng để mua đồ trang trí bàn, thú cưng và quà tặng!
          </p>
          <button
            type="button"
            onClick={openShop}
            className={`min-h-[36px] rounded-lg bg-[#223042] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
          >
            Mở Cửa hàng
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ownedItems.map(({ entry, item }) => {
            const payload = item.avatarStylePayload;
            const isEquippedShirt = Boolean(
              payload?.clothingColorId && clothingColorId === payload.clothingColorId,
            );
            const isEquippedGlasses = Boolean(payload?.unlockGlasses && hasGlasses);
            const isEquippedHeadphones = Boolean(payload?.unlockHeadphones && hasHeadphones);
            const isEquippedAvatarStyle =
              isEquippedShirt || isEquippedGlasses || isEquippedHeadphones;
            const avatarStyleLabel = isEquippedShirt
              ? 'Đang mặc'
              : isEquippedGlasses || isEquippedHeadphones
                ? 'Đang đeo (Tháo)'
                : payload?.unlockGlasses || payload?.unlockHeadphones
                  ? 'Đeo vào'
                  : 'Sử dụng';
            const isEquippedPet = equippedPet?.petId === item.id;

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5"
              >
                <div className="flex items-start gap-3">
                  <ItemVoxelBadge item={item} />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-slate-900">
                      {item.nameVi}
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      {CATALOG_CATEGORY_LABELS_VI[item.category]} · SL: {entry.quantity}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-2.5">
                  {item.category === 'avatar_style' && (
                    <button
                      type="button"
                      data-testid={`equip-style-${item.id}`}
                      onClick={() => handleEquipAvatarStyle(item)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                        isEquippedAvatarStyle
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-[#223042] text-white hover:bg-[#192433]'
                      }`}
                    >
                      {avatarStyleLabel}
                    </button>
                  )}
                  {(item.category === 'desk_decor' || item.deskPlaceable) && (
                    <button
                      type="button"
                      onClick={openDeskEditor}
                      className={`min-h-[34px] rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-700 ${FOCUS_RING}`}
                    >
                      Đặt lên bàn
                    </button>
                  )}
                  {item.category === 'pets' && (
                    <button
                      type="button"
                      onClick={() => void handleSelectPetFromInventory(item)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                        isEquippedPet
                          ? 'bg-emerald-700 text-white'
                          : 'bg-orange-700 text-white hover:bg-orange-800'
                      }`}
                    >
                      {isEquippedPet ? 'Đang đi cùng' : 'Dẫn đi cùng'}
                    </button>
                  )}
                  {item.category === 'pet_accessory' && (
                    <button
                      type="button"
                      onClick={() => void handleSelectPetAccessory(item.id)}
                      className={`min-h-[34px] rounded-lg bg-amber-700 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-amber-800 ${FOCUS_RING}`}
                    >
                      Gắn cho Pet
                    </button>
                  )}
                  {dropItem && !isEquippedPet && equippedPet?.accessoryId !== item.id && (
                    <button type="button" disabled={Boolean(droppingItemId)} onClick={() => void dropItem(item)}
                      className={`min-h-[34px] rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 ${FOCUS_RING}`}>
                      Thả xuống
                    </button>
                  )}
                  {item.category === 'gift' && (
                    <span className="py-1 text-[11px] font-medium text-slate-600">
                      Nhấn vào đồng nghiệp để tặng
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
