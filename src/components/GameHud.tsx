import {
  Camera,
  ChevronDown,
  Coffee,
  Laptop,
  Moon,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getWorkingStatusDefinition } from '../config/officeContent';
import { CAMERA_MODE_LABELS_VI } from '../engine/cameraMath';
import { LIGHTING_MODE_ORDER, LIGHTING_PRESETS } from '../engine/lighting';
import { useGameStore } from '../store/useGameStore';
import type { LightingMode } from '../types/game';
import { AvatarPreviewSvg } from './AvatarPreviewSvg';
import { ControlsGuidePanel } from './hud/ControlsGuidePanel';
import { FOCUS_RING, getHudTheme } from './hud/hudTheme';
import { OfficeChatPanel } from './hud/OfficeChatPanel';
import { PlayerNameplateOverlay } from './hud/PlayerNameplateOverlay';
import {
  CharacterProfileCard,
  ProfilePopover,
  RemoteNameplatesOverlay,
  ZoneNavDropdown,
} from './ProfileAndNpcOverlays';
import { V2HudToolbar } from './V2HudToolbar';
import { WorldModals } from './WorldModals';

function LightingIcon({ mode }: { mode: LightingMode }) {
  if (mode === 'day') return <Sun className="h-3.5 w-3.5" />;
  if (mode === 'sunset') return <Sunset className="h-3.5 w-3.5" />;
  return <Moon className="h-3.5 w-3.5" />;
}

