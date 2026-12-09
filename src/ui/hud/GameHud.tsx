import { useMinigamesStore } from '../../modules/activities/minigames';
import type { MiniGameId } from '../../kernel/types/activity';
import type { AchievementId } from '../../kernel/types/activity';
import { ItemActionMenu } from './ItemActionMenu';
import { BRAND } from '../../kernel/config/brand';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { logout } from '../../app/sessionLifecycle';
import { getAchievementDefinition, useAchievementsStore } from '../../modules/activities/achievements';
import { getCatalogItemById, useInventoryStore } from '../../modules/inventory';
import { useQuestsStore, getSeasonalEventDefinition } from '../../modules/activities/quests';
import { useCommerceStore } from '../../modules/commerce';
import { useWalletStore } from '../../modules/economy';
import { useIdentityStore, canAccessChatChannel, hasPermission, ProfilePopover } from '../../modules/identity';
import { useGiftsStore, useSocialStore, OfficeChatPanel, CharacterProfileCard } from '../../modules/social';
import { useMemo } from 'react';
import {
  Camera,
  ChevronDown,
  Compass,
  Eye,
  Hammer,
  LocateFixed,
  RotateCcw,
  RotateCw,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { getObjectDefinitionByItemId } from '../../../shared/world/objects';
import { getWorkingStatusDefinition } from '../../world/config/officeContent';

import {
  CAMERA_MODE_DESCRIPTIONS_VI,
  CAMERA_MODE_LABELS_VI,
  CAMERA_MODE_SHORT_LABELS_VI,
} from '../../world/engine/cameraMath';

import { nudgeCameraYaw, resetCameraView } from '../../world/scene/IsometricCameraRig';
import { useBuildModeStore } from '../../world/store/useBuildModeStore';
import { useWorldStore } from '../../world/store/useWorldStore';
import { useWorldProjection } from '../../world/store/useWorldProjection';
import { useOverlayUiStore } from '../overlay/OverlayManager';
import { AvatarPreviewSvg } from '../shared/AvatarPreviewSvg';
import { BuildModeBar } from './BuildModeBar';
import { ControlsHelp } from './ControlsHelp';
import { FOCUS_RING, getHudTheme } from './hudTheme';

import { PlayerNameplateOverlay } from './PlayerNameplateOverlay';
import { WorkspaceDock } from './WorkspaceDock';
import { WorldHoverTooltip } from './WorldHoverTooltip';
import { BrandLogo } from '../shared/BrandLogo';
import { SettingsPopover } from '../overlays/SettingsPopover';

import { RemoteNameplatesOverlay } from '../overlays/RemoteNameplatesOverlay';
import { ZoneNavDropdown } from '../overlays/ZoneNavDropdown';
import { WorldModals } from '../modals/WorldModals';

const HUD_CAMERA_ROTATE_STEP = Math.PI / 6; // 30 degrees per click

/**
 * XBrain Office interaction framework — Four-Zone HUD.
 * Keeps >= 80% of the central 3D viewport unobstructed across 1280×720 and 1440×900:
 * - Top-Left: Location + Online Presence + ZoneNavDropdown (+ seasonal chip if active)
 * - Top-Right: OC Balance + Camera Controls (Rotate L/R, Cycle V) + Settings Popover + Profile Popover
 * - Bottom-Center: ContextActionPill + WorkspaceDock (+ dismissible toasts)
 * - Bottom-Left: OfficeChatPanel (+ EmotePicker)
 * - Bottom-Right: Compact ControlsHelp (?) trigger
 */
export function GameHud() {
  const inventory = useInventoryStore((s) => s.inventory);
  const activeBadgeId = useAchievementsStore((s) => s.activeBadgeId);
  const nickname = useIdentityStore((s) => s.nickname);
  const sessionUser = useIdentityStore((s) => s.sessionUser);
  const avatarPresetId = useIdentityStore((s) => s.avatarPresetId);
  const clothingColorId = useIdentityStore((s) => s.clothingColorId);
  const hasGlasses = useIdentityStore((s) => s.hasGlasses);
  const hasHeadphones = useIdentityStore((s) => s.hasHeadphones);
  const workingStatus = useIdentityStore((s) => s.workingStatus);
  const onlineCount = useSocialStore((s) => s.onlineCount);
  const roomMovementReady = useWorldProjection((s) => s.roomMovementReady);
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const cameraMode = useWorldStore((s) => s.cameraMode);
  const profilePopoverOpen = useOfficeOverlayStore((s) => s.profilePopoverOpen);

  const cycleCameraMode = useWorldStore((s) => s.cycleCameraMode);
  const setProfilePopoverOpen = useOfficeOverlayStore((s) => s.setProfilePopoverOpen);
  const setActiveModal = useOfficeOverlayStore((s) => s.setActiveModal);

  const walletBalance = useWalletStore((s) => s.walletBalance);
  const activeSeasonalEvent = useQuestsStore((s) => s.activeSeasonalEvent);
  const publicCollections = useCommerceStore((s) => s.publicShowcases);
  const openDeskShowcase = useOfficeOverlayStore((s) => s.openDeskShowcase);
  const setActiveShopTab = useCommerceStore((s) => s.setActiveShopTab);

  const settingsPopoverOpen = useOverlayUiStore((s) => s.settingsPopoverOpen);
  const setSettingsPopoverOpen = useOverlayUiStore((s) => s.setSettingsPopoverOpen);

  const theme = getHudTheme(lightingMode);
  const statusDef = getWorkingStatusDefinition(workingStatus);

  const seasonalDef = useMemo(() => getSeasonalEventDefinition(activeSeasonalEvent), [activeSeasonalEvent]);

  const openGame = (game: MiniGameId) => {
    useMinigamesStore.getState().setActiveGameTab(game);
    setActiveModal('gameCenter');
  };

  return (
    <>
      <PlayerNameplateOverlay />
      <RemoteNameplatesOverlay />
      <WorldHoverTooltip />
      <CharacterProfileCard
        nickname={nickname}
        inventory={inventory}
        getCatalogItemById={getCatalogItemById}
        openShop={() => {
          setActiveShopTab('shop');
          setActiveModal('shop');
        }}
        visitDesk={openDeskShowcase}
        openGame={openGame}
        publicCollections={publicCollections}
        badgeName={(id) => getAchievementDefinition(id as AchievementId)?.badgeLabelVi ?? id}
        canPlay={hasPermission(sessionUser, 'minigame.play')}
        canSendPersistentGift={hasPermission(sessionUser, 'gift.send')}
        composeGift={(recipient) => {
          useGiftsStore.getState().setDraftGiftRecipient(recipient);
          setActiveShopTab('gifts');
          setActiveModal('shop');
        }}
      />
      <WorldModals />

      <div
        aria-label={`Giao diện ${BRAND.name}`}
        className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:p-3.5 sm:pb-[calc(0.875rem+env(safe-area-inset-bottom))] md:pb-3.5"
      >
        {/* TOP ROW: Zone 1 (Top-Left) & Zone 2 (Top-Right) */}
        <div className="flex shrink-0 flex-col items-start gap-2 lg:flex-row lg:justify-between">
          {/* ZONE 1 — TOP LEFT: Brand + Online Presence + ZoneNavDropdown */}
          <div className="pointer-events-auto relative flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:gap-2 lg:w-auto">
            <div className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 sm:px-3 ${theme.panel}`}>
              <BrandLogo size="sm" isDark={theme.isDark} decorative />
              <div className="min-w-0 leading-tight">
                <div
                  className={`text-xs font-bold tracking-tight whitespace-nowrap sm:text-[13px] ${theme.textPrimary}`}
                >
                  {BRAND.name}
                </div>
                <div className={`flex items-center gap-1 text-[11px] whitespace-nowrap ${theme.textMuted}`}>
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${roomMovementReady ? 'bg-emerald-500' : 'bg-amber-500'}`}
                    aria-hidden="true"
                  />
                  {roomMovementReady && (
                    <span
                      data-testid="human-presence-count"
                      className={`font-mono-num font-semibold ${theme.textSecondary}`}
                    >
                      {onlineCount} người trực tuyến
                    </span>
                  )}
                  <span
                    role="status"
                    className={roomMovementReady ? 'sr-only' : `font-semibold ${theme.textSecondary}`}
                  >
                    {roomMovementReady ? '' : 'Đang kết nối lại…'}
                  </span>
                </div>
              </div>
            </div>

            <ZoneNavDropdown />

            {activeSeasonalEvent !== 'normal' && (
              <div
                className="hidden items-center gap-1.5 rounded-xl border border-white/40 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-sm whitespace-nowrap xl:flex"
                style={{ backgroundColor: seasonalDef.accentColor }}
                data-testid="active-seasonal-banner"
              >
                <span>{seasonalDef.nameVi}</span>
              </div>
            )}
          </div>

          {/* ZONE 2 — TOP RIGHT: OC Balance + Camera Controls + Settings + Profile */}
          <div className="pointer-events-auto relative flex w-full min-w-0 shrink-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2 lg:w-auto lg:flex-nowrap">
            {/* OC Balance Pill */}
            {hasPermission(sessionUser, 'economy.earn') && (
              <button
                type="button"
                data-testid="hud-coin-pill"
                title="Ví Office Coins (OC) — Xem lịch sử giao dịch"
                onClick={(e) => {
                  setActiveShopTab('history');
                  setActiveModal('shop');
                  e.currentTarget.blur();
                }}
                className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-extrabold transition-colors whitespace-nowrap ${FOCUS_RING} ${
                  theme.isDark
                    ? 'border-amber-500/60 bg-amber-950/85 text-amber-200 hover:bg-amber-900/90'
                    : 'border-amber-300 bg-amber-50/95 text-amber-900 hover:bg-amber-100'
                }`}
              >
                <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-[#DF7138]" />
                <span className="font-mono-num">{walletBalance.toLocaleString('vi-VN')} OC</span>
              </button>
            )}

            {/* Camera Control Cluster: Rotate Left | Mode [V] | Rotate Right | Reset */}
            <div
              role="group"
              aria-label="Điều khiển góc nhìn"
              data-testid="camera-control-group"
              className={`flex min-h-[36px] shrink-0 items-center gap-0.5 rounded-xl border p-0.5 ${theme.panel}`}
            >
              <button
                type="button"
                data-testid="camera-rotate-left-btn"
                aria-label="Xoay camera sang trái (Phím Q)"
                title="Xoay camera sang trái (Phím Q)"
                onClick={(e) => {
                  nudgeCameraYaw(HUD_CAMERA_ROTATE_STEP);
                  e.currentTarget.blur();
                }}
                className={`flex h-8 w-7 items-center justify-center rounded-lg transition-colors sm:w-8 ${FOCUS_RING} ${theme.buttonIdle}`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <span aria-hidden="true" className={`h-4 w-px ${theme.dividerBar}`} />

              <button
                type="button"
                data-testid="camera-mode-button"
                onClick={(e) => {
                  cycleCameraMode();
                  e.currentTarget.blur();
                }}
                aria-label={`${CAMERA_MODE_LABELS_VI[cameraMode]} — Nhấn để đổi góc nhìn (Phím V)`}
                title={`${CAMERA_MODE_DESCRIPTIONS_VI[cameraMode]} · Nhấn hoặc bấm phím V để đổi góc nhìn`}
                className={`flex h-8 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap xl:px-2.5 xl:text-xs ${FOCUS_RING} ${theme.buttonIdle}`}
              >
                {cameraMode === 'isometric' ? (
                  <Compass className="h-3.5 w-3.5 shrink-0 text-[#DF7138]" aria-hidden="true" />
                ) : cameraMode === 'thirdPerson' ? (
                  <Eye className="h-3.5 w-3.5 shrink-0 text-[#DF7138]" aria-hidden="true" />
                ) : cameraMode === 'firstPerson' ? (
                  <User className="h-3.5 w-3.5 shrink-0 text-[#DF7138]" aria-hidden="true" />
                ) : (
                  <Camera className={`h-3.5 w-3.5 shrink-0 ${theme.iconMuted}`} aria-hidden="true" />
                )}
                <span className="sr-only sm:not-sr-only">{CAMERA_MODE_SHORT_LABELS_VI[cameraMode]}</span>
                <kbd
                  className={`font-mono-num hidden rounded px-1 py-0.5 text-[10px] font-bold sm:inline ${theme.kbd}`}
                >
                  V
                </kbd>
              </button>

              <span aria-hidden="true" className={`h-4 w-px ${theme.dividerBar}`} />

              <button
                type="button"
                data-testid="camera-rotate-right-btn"
                aria-label="Xoay camera sang phải (Phím R)"
                title="Xoay camera sang phải (Phím R)"
                onClick={(e) => {
                  nudgeCameraYaw(-HUD_CAMERA_ROTATE_STEP);
                  e.currentTarget.blur();
                }}
                className={`flex h-8 w-7 items-center justify-center rounded-lg transition-colors sm:w-8 ${FOCUS_RING} ${theme.buttonIdle}`}
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="camera-reset-btn"
                aria-label="Đặt lại góc nhìn và thu phóng mặc định"
                title="Đặt lại góc nhìn & thu phóng"
                onClick={(e) => {
                  resetCameraView();
                  e.currentTarget.blur();
                }}
                className={`hidden h-8 w-7 items-center justify-center rounded-lg transition-colors md:flex ${FOCUS_RING} ${theme.buttonIdle}`}
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Full Construction Build Mode Toggle Pill (Administrators) */}
            {hasPermission(sessionUser, 'admin.office.configure') && <BuildModeTogglePill theme={theme} />}

            {/* Settings Popover Trigger (Lighting + Graphics Quality + Audio + Camera Reset) */}
            <button
              type="button"
              data-testid="settings-popover-trigger"
              data-overlay-trigger="popover:settings"
              aria-expanded={settingsPopoverOpen}
              aria-haspopup="dialog"
              aria-label="Cài đặt hiển thị và âm thanh"
              title="Cài đặt (Ánh sáng, Đồ họa, Âm thanh)"
              onClick={(e) => {
                setSettingsPopoverOpen(!settingsPopoverOpen);
                if (e.detail !== 0) e.currentTarget.blur();
              }}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${FOCUS_RING} ${
                settingsPopoverOpen ? `border-transparent ${theme.accentActive}` : `${theme.panel} ${theme.buttonIdle}`
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            {hasPermission(sessionUser, 'admin.console.access') && (
              <button
                type="button"
                data-testid="hud-open-admin-console-btn"
                data-overlay-trigger="modal:adminConsole"
                aria-haspopup="dialog"
                title="Mở Bảng điều khiển Quản trị"
                onClick={(event) => {
                  setActiveModal('adminConsole', event.currentTarget);
                  event.currentTarget.blur();
                }}
                className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${FOCUS_RING} ${theme.panel} ${theme.buttonIdle}`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Quản trị</span>
              </button>
            )}

            {/* Clickable Player Profile Trigger */}
            <button
              type="button"
              data-testid="profile-popover-trigger"
              data-overlay-trigger="popover:profile"
              aria-expanded={profilePopoverOpen}
              aria-haspopup="dialog"
              onClick={(e) => {
                setProfilePopoverOpen(!profilePopoverOpen);
                if (e.detail !== 0) e.currentTarget.blur();
              }}
              className={`flex min-h-[36px] min-w-0 shrink-0 items-center gap-2 rounded-xl border px-2 py-1 text-left transition-colors xl:px-2.5 ${FOCUS_RING} ${theme.panel}`}
            >
              <AvatarPreviewSvg
                presetId={avatarPresetId}
                clothingColorId={clothingColorId}
                hasGlasses={hasGlasses}
                hasHeadphones={hasHeadphones}
                size={28}
                className="shrink-0"
              />
              <div className="min-w-0 pr-0.5 leading-tight">
                <div
                  data-testid="hud-player-nickname"
                  className={`max-w-[82px] truncate text-xs font-bold xl:max-w-[116px] ${theme.textPrimary}`}
                >
                  {nickname}
                </div>
                <div className={`flex items-center gap-1 text-[11px] whitespace-nowrap ${theme.textMuted}`}>
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: statusDef.color }}
                  />
                  <span data-testid="hud-player-status">{statusDef.labelVi}</span>
                </div>
              </div>
              <ChevronDown
                className={`hidden h-3.5 w-3.5 shrink-0 transition-transform sm:block ${theme.iconMuted} ${
                  profilePopoverOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <SettingsPopover />
            <ProfilePopover activeBadge={getAchievementDefinition(activeBadgeId)} logout={logout} />
          </div>
        </div>

        {/* On narrow screens the whole dock stack gets its own row, including contextual controls. */}
        <div className="flex min-h-0 flex-col gap-2">
          {/* Keep the dock itself in view when its contextual stack needs to scroll on a short screen. */}
          <div className="flex min-h-0 flex-col-reverse overflow-y-auto md:contents">
            <div className="flex shrink-0 flex-col items-center gap-1.5 md:fixed md:bottom-3.5 md:left-1/2 md:z-20 md:-translate-x-1/2">
              <BuildModeBar />
              <ItemActionMenu />
              <WorkspaceDock />
            </div>
          </div>

          {/* ZONE 4 — BOTTOM CORNERS: Bottom-Left Chat (+ Emotes) | Bottom-Right ControlsHelp (?) */}
          <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
            <OfficeChatPanel openGame={openGame} canJoinMeeting={canAccessChatChannel(sessionUser, 'meeting:A03')} />
            <ControlsHelp />
          </div>
        </div>
      </div>
    </>
  );
}

function BuildModeTogglePill({ theme }: { theme: ReturnType<typeof getHudTheme> }) {
  const active = useBuildModeStore((s) => s.active);
  const toggleBuildMode = useBuildModeStore((s) => s.toggleBuildMode);

  return (
    <button
      type="button"
      data-testid="hud-build-mode-btn"
      aria-pressed={active}
      title="Bật/tắt Chế độ Xây dựng (Phím B)"
      onClick={(e) => {
        const inv = useInventoryStore.getState();
        const preferred =
          inv.selectedItemId && getObjectDefinitionByItemId(inv.selectedItemId, inv.catalogRevisions)
            ? inv.selectedItemId
            : (inv.inventory.find(
                (entry) =>
                  entry.quantity > 0 && Boolean(getObjectDefinitionByItemId(entry.itemId, inv.catalogRevisions)),
              )?.itemId ?? null);
        toggleBuildMode(preferred, { quickPlacement: false });
        e.currentTarget.blur();
      }}
      className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${FOCUS_RING} ${
        active ? `border-transparent ${theme.accentActive}` : `${theme.panel} ${theme.buttonIdle}`
      }`}
    >
      <Hammer className="h-3.5 w-3.5 shrink-0" />
      <span className="hidden sm:inline">Xây dựng</span>
      <kbd className={`font-mono-num hidden rounded px-1 py-0.5 text-[10px] font-bold xl:inline ${theme.kbd}`}>B</kbd>
    </button>
  );
}
