import { overlayManager } from '../../../ui/overlay/OverlayManager';
import { EmoteWheel } from '../../../ui/hud/EmotePicker';
import type { MiniGameId } from '../../../kernel/types/activity';
import type { ShowcaseCard } from '../../../kernel/types/showcase';
import { PROXIMITY_CHAT_RADIUS_M } from '../domain/chatFilter';
import { INVITABLE_GAMES, gameInvitation } from '../domain/gameInvitation';
import { useOfficeOverlayStore } from '../../../ui/overlay/useOfficeOverlayStore';
import type { CatalogItem, InventoryEntry } from '../../../kernel/types/inventory';
import { useGiftsStore } from '../store/useGiftsStore';
import { useSocialStore } from '../store/useSocialStore';
import { networkAdapter, worldBindings } from '../../../world/store/worldBindings';
import { useEffect, useMemo, useState } from 'react';
import { Gift, Hand, MessageSquare, Smile, X } from 'lucide-react';
import { getWorkingStatusDefinition, ZONE_SHORT_LABELS_VI } from '../../../world/config/officeContent';
import { useWorldStore } from '../../../world/store/useWorldStore';
import { AvatarPreviewSvg } from '../../../ui/shared/AvatarPreviewSvg';
import { FOCUS_RING, getHudTheme } from '../../../ui/hud/hudTheme';

/**
 * Click-to-Interact Character Profile Card for NPCs / remote colleagues.
 * Anchored cleanly below top-right controls and workspace bar so zero overlap occurs at 1280×720 or 1440×900.
 */
