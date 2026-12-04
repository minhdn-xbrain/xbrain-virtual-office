import { useOfficeOverlayStore } from '../../../ui/overlay/useOfficeOverlayStore';
import type { CatalogItem, InventoryEntry } from '../../../kernel/types/inventory';
import { useGiftsStore } from '../store/useGiftsStore';
import { useSocialStore } from '../store/useSocialStore';
import { networkAdapter } from '../../../world/store/worldBindings';
import { useEffect, useMemo, useState } from 'react';
import { Gift, Hand, Navigation, X } from 'lucide-react';
import { getWorkingStatusDefinition, ZONE_SHORT_LABELS_VI } from '../../../world/config/officeContent';
import { useWorldStore } from '../../../world/store/useWorldStore';
import { AvatarPreviewSvg } from '../../../ui/shared/AvatarPreviewSvg';
import { FOCUS_RING, getHudTheme } from '../../../ui/hud/hudTheme';

/**
 * Click-to-Interact Character Profile Card for NPCs / remote colleagues.
 * Anchored cleanly below top-right controls and workspace bar so zero overlap occurs at 1280×720 or 1440×900.
 */
export function CharacterProfileCard({ nickname, inventory, getCatalogItemById, openShop, composeGift, canSendPersistentGift }: {
  nickname: string;
  inventory: InventoryEntry[];
  getCatalogItemById: (itemId: string) => CatalogItem | undefined;
  openShop: () => void;
  composeGift: (recipient: { id: string; displayName: string }) => void;
  canSendPersistentGift: boolean;
}) {
  const selectedCharacterId = useOfficeOverlayStore((s) => s.selectedCharacterId);
  const remotePlayers = useSocialStore((s) => s.remotePlayers);
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const selectCharacter = useOfficeOverlayStore((s) => s.selectCharacter);
  const waveAtCharacter = useSocialStore((s) => s.waveAtCharacter);
  const approachCharacter = useWorldStore((s) => s.approachCharacter);

  const sendGiftToColleague = useGiftsStore((s) => s.sendGiftToColleague);

  const [giftPickerOpen, setGiftPickerOpen] = useState(false);
  const theme = getHudTheme(lightingMode);

  const ownedGifts = useMemo(() => {
    return inventory
      .map((entry) => {
        const item = getCatalogItemById(entry.itemId);
        return item && item.category === 'gift' && entry.quantity > 0 ? { entry, item } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [inventory, getCatalogItemById]);

  useEffect(() => {
    setGiftPickerOpen(false);
  }, [selectedCharacterId]);

  const character = remotePlayers.find((p) => p.id === selectedCharacterId) ?? null;
  if (!character) return null;

  const canGift = !character.isNpc ? canSendPersistentGift : networkAdapter.supportsDemoNPCs;
  const statusDef = getWorkingStatusDefinition(character.workingStatus ?? 'available');
  const zoneLabel = character.zoneId ? ZONE_SHORT_LABELS_VI[character.zoneId] : 'Hành lang văn phòng';

  const handleSendGift = async (itemId: string) => {
    const { result, giftPayload } = await sendGiftToColleague(
      itemId,
      nickname || 'Bạn',
      character.id,
      character.nickname,
    );
    if (result.ok && giftPayload) {
      networkAdapter.sendGiftEvent?.(giftPayload);
      setGiftPickerOpen(false);
    }
  };

  return (
    <aside
      role="dialog"
      aria-label={`Thông tin đồng nghiệp ${character.nickname}`}
      data-testid="character-card"
      data-overlay-id="card:character"
      className={`pointer-events-auto fixed right-3.5 top-[72px] z-20 w-[280px] rounded-2xl border p-3.5 ${theme.panelStrong}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <AvatarPreviewSvg
            presetId={character.avatarPresetId}
            clothingColorId={character.clothingColorId}
            hasGlasses={character.hasGlasses}
            hasHeadphones={character.hasHeadphones}
            size={42}
            className="shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                data-testid="character-card-name"
                className={`truncate text-sm font-bold ${theme.textPrimary}`}
              >
                {character.nickname}
              </span>
              {character.isNpc && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    theme.isDark ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  Đồng nghiệp Demo
                </span>
              )}
            </div>
            <div className={`mt-0.5 flex items-center gap-1.5 text-xs font-medium ${theme.textMuted}`}>
              <span
                className="inline-block h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: statusDef.color }}
              />
              <span>{statusDef.labelVi}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          data-testid="character-card-close"
          onClick={() => selectCharacter(null)}
          aria-label="Đóng thẻ nhân vật"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${FOCUS_RING} ${theme.subSurface}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className={`mt-3 space-y-1.5 rounded-xl border px-3 py-2 text-xs ${theme.subSurface}`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`shrink-0 whitespace-nowrap ${theme.textMuted}`}>Khu vực:</span>
          <span className={`truncate font-semibold ${theme.textPrimary}`}>{zoneLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className={`shrink-0 whitespace-nowrap ${theme.textMuted}`}>Hoạt động:</span>
          <span className={`truncate font-medium ${theme.textPrimary}`}>
            {character.actionLabelVi ?? (character.sittingChairId ? 'Đang ngồi làm việc' : 'Đang hoạt động')}
          </span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          data-testid="character-wave-btn"
          onClick={(e) => {
            waveAtCharacter(character.id);
            e.currentTarget.blur();
          }}
          className={`flex min-h-[36px] items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${theme.subSurface}`}
        >
          <Hand className="h-3.5 w-3.5 text-amber-500" />
          <span>Vẫy tay</span>
        </button>
        {canGift && <button
          type="button"
          data-testid="character-gift-btn"
          onClick={(e) => {
            if (character.isNpc) setGiftPickerOpen((o) => !o);
            else { composeGift({ id: character.id, displayName: character.nickname }); selectCharacter(null); }
            e.currentTarget.blur();
          }}
          className={`flex min-h-[36px] items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
            giftPickerOpen
              ? 'border-pink-500 bg-pink-600 text-white'
              : theme.isDark
                ? 'border-pink-500/60 bg-pink-950/70 text-pink-200 hover:bg-pink-900/70'
                : 'border-pink-200 bg-pink-50 text-pink-800 hover:bg-pink-100'
          }`}
        >
          <Gift className="h-3.5 w-3.5" />
          <span>Tặng quà</span>
        </button>}
        <button
          type="button"
          data-testid="character-approach-btn"
          onClick={(e) => {
            approachCharacter(character.id);
            e.currentTarget.blur();
          }}
          className={`flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold text-white transition-colors ${FOCUS_RING} ${
            theme.isDark ? 'bg-sky-600 hover:bg-sky-500' : 'bg-[#223042] hover:bg-[#182331]'
          }`}
        >
          <Navigation className="h-3.5 w-3.5" />
          <span>Tới gần</span>
        </button>
      </div>

      {canGift && giftPickerOpen && (
        <div
          className={`mt-2.5 rounded-xl border p-2.5 ${
            theme.isDark ? 'border-pink-700/60 bg-slate-800' : 'border-pink-200 bg-white'
          }`}
          data-testid="character-gift-picker"
        >
          <div className={`mb-1.5 text-[11px] font-bold ${theme.isDark ? 'text-pink-200' : 'text-pink-800'}`}>
            Chọn quà tặng cho {character.nickname}
          </div>
          {ownedGifts.length === 0 ? (
            <div className={`space-y-2 text-[11px] ${theme.textMuted}`}>
              <p>Bạn chưa có món quà nào trong kho.</p>
              <button
                type="button"
                onClick={openShop}
                className={`min-h-[34px] w-full rounded-lg bg-pink-600 py-1.5 font-semibold text-white hover:bg-pink-700 ${FOCUS_RING}`}
              >
                Mở Cửa hàng mua quà
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {ownedGifts.map(({ entry, item }) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`send-gift-${item.id}`}
                  onClick={() => void handleSendGift(item.id)}
                  className={`flex min-h-[34px] w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${FOCUS_RING} ${
                    theme.isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-100 hover:border-pink-500'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-pink-300 hover:bg-pink-50'
                  }`}
                >
                  <span className="truncate">{item.nameVi}</span>
                  <span className={`shrink-0 text-[10px] font-bold ${theme.isDark ? 'text-pink-300' : 'text-pink-700'}`}>
                    Còn {entry.quantity} · Tặng
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
