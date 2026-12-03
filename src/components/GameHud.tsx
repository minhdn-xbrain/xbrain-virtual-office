import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Coffee,
  Laptop,
  MessageSquare,
  Moon,
  Send,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { EMOTES } from '../config/avatars';
import { getWorkingStatusDefinition } from '../config/officeContent';
import { CAMERA_MODE_LABELS_VI } from '../engine/cameraMath';
import { getChannelLabelVi } from '../engine/chatFilter';
import { LIGHTING_MODE_ORDER, LIGHTING_PRESETS } from '../engine/lighting';
import { getAchievementDefinition } from '../engine/livingOfficeEngine';
import { playerRuntime } from '../engine/playerRuntime';
import { useEconomyStore } from '../store/useEconomyStore';
import { useGameStore } from '../store/useGameStore';
import type { LightingMode } from '../types/game';
import { AvatarPreviewSvg } from './AvatarPreviewSvg';
import {
  CharacterProfileCard,
  ProfilePopover,
  RemoteNameplatesOverlay,
  ZoneNavDropdown,
} from './ProfileAndNpcOverlays';
import { V2HudToolbar } from './V2HudToolbar';
import { WorldModals } from './WorldModals';

/**
 * Floating 3D-tracked nickname, working status indicator, emote badge, and 6-second speech bubble
 * rendered directly in the standard React DOM tree (zero Drei <Html>)
 * and hidden for the local player in First-Person mode.
 */