export function CharacterProfileCard({
  nickname,
  inventory,
  getCatalogItemById,
  openShop,
  composeGift,
  canSendPersistentGift,
  visitDesk,
  openGame,
  publicCollections,
  badgeName,
  canPlay,
}: {
  nickname: string;
  inventory: InventoryEntry[];
  getCatalogItemById: (itemId: string) => CatalogItem | undefined;
  openShop: () => void;
  composeGift: (recipient: { id: string; displayName: string }) => void;
  canSendPersistentGift: boolean;
  visitDesk: (deskId: string) => void;
  openGame: (game: MiniGameId) => void;
  publicCollections: readonly ShowcaseCard[];
  badgeName: (id: string) => string;
  canPlay: boolean;
}) {
  const selectedCharacterId = useOfficeOverlayStore((s) => s.selectedCharacterId);
  const remotePlayers = useSocialStore((s) => s.remotePlayers);
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const selectCharacter = useOfficeOverlayStore((s) => s.selectCharacter);
  const waveAtCharacter = useSocialStore((s) => s.waveAtCharacter);
  const approachCharacter = useWorldStore((s) => s.approachCharacter);

  const sendGiftToColleague = useGiftsStore((s) => s.sendGiftToColleague);

  const [giftPickerOpen, setGiftPickerOpen] = useState(false);
  const [emotesOpen, setEmotesOpen] = useState(false);
  const [game, setGame] = useState<MiniGameId>('gomoku');

  const theme = getHudTheme(lightingMode);
  const quick = `flex min-h-9 items-center justify-center gap-1 rounded-lg border px-2 text-[11px] font-semibold ${FOCUS_RING} ${theme.subSurface}`;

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
    setEmotesOpen(false);
  }, [selectedCharacterId]);

  const character = remotePlayers.find((p) => p.id === selectedCharacterId) ?? null;
  if (!character) return null;

  const collection = publicCollections.find((entry) => entry.playerId === character.id);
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
      className={`pointer-events-auto fixed right-3.5 top-28 lg:top-[72px] z-20 max-h-[calc(100dvh-8.5rem)] lg:max-h-[calc(100dvh-7rem)] w-[min(20rem,calc(100vw-1.75rem))] overflow-y-auto rounded-2xl border p-3.5 ${theme.panelStrong}`}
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
              <span data-testid="character-card-name" className={`truncate text-sm font-bold ${theme.textPrimary}`}>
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
          autoFocus
          onClick={() => {
            if (!overlayManager.close('card:character')) selectCharacter(null);
          }}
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

      <dl className={`mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs ${theme.textSecondary}`}>
        <dt>Hiện diện</dt>
        <dd>{character.isNpc ? 'Có mặt trong văn phòng' : 'Đang trực tuyến'}</dd>
        <dt>Bàn làm việc</dt>
        <dd>{character.claimedDeskId ?? 'Chưa nhận bàn'}</dd>
        <dt>Thú cưng</dt>
        <dd>{character.equippedPet?.nickname ?? 'Chưa dẫn thú cưng'}</dd>
        <dt>Huy hiệu</dt>
        <dd>{character.activeBadgeId ? badgeName(character.activeBadgeId) : 'Chưa trang bị'}</dd>
      </dl>
      <div className="mt-3 grid grid-cols-2 gap-1.5" aria-label="Tương tác nhanh">
        <button
          type="button"
          data-testid="character-wave-btn"
          className={quick}
          onClick={() => waveAtCharacter(character.id)}
        >
          <Hand size={14} />
          Vẫy tay
        </button>
        <button type="button" className={quick} aria-expanded={emotesOpen} onClick={() => setEmotesOpen(!emotesOpen)}>
          <Smile size={14} />
          Biểu cảm
        </button>
        <button
          type="button"
          className={quick}
          onClick={() => {
            selectCharacter(null);
            const social = useSocialStore.getState();
            social.setActiveChatChannel('proximity');
            social.setChatOpen(true);
          }}
        >
          <MessageSquare size={14} />
          Trò chuyện gần
        </button>
        {canGift && (
          <button
            type="button"
            data-testid="character-gift-btn"
            className={quick}
            onClick={() => {
              if (character.isNpc) setGiftPickerOpen(!giftPickerOpen);
              else {
                composeGift({ id: character.id, displayName: character.nickname });
                selectCharacter(null);
              }
            }}
          >
            <Gift size={14} />
            Tặng quà
          </button>
        )}
      </div>
      {emotesOpen && (
        <EmoteWheel
          className="mx-auto mt-2"
          triggerEmote={useSocialStore.getState().triggerEmote}
          close={() => setEmotesOpen(false)}
        />
      )}

      <details key={`interact-${character.id}`} className={`mt-2 rounded-lg border p-2 text-xs ${theme.subSurface}`}>
        <summary className="cursor-pointer font-semibold">Tương tác</summary>
        <div className="mt-2 grid grid-cols-2 gap-1">
          <button
            type="button"
            data-testid="character-approach-btn"
            className={quick}
            onClick={() => approachCharacter(character.id)}
          >
            Tới gần
          </button>
          <button
            type="button"
            disabled={!character.claimedDeskId}
            className={`${quick} disabled:opacity-50`}
            onClick={() => {
              if (character.claimedDeskId) visitDesk(character.claimedDeskId);
            }}
          >
            Thăm bàn
          </button>
        </div>
        {canPlay && !character.isNpc && (
          <form
            className="mt-2 space-y-1"
            onSubmit={(event) => {
              event.preventDefault();
              const local = networkAdapter.getLocalPose?.();
              const remote = networkAdapter.getRemotePose?.(character.id) ?? character;
              if (
                !local ||
                Math.hypot(local.x - remote.x, local.z - remote.z) > PROXIMITY_CHAT_RADIUS_M ||
                (local.zoneId === 'A03') !== (remote.zoneId === 'A03')
              ) {
                worldBindings.notify('Hãy tới gần đồng nghiệp để gửi lời mời.', 'info');
                return;
              }
              const openAfterSend = (sent: boolean) => {
                if (!sent || useOfficeOverlayStore.getState().selectedCharacterId !== character.id) return;
                selectCharacter(null);
                openGame(game);
              };
              const sent = useSocialStore.getState().sendChat(gameInvitation(game, character.nickname), 'proximity');
              if (typeof sent === 'boolean') openAfterSend(sent);
              else void sent.then(openAfterSend);
            }}
          >
            <label className="flex items-center justify-between gap-2">
              Thử thách điểm số
              <select
                value={game}
                onChange={(event) => setGame(event.target.value as MiniGameId)}
                className={`min-h-8 rounded-md px-1 ${theme.input}`}
              >
                {Object.entries(INVITABLE_GAMES).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={quick}>
              Mời chơi qua chat gần
            </button>
          </form>
        )}
      </details>

      <details key={`profile-${character.id}`} className={`mt-2 rounded-lg border p-2 text-xs ${theme.subSurface}`}>
        <summary className="cursor-pointer font-semibold">Hồ sơ công khai</summary>
        <details className="mt-2">
          <summary className="cursor-pointer">Thành tích và huy hiệu</summary>
          <p className="pl-2">
            {character.activeBadgeId ? badgeName(character.activeBadgeId) : 'Chưa có huy hiệu đang hiển thị.'}
          </p>
        </details>
        <details className="mt-2">
          <summary className="cursor-pointer">Sưu tập và vật phẩm trưng bày</summary>
          {collection?.badgeId && <p className="pl-2">{badgeName(collection.badgeId)}</p>}
          {collection?.items.length ? (
            <ul className="list-inside list-disc pl-2">
              {collection.items.map((item, index) => (
                <li key={`${item.itemId}-${index}`}>
                  {getCatalogItemById(item.itemId)?.nameVi ?? item.itemId}
                  {item.enhancement > 0 ? ` +${item.enhancement}` : ''}
                </li>
              ))}
            </ul>
          ) : (
            <p className="pl-2">Chưa có vật phẩm trưng bày công khai.</p>
          )}
        </details>
        <details className="mt-2">
          <summary className="cursor-pointer">Thông tin thú cưng</summary>
          <p className="pl-2">
            {character.equippedPet
              ? `${character.equippedPet.nickname} · ${getCatalogItemById(character.equippedPet.petId)?.nameVi ?? 'Thú cưng văn phòng'}`
              : 'Chưa dẫn thú cưng.'}
          </p>
          {character.equippedPet?.accessoryId && (
            <p className="pl-2">{getCatalogItemById(character.equippedPet.accessoryId)?.nameVi}</p>
          )}
        </details>
      </details>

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
                  <span
                    className={`shrink-0 text-[10px] font-bold ${theme.isDark ? 'text-pink-300' : 'text-pink-700'}`}
                  >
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
