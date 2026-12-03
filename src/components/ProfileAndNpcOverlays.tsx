import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Gift,
  Glasses,
  Hand,
  Headphones,
  MapPin,
  Navigation,
  UserRoundCog,
  X,
} from 'lucide-react';
import { AVATAR_PRESETS, CLOTHING_COLORS } from '../config/avatars';
import { getCatalogItemById } from '../config/itemCatalog';
import {
  getWorkingStatusDefinition,
  WORKING_STATUSES,
  ZONE_SHORT_LABELS_VI,
} from '../config/officeContent';
import { getAchievementDefinition } from '../engine/livingOfficeEngine';
import { remoteScreenAnchors } from '../engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useEconomyStore } from '../store/useEconomyStore';
import { networkAdapter, useGameStore } from '../store/useGameStore';
import type { NetworkPlayerSnapshot, ZoneId } from '../types/game';
import { AvatarPreviewSvg } from './AvatarPreviewSvg';

const ZONE_IDS: readonly ZoneId[] = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06'];

/**
 * Top-left Quick Zone Navigation dropdown (A01–A06).
 * Teleports cleanly to predefined collision-free zone anchors while preserving held items.
 */
export function ZoneNavDropdown() {
  const currentZone = useGameStore((s) => s.currentZone);
  const zoneDropdownOpen = useGameStore((s) => s.zoneDropdownOpen);
  const setZoneDropdownOpen = useGameStore((s) => s.setZoneDropdownOpen);
  const teleportToZone = useGameStore((s) => s.teleportToZone);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!zoneDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setZoneDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [zoneDropdownOpen, setZoneDropdownOpen]);

  const activeLabel = currentZone
    ? ZONE_SHORT_LABELS_VI[currentZone.id]
    : 'Hành lang chính';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        data-testid="zone-nav-trigger"
        aria-expanded={zoneDropdownOpen}
        aria-haspopup="menu"
        onClick={(e) => {
          setZoneDropdownOpen(!zoneDropdownOpen);
          e.currentTarget.blur();
        }}
        className="flex items-center gap-1.5 rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 px-2.5 py-2 text-xs font-semibold text-slate-800 shadow-sm transition-colors hover:bg-white hover:text-slate-950 whitespace-nowrap sm:px-3 sm:py-2.5"
      >
        <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-700" />
        <span data-testid="current-zone-label">{activeLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${
            zoneDropdownOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {zoneDropdownOpen && (
        <div
          role="menu"
          data-testid="zone-nav-menu"
          className="absolute left-0 top-full z-20 mt-1.5 w-56 rounded-xl border border-slate-300 bg-[#fbfaf7] p-1.5 shadow-xl"
        >
          <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-500">
            Đi nhanh đến khu vực
          </div>
          {ZONE_IDS.map((zId) => {
            const zoneObj = OFFICE_MAP_DATA.zones.find((z) => z.id === zId);
            const isCurrent = currentZone?.id === zId;
            return (
              <button
                key={zId}
                type="button"
                role="menuitem"
                data-testid={`zone-nav-item-${zId}`}
                onClick={(e) => {
                  teleportToZone(zId);
                  e.currentTarget.blur();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                  isCurrent
                    ? 'bg-[#223042] text-white'
                    : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-950'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: zoneObj?.accentColor ?? '#64748b' }}
                  />
                  <span>{ZONE_SHORT_LABELS_VI[zId]}</span>
                </span>
                {isCurrent && (
                  <span className="text-[10px] font-semibold text-amber-200">Hiện tại</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Upper-right Player Profile, Working Status & Quick Avatar Customization Popover.
 */
export function ProfilePopover() {
  const nickname = useGameStore((s) => s.nickname);
  const avatarPresetId = useGameStore((s) => s.avatarPresetId);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const hasGlasses = useGameStore((s) => s.hasGlasses);
  const hasHeadphones = useGameStore((s) => s.hasHeadphones);
  const workingStatus = useGameStore((s) => s.workingStatus);
  const profilePopoverOpen = useGameStore((s) => s.profilePopoverOpen);

  const setProfilePopoverOpen = useGameStore((s) => s.setProfilePopoverOpen);
  const setWorkingStatus = useGameStore((s) => s.setWorkingStatus);
  const setAvatarPresetId = useGameStore((s) => s.setAvatarPresetId);
  const setClothingColorId = useGameStore((s) => s.setClothingColorId);
  const setHasGlasses = useGameStore((s) => s.setHasGlasses);
  const setHasHeadphones = useGameStore((s) => s.setHasHeadphones);
  const returnToWelcome = useGameStore((s) => s.returnToWelcome);

  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profilePopoverOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-testid="profile-popover-trigger"]')) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        setProfilePopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [profilePopoverOpen, setProfilePopoverOpen]);

  const activeBadgeId = useEconomyStore((s) => s.profile.activeBadgeId);
  const activeBadge = getAchievementDefinition(activeBadgeId);

  if (!profilePopoverOpen) return null;

  const currentStatus = getWorkingStatusDefinition(workingStatus);

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Hồ sơ và tùy chỉnh nhân vật"
      data-testid="profile-popover"
      className="pointer-events-auto absolute right-0 top-full z-20 mt-2 w-[312px] rounded-2xl border border-slate-300 bg-[#fbfaf7] p-4 shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <AvatarPreviewSvg
            presetId={avatarPresetId}
            clothingColorId={clothingColorId}
            hasGlasses={hasGlasses}
            hasHeadphones={hasHeadphones}
            size={42}
            className="shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold text-slate-900">{nickname}</span>
              {activeBadge && (
                <span
                  data-testid="profile-active-badge"
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                  style={{ backgroundColor: activeBadge.badgeColor }}
                >
                  {activeBadge.badgeLabelVi}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: currentStatus.color }}
              />
              <span>{currentStatus.labelVi}</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setProfilePopoverOpen(false)}
          aria-label="Đóng hồ sơ"
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Working Status Selector */}
      <div className="mt-3">
        <div className="text-[11px] font-semibold text-slate-600">Trạng thái làm việc</div>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          {WORKING_STATUSES.map((st) => {
            const active = st.id === workingStatus;
            return (
              <button
                key={st.id}
                type="button"
                data-testid={`status-btn-${st.id}`}
                onClick={(e) => {
                  setWorkingStatus(st.id);
                  e.currentTarget.blur();
                }}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
                  active
                    ? 'border-slate-800 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: st.color }}
                />
                <span className="truncate">{st.labelVi}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Avatar Preset */}
      <div className="mt-3.5">
        <div className="text-[11px] font-semibold text-slate-600">Kiểu nhân vật</div>
        <div className="mt-1.5 grid grid-cols-5 gap-1.5">
          {AVATAR_PRESETS.map((preset) => {
            const active = preset.id === avatarPresetId;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`avatar-preset-btn-${preset.id}`}
                title={preset.nameVi}
                onClick={(e) => {
                  setAvatarPresetId(preset.id);
                  e.currentTarget.blur();
                }}
                className={`flex flex-col items-center rounded-lg border p-1 transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <AvatarPreviewSvg
                  presetId={preset.id}
                  clothingColorId={preset.defaultShirtId}
                  size={34}
                />
                <span className="mt-0.5 max-w-full truncate text-[10px] font-medium text-slate-700">
                  {preset.id === 'minh'
                    ? 'Minh'
                    : preset.id === 'linh'
                      ? 'Linh'
                      : preset.id === 'huy'
                        ? 'Huy'
                        : preset.id === 'thao'
                          ? 'Thảo'
                          : 'Nam'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Clothing Color Swatches */}
      <div className="mt-3.5">
        <div className="text-[11px] font-semibold text-slate-600">Màu trang phục</div>
        <div className="mt-1.5 flex items-center gap-2">
          {CLOTHING_COLORS.map((color) => {
            const active = color.id === clothingColorId;
            return (
              <button
                key={color.id}
                type="button"
                data-testid={`clothing-color-btn-${color.id}`}
                title={color.nameVi}
                aria-label={`Chọn màu áo ${color.nameVi}`}
                onClick={(e) => {
                  setClothingColorId(color.id);
                  e.currentTarget.blur();
                }}
                className={`h-7 w-7 rounded-lg border-2 transition-transform ${
                  active ? 'scale-105 border-slate-900 ring-2 ring-slate-400' : 'border-white shadow-sm'
                }`}
                style={{ backgroundColor: color.primary }}
              />
            );
          })}
        </div>
      </div>

      {/* Accessory Toggles: Glasses & Headphones */}
      <div className="mt-3.5">
        <div className="text-[11px] font-semibold text-slate-600">Phụ kiện nhân vật</div>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="toggle-glasses"
            aria-pressed={hasGlasses}
            onClick={(e) => {
              setHasGlasses(!hasGlasses);
              e.currentTarget.blur();
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              hasGlasses
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Glasses className="h-3.5 w-3.5" />
            <span>Kính mắt</span>
          </button>
          <button
            type="button"
            data-testid="toggle-headphones"
            aria-pressed={hasHeadphones}
            onClick={(e) => {
              setHasHeadphones(!hasHeadphones);
              e.currentTarget.blur();
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              hasHeadphones
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Headphones className="h-3.5 w-3.5" />
            <span>Tai nghe</span>
          </button>
        </div>
      </div>

      {/* Return to Welcome / Change Nickname */}
      <div className="mt-3.5 border-t border-slate-200 pt-2.5">
        <button
          type="button"
          onClick={returnToWelcome}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
        >
          <UserRoundCog className="h-3.5 w-3.5" />
          <span>Về màn hình chào mừng</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Click-to-Interact Character Profile Card for NPCs / remote colleagues.
 * Positioned neatly on the right side without overlapping chat or profile popover.
 */
export function CharacterProfileCard() {
  const selectedCharacterId = useGameStore((s) => s.selectedCharacterId);
  const remotePlayers = useGameStore((s) => s.remotePlayers);
  const nickname = useGameStore((s) => s.nickname);
  const selectCharacter = useGameStore((s) => s.selectCharacter);
  const waveAtCharacter = useGameStore((s) => s.waveAtCharacter);
  const approachCharacter = useGameStore((s) => s.approachCharacter);
  const setActiveModal = useGameStore((s) => s.setActiveModal);

  const inventory = useEconomyStore((s) => s.profile.inventory);
  const sendGiftToColleague = useEconomyStore((s) => s.sendGiftToColleague);
  const setActiveShopTab = useEconomyStore((s) => s.setActiveShopTab);

  const [giftPickerOpen, setGiftPickerOpen] = useState(false);

  const ownedGifts = useMemo(() => {
    return inventory
      .map((entry) => {
        const item = getCatalogItemById(entry.itemId);
        return item && item.category === 'gift' && entry.quantity > 0 ? { entry, item } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [inventory]);

  useEffect(() => {
    setGiftPickerOpen(false);
  }, [selectedCharacterId]);

  const character = remotePlayers.find((p) => p.id === selectedCharacterId) ?? null;
  if (!character) return null;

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
      className="pointer-events-auto fixed right-4 top-20 z-20 w-[280px] rounded-2xl border border-slate-300 bg-[#fbfaf7] p-3.5 shadow-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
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
                className="truncate text-sm font-bold text-slate-900"
              >
                {character.nickname}
              </span>
              {character.isNpc && (
                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                  Đồng nghiệp Demo
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-600">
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
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-3 space-y-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-xs text-slate-600">
        <div className="flex items-center justify-between gap-2">
          <span className="shrink-0 whitespace-nowrap text-slate-500">Khu vực:</span>
          <span className="truncate font-semibold text-slate-800">{zoneLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="shrink-0 whitespace-nowrap text-slate-500">Hoạt động:</span>
          <span className="truncate font-medium text-slate-800">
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
          className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-2 text-[11px] font-semibold text-slate-800 transition-colors hover:bg-slate-100"
        >
          <Hand className="h-3.5 w-3.5 text-amber-600" />
          <span>Vẫy tay</span>
        </button>
        <button
          type="button"
          data-testid="character-gift-btn"
          onClick={(e) => {
            setGiftPickerOpen((o) => !o);
            e.currentTarget.blur();
          }}
          className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-[11px] font-semibold transition-colors ${
            giftPickerOpen
              ? 'border-pink-500 bg-pink-600 text-white'
              : 'border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100'
          }`}
        >
          <Gift className="h-3.5 w-3.5" />
          <span>Tặng quà</span>
        </button>
        <button
          type="button"
          data-testid="character-approach-btn"
          onClick={(e) => {
            approachCharacter(character.id);
            e.currentTarget.blur();
          }}
          className="flex items-center justify-center gap-1 rounded-lg bg-[#223042] px-2 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-[#182331]"
        >
          <Navigation className="h-3.5 w-3.5" />
          <span>Tới gần</span>
        </button>
      </div>

      {giftPickerOpen && (
        <div
          className="mt-2.5 rounded-xl border border-pink-200 bg-white p-2.5"
          data-testid="character-gift-picker"
        >
          <div className="mb-1.5 text-[11px] font-bold text-pink-800">
            Chọn quà tặng cho {character.nickname}
          </div>
          {ownedGifts.length === 0 ? (
            <div className="space-y-2 text-[11px] text-slate-500">
              <p>Bạn chưa có món quà nào trong kho.</p>
              <button
                type="button"
                onClick={() => {
                  setActiveShopTab('shop');
                  setActiveModal('shop');
                }}
                className="w-full rounded-lg bg-pink-600 py-1.5 font-semibold text-white hover:bg-pink-700"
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
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs font-semibold text-slate-800 hover:border-pink-300 hover:bg-pink-50"
                >
                  <span className="truncate">{item.nameVi}</span>
                  <span className="shrink-0 text-[10px] font-bold text-pink-700">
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

function RemotePlayerNameplateItem({ player }: { player: NetworkPlayerSnapshot }) {
  const selectCharacter = useGameStore((s) => s.selectCharacter);
  const selectedCharacterId = useGameStore((s) => s.selectedCharacterId);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId = 0;
    const sync = () => {
      const el = anchorRef.current;
      const anchor = remoteScreenAnchors.get(player.id);
      if (el) {
        if (anchor && anchor.visible) {
          el.style.opacity = '1';
          el.style.transform = `translate3d(${anchor.screenX.toFixed(1)}px, ${anchor.screenY.toFixed(1)}px, 0) translate3d(-50%, -100%, 0)`;
        } else {
          el.style.opacity = '0';
        }
      }
      rafId = window.requestAnimationFrame(sync);
    };
    rafId = window.requestAnimationFrame(sync);
    return () => window.cancelAnimationFrame(rafId);
  }, [player.id]);

  const statusDef = getWorkingStatusDefinition(player.workingStatus ?? 'available');
  const isSelected = selectedCharacterId === player.id;

  return (
    <div
      ref={anchorRef}
      style={{ opacity: 0, willChange: 'transform' }}
      className="pointer-events-none fixed left-0 top-0 z-[4] flex flex-col items-center gap-1 select-none"
    >
      {player.speechBubble && (
        <div
          data-testid={`remote-speech-${player.id}`}
          className="relative w-max min-w-[110px] max-w-[215px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-center text-[11px] font-medium leading-snug text-slate-900 shadow-md"
        >
          <span className="block break-words">{player.speechBubble.text}</span>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-slate-300 bg-white"
          />
        </div>
      )}

      <button
        type="button"
        data-testid={`remote-tag-${player.id}`}
        onClick={(e) => {
          e.stopPropagation();
          selectCharacter(player.id);
          e.currentTarget.blur();
        }}
        className={`pointer-events-auto flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide shadow-sm transition-colors whitespace-nowrap ${
          isSelected
            ? 'border-blue-400 bg-blue-900/95 text-white'
            : 'border-slate-700/40 bg-slate-900/85 text-white hover:bg-slate-800'
        }`}
      >
        <span
          aria-hidden="true"
          className="inline-block h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: statusDef.color }}
        />
        <span>{player.nickname}</span>
      </button>
    </div>
  );
}

/**
 * Pure React DOM overlay tracking all remote players / demo NPCs (zero Drei <Html>).
 */
export function RemoteNameplatesOverlay() {
  const remotePlayers = useGameStore((s) => s.remotePlayers);
  if (remotePlayers.length === 0) return null;

  return (
    <>
      {remotePlayers.map((player) => (
        <RemotePlayerNameplateItem key={player.id} player={player} />
      ))}
    </>
  );
}