function PlayerNameplateOverlay() {
  const nickname = useGameStore((s) => s.nickname);
  const workingStatus = useGameStore((s) => s.workingStatus);
  const speechBubble = useGameStore((s) => s.speechBubble);
  const activeEmote = useGameStore((s) => s.activeEmote);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const activeBadgeId = useEconomyStore((s) => s.profile.activeBadgeId);
  const activeBadge = useMemo(() => getAchievementDefinition(activeBadgeId), [activeBadgeId]);

  const anchorRef = useRef<HTMLDivElement>(null);

  const activeEmoteDef = useMemo(
    () => (activeEmote ? EMOTES.find((e) => e.type === activeEmote.type) ?? null : null),
    [activeEmote],
  );
  const statusDef = useMemo(
    () => getWorkingStatusDefinition(workingStatus),
    [workingStatus],
  );

  useEffect(() => {
    if (cameraMode === 'firstPerson') return;

    let rafId = 0;
    const syncPosition = () => {
      const el = anchorRef.current;
      if (el) {
        if (playerRuntime.screenVisible) {
          el.style.opacity = '1';
          el.style.transform = `translate3d(${playerRuntime.screenX.toFixed(1)}px, ${playerRuntime.screenY.toFixed(1)}px, 0) translate3d(-50%, -100%, 0)`;
        } else {
          el.style.opacity = '0';
        }
      }
      rafId = window.requestAnimationFrame(syncPosition);
    };

    rafId = window.requestAnimationFrame(syncPosition);
    return () => window.cancelAnimationFrame(rafId);
  }, [cameraMode]);

  if (cameraMode === 'firstPerson') return null;

  const displayName = nickname.trim() || 'Khách';

  return (
    <div
      ref={anchorRef}
      style={{
        opacity: 0,
        willChange: 'transform',
      }}
      className="pointer-events-none fixed left-0 top-0 z-[5] flex flex-col items-center gap-1.5 select-none"
    >
      {speechBubble && (
        <div
          data-testid="player-speech-bubble"
          className="relative w-max min-w-[120px] max-w-[230px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-xs font-medium leading-snug text-slate-900 shadow-md"
        >
          <span className="block break-words">{speechBubble.text}</span>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-slate-300 bg-white"
          />
        </div>
      )}

      {activeEmoteDef && (
        <div
          data-testid="player-emote-badge"
          className="rounded-md px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm whitespace-nowrap"
          style={{ backgroundColor: activeEmoteDef.accentColor }}
        >
          {activeEmoteDef.labelVi}
        </div>
      )}

      <div
        data-testid="player-nickname-tag"
        className="flex items-center gap-1.5 rounded-md border border-slate-700/40 bg-slate-900/90 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white shadow-sm whitespace-nowrap"
      >
        <span
          aria-hidden="true"
          className="inline-block h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: statusDef.color }}
        />
        <span>{displayName}</span>
        {activeBadge && (
          <span
            data-testid="player-nameplate-badge"
            className="rounded px-1 py-0.2 text-[9px] font-bold text-white"
            style={{ backgroundColor: activeBadge.badgeColor }}
          >
            {activeBadge.badgeLabelVi}
          </span>
        )}
      </div>
    </div>
  );
}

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
  const remotePlayers = useGameStore((s) => s.remotePlayers);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const audioEnabled = useGameStore((s) => s.audioEnabled);
  const heldItem = useGameStore((s) => s.heldItem);
  const activeInteraction = useGameStore((s) => s.activeInteraction);
  const sittingChairId = useGameStore((s) => s.sittingChairId);
  const nearbyChairId = useGameStore((s) => s.nearbyChairId);
  const chatOpen = useGameStore((s) => s.chatOpen);
  const activeChatChannel = useGameStore((s) => s.activeChatChannel);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const profilePopoverOpen = useGameStore((s) => s.profilePopoverOpen);

  const setChatOpen = useGameStore((s) => s.setChatOpen);
  const sendChat = useGameStore((s) => s.sendChat);
  const triggerEmote = useGameStore((s) => s.triggerEmote);
  const executeContextualInteraction = useGameStore((s) => s.executeContextualInteraction);
  const setLightingMode = useGameStore((s) => s.setLightingMode);
  const toggleAudio = useGameStore((s) => s.toggleAudio);
  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const setProfilePopoverOpen = useGameStore((s) => s.setProfilePopoverOpen);

  const [draft, setDraft] = useState('');
  const [guideCollapsed, setGuideCollapsed] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  // Auto-focus chat input when opened via Enter or click
  useEffect(() => {
    if (chatOpen) {
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
    }
  }, [chatOpen]);

  // Keep latest message scrolled into view
  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const sent = sendChat(draft);
    if (sent) {
      setDraft('');
      setChatOpen(false);
      inputRef.current?.blur();
    }
  };

  const statusDef = getWorkingStatusDefinition(workingStatus);
  const totalPresent = onlineCount + remotePlayers.length;

  const fallbackHint = sittingChairId
    ? 'Nhấn E để đứng dậy'
    : nearbyChairId
      ? 'Nhấn E để ngồi'
      : null;
  const interactionHintText = activeInteraction?.hintVi ?? fallbackHint;

  const isMeetingChannel = activeChatChannel === 'meeting:A03';

  return (
    <>
      <PlayerNameplateOverlay />
      <RemoteNameplatesOverlay />
      <CharacterProfileCard />
      <V2HudToolbar />
      <WorldModals />

      <div
        aria-label="Giao diện văn phòng ảo"
        className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4"
      >
        {/* TOP ROW: Left Brand + Zone Nav | Right Lighting + Audio + Camera + Profile */}
        <div className="flex items-start justify-between gap-2 sm:gap-3">
          {/* TOP LEFT: Game Logo + Online Presence + Quick Zone Navigation Dropdown */}
          <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 px-2.5 py-2 shadow-sm sm:gap-3 sm:px-3.5 sm:py-2">
              <svg
                width="28"
                height="28"
                viewBox="0 0 44 44"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="shrink-0 sm:h-[30px] sm:w-[30px]"
              >
                <rect width="44" height="44" rx="9" fill="#223042" />
                <polygon points="22,8 34,15 22,22 10,15" fill="#e5c79e" />
                <polygon points="10,15 22,22 22,36 10,29" fill="#5e8cb8" />
                <polygon points="34,15 22,22 22,36 34,29" fill="#3a648c" />
              </svg>
              <div className="min-w-0">
                <div className="text-xs font-bold tracking-tight text-slate-900 whitespace-nowrap sm:text-sm">
                  Virtual Office
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-600 whitespace-nowrap">
                  <span className="font-mono-num font-semibold text-slate-800">
                    {totalPresent} hiện diện
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Demo nội bộ</span>
                </div>
              </div>
            </div>

            <ZoneNavDropdown />
          </div>

          {/* TOP RIGHT: Lighting Selector + Audio Toggle + Camera Mode + Player Profile Popover */}
          <div className="pointer-events-auto relative flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-2">
            {/* 3-Mode Lighting Segmented Switch */}
            <div
              role="group"
              aria-label="Chế độ ánh sáng văn phòng"
              className="hidden items-center rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 p-1 shadow-sm lg:flex"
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
                    className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#223042] text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-950'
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
              className={`flex h-9 w-9 items-center justify-center rounded-xl border shadow-sm transition-colors ${
                audioEnabled
                  ? 'border-slate-300/85 bg-[#fbfaf7]/95 text-slate-800 hover:bg-white'
                  : 'border-slate-300/85 bg-slate-200/95 text-slate-500 hover:bg-slate-100'
              }`}
            >
              {audioEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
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
              className="flex items-center gap-1.5 rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 px-2.5 py-2 text-[11px] font-semibold text-slate-800 shadow-sm transition-colors hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap sm:px-3 sm:py-2 sm:text-xs"
            >
              <Camera className="h-3.5 w-3.5 shrink-0 text-slate-600" />
              <span>{CAMERA_MODE_LABELS_VI[cameraMode]}</span>
              <kbd className="font-mono-num hidden rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 sm:inline">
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
              className="flex min-w-0 shrink-0 items-center gap-2 rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 px-2.5 py-1.5 text-left shadow-sm transition-colors hover:bg-white sm:gap-2.5 sm:px-3 sm:py-1.5"
            >
              <AvatarPreviewSvg
                presetId={avatarPresetId}
                clothingColorId={clothingColorId}
                hasGlasses={hasGlasses}
                hasHeadphones={hasHeadphones}
                size={32}
                className="shrink-0 sm:h-9 sm:w-9"
              />
              <div className="min-w-0 pr-0.5">
                <div
                  data-testid="hud-player-nickname"
                  className="max-w-[92px] truncate text-xs font-bold text-slate-900 sm:max-w-[130px] sm:text-sm"
                >
                  {nickname}
                </div>
                <div className="flex items-center gap-1 text-[11px] text-slate-600 whitespace-nowrap sm:gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: statusDef.color }}
                  />
                  <span data-testid="hud-player-status">{statusDef.labelVi}</span>
                </div>
              </div>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${
                  profilePopoverOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <ProfilePopover />
          </div>
        </div>

        {/* CENTER-BOTTOM: Held Item Indicator & Centralized Contextual E-Key Hint (anchored cleanly at bottom-center) */}
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1.5">
          {heldItem && (
            <div
              data-testid="held-item-indicator"
              className="flex items-center gap-1.5 rounded-lg border border-slate-300/90 bg-[#fbfaf7]/95 px-3 py-1 text-xs font-semibold text-slate-800 shadow-sm whitespace-nowrap"
            >
              {heldItem === 'laptop' ? (
                <>
                  <Laptop className="h-3.5 w-3.5 text-sky-700" />
                  <span>Đang cầm: Laptop</span>
                </>
              ) : (
                <>
                  <Coffee className="h-3.5 w-3.5 text-amber-700" />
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
              className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-slate-800 whitespace-nowrap"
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
          {/* BOTTOM LEFT: Proximity & Meeting Room Chat Interface */}
          <section
            aria-label="Khung trò chuyện nội bộ"
            className="pointer-events-auto w-full max-w-[362px] rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 shadow-sm"
          >
            {/* Header: Title + Active Channel Indicator + Emotes Strip */}
            <div className="border-b border-slate-200/90 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <span>Trò chuyện</span>
                </div>
                <span
                  data-testid="chat-channel-label"
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                    isMeetingChannel
                      ? 'bg-sky-100 text-sky-900'
                      : 'bg-slate-200/80 text-slate-700'
                  }`}
                >
                  {getChannelLabelVi(activeChatChannel)}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1">
                {EMOTES.map((emote) => (
                  <button
                    key={emote.type}
                    type="button"
                    onClick={(e) => {
                      triggerEmote(emote.type);
                      e.currentTarget.blur();
                    }}
                    title={`${emote.labelVi} (Phím ${emote.key})`}
                    aria-label={`Biểu cảm ${emote.labelVi} (Phím ${emote.key})`}
                    className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-center text-[11px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 whitespace-nowrap"
                  >
                    <span className="font-mono-num mr-1 text-[10px] text-slate-400">
                      {emote.key}
                    </span>
                    {emote.shortVi}
                  </button>
                ))}
              </div>
            </div>

            {/* Message History */}
            <div
              data-testid="chat-message-list"
              className="chat-scroll max-h-28 space-y-1.5 overflow-y-auto px-3 py-2 text-xs leading-relaxed"
            >
              {chatMessages.map((msg) => (
                <div key={msg.id} className="break-words">
                  {msg.isSystem ? (
                    <span className="text-slate-500">{msg.text}</span>
                  ) : (
                    <>
                      {msg.channel === 'meeting:A03' && (
                        <span className="mr-1 rounded bg-sky-100 px-1 py-0.5 text-[10px] font-semibold text-sky-800">
                          A03
                        </span>
                      )}
                      <span className="font-semibold text-slate-900">
                        {msg.senderName}:{' '}
                      </span>
                      <span className="text-slate-700">{msg.text}</span>
                    </>
                  )}
                </div>
              ))}
              <div ref={listEndRef} />
            </div>

            {/* Chat Composer (Active or Prompt Button) */}
            <div className="border-t border-slate-200/90 p-2">
              {chatOpen ? (
                <form onSubmit={handleChatSubmit} className="flex items-center gap-1.5">
                  <input
                    ref={inputRef}
                    type="text"
                    maxLength={140}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setChatOpen(false);
                        inputRef.current?.blur();
                      }
                    }}
                    aria-label="Nhập tin nhắn trò chuyện"
                    placeholder={
                      isMeetingChannel
                        ? 'Nhắn riêng trong Phòng họp A03...'
                        : 'Nhắn với đồng nghiệp gần bạn (7m)...'
                    }
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                  />
                  <span className="font-mono-num text-[10px] text-slate-400">
                    {draft.length}/140
                  </span>
                  <button
                    type="submit"
                    aria-label="Gửi tin nhắn"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#223042] text-white transition-colors hover:bg-[#182331]"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setChatOpen(true)}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-700"
                >
                  <span>
                    {isMeetingChannel
                      ? 'Nhấn Enter nhắn phòng họp A03...'
                      : 'Nhấn Enter để nhắn tin...'}
                  </span>
                  <kbd className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    Enter
                  </kbd>
                </button>
              )}
            </div>
          </section>

          {/* BOTTOM RIGHT: Compact Vietnamese Keyboard Controls Guide */}
          <aside
            aria-label="Hướng dẫn phím điều khiển"
            className="pointer-events-auto hidden rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 shadow-sm sm:block"
          >
            <button
              type="button"
              onClick={(e) => {
                setGuideCollapsed((c) => !c);
                e.currentTarget.blur();
              }}
              aria-expanded={!guideCollapsed}
              className="flex w-full items-center justify-between gap-4 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:text-slate-950"
            >
              <span>Điều khiển</span>
              {guideCollapsed ? (
                <ChevronUp className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              )}
            </button>

            {!guideCollapsed && (
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 border-t border-slate-200/90 px-3.5 py-2.5 text-xs">
                <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                  W A S D
                </dt>
                <dd className="text-slate-600 whitespace-nowrap">
                  Di chuyển theo hướng camera
                </dd>

                <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                  E
                </dt>
                <dd className="text-slate-600 whitespace-nowrap">
                  Tương tác / Ngồi / Vật phẩm
                </dd>

                <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                  V
                </dt>
                <dd className="text-slate-600 whitespace-nowrap">Đổi góc nhìn</dd>

                <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                  Q / R · Chuột phải
                </dt>
                <dd className="text-slate-600 whitespace-nowrap">Xoay camera</dd>

                <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                  Nhấn vào đồng nghiệp
                </dt>
                <dd className="text-slate-600 whitespace-nowrap">Vẫy tay / Đi tới gần</dd>

                <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                  Enter / Esc
                </dt>
                <dd className="text-slate-600 whitespace-nowrap">Mở / Đóng chat & hộp thoại</dd>
              </dl>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