export function GameHud() {
  const nickname = useGameStore((s) => s.nickname);
  const avatarPresetId = useGameStore((s) => s.avatarPresetId);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const hasGlasses = useGameStore((s) => s.hasGlasses);
  const hasHeadphones = useGameStore((s) => s.hasHeadphones);
  const workingStatus = useGameStore((s) => s.workingStatus);
  const onlineCount = useGameStore((s) => s.onlineCount);
  const remoteCount = useGameStore((s) => s.remotePlayers.length);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const audioEnabled = useGameStore((s) => s.audioEnabled);
  const heldItem = useGameStore((s) => s.heldItem);
  const activeInteractionHint = useGameStore((s) => s.activeInteraction?.hintVi ?? null);
  const sittingChairId = useGameStore((s) => s.sittingChairId);
  const nearbyChairId = useGameStore((s) => s.nearbyChairId);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const profilePopoverOpen = useGameStore((s) => s.profilePopoverOpen);

  const executeContextualInteraction = useGameStore((s) => s.executeContextualInteraction);
  const setLightingMode = useGameStore((s) => s.setLightingMode);
  const toggleAudio = useGameStore((s) => s.toggleAudio);
  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const setProfilePopoverOpen = useGameStore((s) => s.setProfilePopoverOpen);

  const theme = getHudTheme(lightingMode);
  const statusDef = getWorkingStatusDefinition(workingStatus);
  const totalPresent = onlineCount + remoteCount;

  const fallbackHint = sittingChairId
    ? 'Nhấn E để đứng dậy'
    : nearbyChairId
      ? 'Nhấn E để ngồi'
      : null;
  const interactionHintText = activeInteractionHint ?? fallbackHint;

  return (
    <>
      <PlayerNameplateOverlay />
      <RemoteNameplatesOverlay />
      <CharacterProfileCard />
      <V2HudToolbar />
      <WorldModals />

      <div
        aria-label="Giao diện văn phòng ảo"
        className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-3.5"
      >
        {/* TOP ROW: Left Brand + Zone Nav | Right Lighting + Audio + Camera + Profile */}
        <div className="flex items-start justify-between gap-2">
          {/* TOP LEFT: Game Logo + Online Presence + Quick Zone Navigation Dropdown */}
          <div className="pointer-events-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
            <div
              className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 sm:gap-2.5 sm:px-3 ${theme.panel}`}
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 44 44"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect width="44" height="44" rx="9" fill={theme.isDark ? '#1e293b' : '#223042'} />
                <polygon points="22,8 34,15 22,22 10,15" fill="#e5c79e" />
                <polygon points="10,15 22,22 22,36 10,29" fill="#5e8cb8" />
                <polygon points="34,15 22,22 22,36 34,29" fill="#3a648c" />
              </svg>
              <div className="min-w-0 leading-tight">
                <div className={`text-xs font-bold tracking-tight whitespace-nowrap sm:text-[13px] ${theme.textPrimary}`}>
                  Virtual Office
                </div>
                <div className={`flex items-center gap-1.5 text-[11px] whitespace-nowrap ${theme.textMuted}`}>
                  <span className={`font-mono-num font-semibold ${theme.textSecondary}`}>
                    {totalPresent} hiện diện
                  </span>
                  <span aria-hidden="true" className="hidden xl:inline">
                    ·
                  </span>
                  <span className="hidden xl:inline">Demo nội bộ</span>
                </div>
              </div>
            </div>

            <ZoneNavDropdown />
          </div>

          {/* TOP RIGHT: Lighting Selector + Audio Toggle + Camera Mode + Player Profile Popover */}
          <div className="pointer-events-auto relative flex min-w-0 shrink-0 items-center justify-end gap-1.5 sm:gap-2">
            {/* 3-Mode Lighting Segmented Switch */}
            <div
              role="group"
              aria-label="Chế độ ánh sáng văn phòng"
              className={`hidden items-center rounded-xl border p-1 lg:flex ${theme.panel}`}
            >
              {LIGHTING_MODE_ORDER.map((mode) => {
                const active = lightingMode === mode;
                const label = LIGHTING_PRESETS[mode].labelVi;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`lighting-btn-${mode}`}
                    aria-pressed={active}
                    onClick={(e) => {
                      setLightingMode(mode);
                      e.currentTarget.blur();
                    }}
                    className={`flex min-h-[28px] items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
                      active ? theme.buttonActive : theme.buttonIdle
                    }`}
                  >
                    <LightingIcon mode={mode} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact Speaker Sound Toggle */}
            <button
              type="button"
              data-testid="audio-toggle-btn"
              aria-pressed={audioEnabled}
              aria-label={audioEnabled ? 'Tắt âm thanh hiệu ứng' : 'Bật âm thanh hiệu ứng'}
              title={audioEnabled ? 'Âm thanh: Đang bật' : 'Âm thanh: Đang tắt'}
              onClick={(e) => {
                toggleAudio();
                e.currentTarget.blur();
              }}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${FOCUS_RING} ${
                audioEnabled
                  ? theme.panel
                  : theme.isDark
                    ? 'border-slate-700 bg-slate-800/90 text-slate-400 hover:bg-slate-700'
                    : 'border-slate-300/90 bg-slate-200/95 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            {/* Camera Mode Selector */}
            <button
              type="button"
              data-testid="camera-mode-button"
              onClick={(e) => {
                cycleCameraMode();
                e.currentTarget.blur();
              }}
              aria-label={`${CAMERA_MODE_LABELS_VI[cameraMode]} — Nhấn để đổi góc nhìn (Phím V)`}
              title="Đổi góc nhìn (Phím V)"
              className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap xl:px-3 xl:text-xs ${FOCUS_RING} ${theme.panel} ${theme.buttonIdle}`}
            >
              <Camera className={`h-3.5 w-3.5 shrink-0 ${theme.iconMuted}`} />
              <span>{CAMERA_MODE_LABELS_VI[cameraMode]}</span>
              <kbd
                className={`font-mono-num hidden rounded px-1.5 py-0.5 text-[10px] font-semibold sm:inline ${theme.kbd}`}
              >
                V
              </kbd>
            </button>

            {/* Clickable Player Profile Trigger */}
            <button
              type="button"
              data-testid="profile-popover-trigger"
              aria-expanded={profilePopoverOpen}
              aria-haspopup="dialog"
              onClick={(e) => {
                setProfilePopoverOpen(!profilePopoverOpen);
                e.currentTarget.blur();
              }}
              className={`flex min-h-[36px] min-w-0 shrink-0 items-center gap-2 rounded-xl border px-2 py-1 text-left transition-colors xl:px-2.5 ${FOCUS_RING} ${theme.panel}`}
            >
              <AvatarPreviewSvg
                presetId={avatarPresetId}
                clothingColorId={clothingColorId}
                hasGlasses={hasGlasses}
                hasHeadphones={hasHeadphones}
                size={30}
                className="shrink-0"
              />
              <div className="min-w-0 pr-0.5 leading-tight">
                <div
                  data-testid="hud-player-nickname"
                  className={`max-w-[84px] truncate text-xs font-bold xl:max-w-[120px] ${theme.textPrimary}`}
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
                className={`h-3.5 w-3.5 shrink-0 transition-transform ${theme.iconMuted} ${
                  profilePopoverOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <ProfilePopover />
          </div>
        </div>

        {/* CENTER-BOTTOM: Held Item Indicator & Centralized Contextual E-Key Hint */}
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1.5">
          {heldItem && (
            <div
              data-testid="held-item-indicator"
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold shadow-sm whitespace-nowrap ${theme.panel}`}
            >
              {heldItem === 'laptop' ? (
                <>
                  <Laptop className="h-3.5 w-3.5 text-sky-500" />
                  <span>Đang cầm: Laptop</span>
                </>
              ) : (
                <>
                  <Coffee className="h-3.5 w-3.5 text-amber-500" />
                  <span>Đang cầm: Ly cà phê nóng</span>
                </>
              )}
            </div>
          )}

          {interactionHintText && (
            <button
              type="button"
              data-testid="contextual-interact-hint"
              onClick={(e) => {
                executeContextualInteraction();
                e.currentTarget.blur();
              }}
              className={`pointer-events-auto flex min-h-[38px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold text-white shadow-lg transition-colors whitespace-nowrap ${FOCUS_RING} ${
                theme.isDark
                  ? 'border-sky-500/70 bg-slate-900/95 hover:bg-slate-800'
                  : 'border-slate-700 bg-slate-900/95 hover:bg-slate-800'
              }`}
            >
              <kbd className="font-mono-num rounded bg-white/15 px-1.5 py-0.5 text-xs font-semibold text-amber-200">
                E
              </kbd>
              <span>{interactionHintText}</span>
            </button>
          )}
        </div>

        {/* BOTTOM ROW: Bottom-Left Chat Interface | Bottom-Right Controls Guide */}
        <div className="flex items-end justify-between gap-3">
          <OfficeChatPanel />
          <ControlsGuidePanel />
        </div>
      </div>
    </>
  );
}
