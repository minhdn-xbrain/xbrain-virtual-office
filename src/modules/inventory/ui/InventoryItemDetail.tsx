import { useEffect, useState, type RefObject } from 'react';
import {
  Gift,
  Lock,
  MoreHorizontal,
  Pin,
  PinOff,
  Shield,
  ShieldCheck,
  Star,
  Store,
  Trash2,
} from 'lucide-react';
import type { AvatarCosmetics, AvatarCosmeticSlot } from '../../../kernel/types/customization';
import {
  MAX_INVENTORY_QUICKBAR,
  type EquippedPetLoadout,
} from '../../../kernel/types/inventory';
import type { InventoryAsset, ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { ITEM_RANK_METADATA } from '../../../kernel/types/itemRank';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { PortalMenu, type PortalMenuItem } from '../../../ui/shared/PortalMenu';
import {
  formatEnhancementBadge,
  formatStackCount,
  resolveDropActionState,
  resolvePrimaryItemAction,
  type InventoryPrimaryAction,
} from '../domain/inventoryViewModel';
import { CATALOG_CATEGORY_LABELS_VI } from '../domain/itemCatalog';
import { AssetProgressionControls } from './AssetProgressionControls';
import { ItemVoxelBadge } from './PetManagerTab';

export interface SelectedInventoryGridItem {
  key: string;
  item: ItemDefinition;
  quantity: number;
  reserved: number;
  asset?: InventoryAsset;
}

interface InventoryItemDetailProps {
  detailRef: RefObject<HTMLElement | null>;
  selection: SelectedInventoryGridItem | undefined;
  ownedQuantity: number;
  usedCount: number;
  walletBalance: number;
  isFavorite: boolean;
  isProtected: boolean;
  isPinned: boolean;
  canPinMore: boolean;
  busy: boolean;
  avatarCosmetics: AvatarCosmetics;
  equippedPet: EquippedPetLoadout | null;
  canDrop: boolean;
  droppingItemId?: string | null;
  onToggleFavorite: (itemId: string, next: boolean) => void;
  onToggleProtection: (itemId: string, next: boolean) => void;
  onTogglePin: (itemId: string) => void;
  onExecutePrimaryAction: (
    action: InventoryPrimaryAction,
    item: ItemDefinition,
    asset?: InventoryAsset,
  ) => void;
  onOpenGifts: (itemId: string, asset?: InventoryAsset) => void;
  onOpenMarket: (itemId: string, asset?: InventoryAsset) => void;
  onDropItem?: (item: ItemDefinition, asset?: InventoryAsset) => Promise<void>;
}

const microIconBtn = `inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`;

export function InventoryItemDetail({
  detailRef,
  selection,
  ownedQuantity,
  usedCount,
  walletBalance,
  isFavorite,
  isProtected,
  isPinned,
  canPinMore,
  busy,
  avatarCosmetics,
  equippedPet,
  canDrop,
  droppingItemId,
  onToggleFavorite,
  onToggleProtection,
  onTogglePin,
  onExecutePrimaryAction,
  onOpenGifts,
  onOpenMarket,
  onDropItem,
}: InventoryItemDetailProps) {
  const [confirmingDrop, setConfirmingDrop] = useState(false);

  useEffect(() => {
    setConfirmingDrop(false);
  }, [selection?.key]);

  if (!selection) {
    return (
      <section
        ref={detailRef}
        tabIndex={-1}
        aria-label="Chi tiết vật phẩm"
        data-testid="inventory-item-detail"
        className="flex min-h-[168px] min-w-0 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/80 p-5 text-center"
      >
        <p className="text-xs font-semibold text-slate-700">Chọn một vật phẩm trong kho để xem chi tiết</p>
        <p className="mt-1 text-[11px] text-slate-500">
          Nhấn đúp vào ô vật phẩm để trang bị nhanh hoặc kéo thả vào Thanh nhanh bên trên.
        </p>
      </section>
    );
  }

  const { item, quantity, reserved, asset } = selection;
  const rankMeta = ITEM_RANK_METADATA[item.rank];
  const enhancementBadge = formatEnhancementBadge(asset, item);
  const stackDisplay = formatStackCount(quantity, asset?.kind === 'instance');

  const actionCtx = {
    item,
    asset,
    ownedQuantity,
    usedCount,
    reserved,
    isProtected,
    avatarCosmetics,
    equippedPet,
    canDrop: Boolean(canDrop && onDropItem),
  };

  const primaryAction = resolvePrimaryItemAction(actionCtx);
  const dropState = resolveDropActionState(actionCtx);

  const giftBlockedReason = isProtected
    ? 'Bỏ bảo vệ trước khi tặng.'
    : reserved > 0
      ? 'Đang sử dụng. Gỡ ra trước khi tặng.'
      : undefined;

  const marketBlockedReason = isProtected
    ? 'Bỏ bảo vệ trước khi đăng lên Chợ.'
    : reserved > 0
      ? 'Đang sử dụng. Gỡ ra trước khi đăng bán.'
      : undefined;

  const overflowItems: PortalMenuItem[] = [];
  if (item.capabilities.gift && primaryAction.kind !== 'gift') {
    overflowItems.push({
      id: 'gift',
      label: 'Tặng đồng nghiệp',
      icon: <Gift className="h-3.5 w-3.5" />,
      disabled: Boolean(giftBlockedReason),
      title: giftBlockedReason ?? 'Gửi vật phẩm này làm quà tặng',
      testId: 'item-overflow-gift',
      onSelect: () => onOpenGifts(item.id, asset),
    });
  }
  if (item.capabilities.trade) {
    overflowItems.push({
      id: 'market',
      label: 'Đăng lên Chợ',
      icon: <Store className="h-3.5 w-3.5" />,
      disabled: Boolean(marketBlockedReason),
      title: marketBlockedReason ?? 'Đăng bán vật phẩm trên Chợ văn phòng',
      testId: 'item-overflow-market',
      onSelect: () => onOpenMarket(item.id, asset),
    });
  }
  if (dropState.visible) {
    overflowItems.push({
      id: 'drop',
      label: 'Thả xuống',
      icon: <Trash2 className="h-3.5 w-3.5" />,
      destructive: true,
      disabled: dropState.disabled || Boolean(droppingItemId),
      title: dropState.disabledReasonVi ?? 'Thả vật phẩm xuống sàn văn phòng',
      testId: 'item-overflow-drop',
      onSelect: () => setConfirmingDrop(true),
    });
  }

  return (
    <section
      ref={detailRef}
      tabIndex={-1}
      aria-label="Chi tiết vật phẩm"
      data-testid="inventory-item-detail"
      className="min-h-[168px] min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5"
    >
      {/* Header Row: Visual Preview + Title/Metadata + Top-Right Icon Micro-Actions */}
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="shrink-0">
            <ItemVoxelBadge item={item} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <h3
                className="min-w-0 truncate text-sm font-bold text-slate-900"
                title={item.nameVi}
                data-testid="detail-item-name"
              >
                {item.nameVi}
              </h3>
              <span
                className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none"
                style={{
                  color: rankMeta.color,
                  backgroundColor: `${rankMeta.color}18`,
                  border: `1px solid ${rankMeta.color}55`,
                }}
                title={`Hạng ${item.rank} · ${rankMeta.nameVi}: ${rankMeta.descriptionVi}`}
              >
                <span aria-hidden="true">{rankMeta.icon}</span>
                <span>{item.rank}</span>
              </span>
              {enhancementBadge && (
                <span
                  data-testid="detail-enhancement-badge"
                  className="inline-flex shrink-0 items-center rounded bg-slate-900 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-white"
                >
                  {enhancementBadge}
                </span>
              )}
            </div>

            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
              <span className="truncate">{CATALOG_CATEGORY_LABELS_VI[item.category]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num" title={`Số lượng: ${stackDisplay.fullText}`}>
                Sở hữu: {stackDisplay.fullText}
              </span>
              {reserved > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-emerald-700">
                    Đang dùng ({reserved})
                  </span>
                </>
              )}
              {isProtected && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 font-semibold text-amber-800">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Đã bảo vệ
                  </span>
                </>
              )}
            </div>

            <p
              className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600"
              title={item.descriptionVi}
            >
              {item.descriptionVi}
            </p>
          </div>
        </div>

        {/* Top-Right Icon Micro-Actions */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={isFavorite ? 'Bỏ yêu thích' : 'Thêm vào yêu thích'}
            aria-pressed={isFavorite}
            title={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
            data-testid="detail-favorite-btn"
            onClick={() => onToggleFavorite(item.id, !isFavorite)}
            className={`${microIconBtn} ${
              isFavorite
                ? 'border-amber-300 bg-amber-50 text-amber-600 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800'
            }`}
          >
            <Star className="h-3.5 w-3.5" fill={isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label={isProtected ? 'Bỏ bảo vệ vật phẩm' : 'Bảo vệ vật phẩm'}
            aria-pressed={isProtected}
            title={
              isProtected
                ? 'Đang bảo vệ · Nhấn để bỏ bảo vệ'
                : 'Bảo vệ (ngăn thả, tặng, bán hoặc tái chế nhầm)'
            }
            data-testid="detail-protect-btn"
            onClick={() => onToggleProtection(item.id, !isProtected)}
            className={`${microIconBtn} ${
              isProtected
                ? 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800'
            }`}
          >
            {isProtected ? (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={busy || (!isPinned && !canPinMore)}
            aria-label={isPinned ? 'Bỏ ghim khỏi thanh nhanh' : 'Ghim vào thanh nhanh'}
            aria-pressed={isPinned}
            title={
              isPinned
                ? 'Bỏ ghim khỏi thanh nhanh'
                : !canPinMore
                  ? `Thanh nhanh đã đầy (${MAX_INVENTORY_QUICKBAR}/${MAX_INVENTORY_QUICKBAR})`
                  : 'Ghim vào thanh nhanh'
            }
            data-testid="detail-pin-btn"
            onClick={() => onTogglePin(item.id)}
            className={`${microIconBtn} ${
              isPinned
                ? 'border-[#DF7138] bg-[#fff1e8] text-[#c2541f] hover:bg-[#ffe4d3]'
                : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800'
            }`}
          >
            {isPinned ? (
              <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {overflowItems.length > 0 && (
            <PortalMenu
              triggerLabel="Thao tác khác cho vật phẩm"
              triggerTitle="Tặng, đăng lên Chợ hoặc thả xuống"
              triggerTestId="detail-overflow-btn"
              menuLabel="Thao tác mở rộng vật phẩm"
              menuTestId="detail-overflow-menu"
              align="right"
              items={overflowItems}
              triggerClassName={`${microIconBtn} border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900`}
              triggerContent={<MoreHorizontal className="h-4 w-4" aria-hidden="true" />}
            />
          )}
        </div>
      </div>

      {/* Intent-Based Action Hierarchy: 1 Primary CTA + Secondary Progression */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
        {primaryAction.kind !== 'none' && primaryAction.kind !== 'consume_info' && (
          <button
            type="button"
            disabled={busy || primaryAction.disabled}
            title={primaryAction.disabledReasonVi ?? primaryAction.labelVi}
            data-testid="detail-primary-cta"
            onClick={() => onExecutePrimaryAction(primaryAction, item, asset)}
            className={`inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING} ${
              primaryAction.kind.startsWith('unequip')
                ? 'border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
                : 'bg-[#DF7138] text-white shadow-sm hover:bg-[#c85f2c]'
            }`}
          >
            {primaryAction.labelVi}
          </button>
        )}

        {primaryAction.kind === 'consume_info' && (
          <span className="text-xs font-medium text-slate-600">
            {primaryAction.labelVi}
          </span>
        )}

        {asset && (
          <AssetProgressionControls
            asset={asset}
            protectedItem={isProtected}
            walletBalance={walletBalance}
            reserved={reserved > 0}
          />
        )}
      </div>

      {/* Explicit Confirmation Step for Destructive Drop */}
      {confirmingDrop && dropState.visible && !dropState.disabled && onDropItem && (
        <div
          role="alertdialog"
          aria-label="Xác nhận thả vật phẩm"
          data-testid="detail-drop-confirm"
          className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-950"
        >
          <p className="min-w-0 flex-1 leading-snug">
            Thả <strong className="font-semibold">{item.nameVi}</strong> xuống sàn văn phòng? Mọi người xung quanh có thể nhặt.
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={Boolean(droppingItemId)}
              data-testid="detail-drop-confirm-btn"
              onClick={async () => {
                setConfirmingDrop(false);
                await onDropItem(item, asset);
              }}
              className={`inline-flex min-h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-rose-800 disabled:opacity-50 ${FOCUS_RING}`}
            >
              Xác nhận thả
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDrop(false)}
              className={`inline-flex min-h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}
            >
              Hủy
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
