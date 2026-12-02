import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Send,
  UserRoundCog,
} from 'lucide-react';
import { EMOTES } from '../config/avatars';
import { CAMERA_MODE_LABELS_VI } from '../engine/cameraMath';
import { playerRuntime } from '../engine/playerRuntime';
import { useGameStore } from '../store/useGameStore';
import { AvatarPreviewSvg } from './AvatarPreviewSvg';

/**
 * Floating 3D-tracked nickname, emote badge, and 6-second speech bubble
 * rendered directly in the standard React DOM tree (no nested React root)
 * and hidden for the local player in First-Person mode.
 */
function PlayerNameplateOverlay() {
  const nickname = useGameStore((s) => s.nickname);
  const speechBubble = useGameStore((s) => s.speechBubble);
  const activeEmote = useGameStore((s) => s.activeEmote);
  const cameraMode = useGameStore((s) => s.cameraMode);

  const anchorRef = useRef<HTMLDivElement>(null);

  const activeEmoteDef = useMemo(
    () => (activeEmote ? EMOTES.find((e) => e.type === activeEmote.type) ?? null : null),
    [activeEmote],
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
        className="rounded-md border border-slate-700/40 bg-slate-900/90 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white shadow-sm whitespace-nowrap"
      >
        {displayName}
      </div>
    </div>
  );
}

export function GameHud() {
  const nickname = useGameStore((s) => s.nickname);
  const avatarPresetId = useGameStore((s) => s.avatarPresetId);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const onlineCount = useGameStore((s) => s.onlineCount);
  const activityStatus = useGameStore((s) => s.activityStatus);
  const currentZone = useGameStore((s) => s.currentZone);
  const nearbyChairId = useGameStore((s) => s.nearbyChairId);
  const sittingChairId = useGameStore((s) => s.sittingChairId);
  const chatOpen = useGameStore((s) => s.chatOpen);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const cameraMode = useGameStore((s) => s.cameraMode);

  const setChatOpen = useGameStore((s) => s.setChatOpen);
  const sendChat = useGameStore((s) => s.sendChat);
  const triggerEmote = useGameStore((s) => s.triggerEmote);
  const toggleSitChair = useGameStore((s) => s.toggleSitChair);
  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const returnToWelcome = useGameStore((s) => s.returnToWelcome);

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

  const statusText =
    activityStatus === 'sitting'
      ? 'Đang ngồi'
      : activityStatus === 'walking'
        ? 'Đang di chuyển'
        : 'Đang hoạt động';

  const showChairPrompt = Boolean(sittingChairId || nearbyChairId);

  return (
    <>
      <PlayerNameplateOverlay />
      <div
        aria-label="Giao diện văn phòng ảo"
        className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4"
      >
      {/* TOP ROW: Top-Left Logo & Online Counter | Top-Right Player Card */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* TOP LEFT: Game Logo + Online Counter Placeholder + Current Zone */}
        <div className="pointer-events-auto flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 px-2.5 py-2 shadow-sm sm:gap-3 sm:px-3.5 sm:py-2.5">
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
            <div className="flex items-center gap-1.5 text-[11px] text-slate-600 whitespace-nowrap sm:text-xs">
              <span className="font-mono-num font-semibold text-slate-800">
                {onlineCount} trực tuyến
              </span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span className="hidden sm:inline">Demo nội bộ</span>
              {currentZone && (
                <>
                  <span aria-hidden="true" className="hidden md:inline">
                    ·
                  </span>
                  <span
                    data-testid="current-zone-label"
                    className="hidden font-medium text-slate-700 md:inline"
                  >
                    {currentZone.code} {currentZone.nameVi}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* TOP RIGHT: Camera Mode Selector + Player Profile */}
        <div className="pointer-events-auto flex min-w-0 shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            data-testid="camera-mode-button"
            onClick={(e) => {
              cycleCameraMode();
              e.currentTarget.blur();
            }}
            aria-label={`${CAMERA_MODE_LABELS_VI[cameraMode]} — Nhấn để đổi góc nhìn (Phím V)`}
            title="Đổi góc nhìn (Phím V)"
            className="flex items-center gap-1.5 rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 px-2.5 py-2 text-[11px] font-semibold text-slate-800 shadow-sm transition-colors hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap sm:px-3 sm:py-2.5 sm:text-xs"
          >
            <Camera className="h-3.5 w-3.5 shrink-0 text-slate-600" />
            <span>{CAMERA_MODE_LABELS_VI[cameraMode]}</span>
            <kbd className="font-mono-num hidden rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 sm:inline">
              V
            </kbd>
          </button>

          <div className="flex min-w-0 shrink-0 items-center gap-2 rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 px-2.5 py-1.5 shadow-sm sm:gap-2.5 sm:px-3 sm:py-2">
            <AvatarPreviewSvg
              presetId={avatarPresetId}
              clothingColorId={clothingColorId}
              size={32}
              className="shrink-0 sm:h-9 sm:w-9"
            />
            <div className="min-w-0 pr-0.5 sm:pr-1">
              <div
                data-testid="hud-player-nickname"
                className="max-w-[92px] truncate text-xs font-bold text-slate-900 sm:max-w-[140px] sm:text-sm"
              >
                {nickname}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-slate-600 whitespace-nowrap sm:gap-1.5 sm:text-xs">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      activityStatus === 'sitting' ? '#2563eb' : '#16a34a',
                  }}
                />
                <span data-testid="hud-player-status">{statusText}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={returnToWelcome}
              aria-label="Đổi nhân vật và tên hiển thị"
              title="Đổi nhân vật"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:h-8 sm:w-8"
            >
              <UserRoundCog className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* CENTER-BOTTOM CONTEXTUAL INTERACTION HINT */}
      {showChairPrompt && (
        <div className="pointer-events-none flex justify-center pb-2">
          <button
            type="button"
            data-testid="chair-interact-hint"
            onClick={toggleSitChair}
            className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-4 py-2 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-slate-800"
          >
            <kbd className="font-mono-num rounded bg-white/15 px-1.5 py-0.5 text-xs font-semibold text-amber-200">
              E
            </kbd>
            <span>{sittingChairId ? 'Nhấn E để đứng dậy' : 'Nhấn E để ngồi'}</span>
          </button>
        </div>
      )}

      {/* BOTTOM ROW: Bottom-Left Chat Interface | Bottom-Right Controls Guide */}
      <div className="flex items-end justify-between gap-3">
        {/* BOTTOM LEFT: Local Demo Chat Interface */}
        <section
          aria-label="Khung trò chuyện nội bộ"
          className="pointer-events-auto w-full max-w-[356px] rounded-xl border border-slate-300/85 bg-[#fbfaf7]/95 shadow-sm"
        >
          {/* Clean Two-Row Header: Title + Emotes Strip */}
          <div className="border-b border-slate-200/90 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap">
                <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span>Trò chuyện</span>
              </div>
              <span className="text-[11px] text-slate-500 whitespace-nowrap">
                Demo nội bộ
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
                  placeholder="Nhập tin nhắn (tối đa 140 ký tự)..."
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
                <span>Nhấn Enter để nhắn tin...</span>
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
                V
              </dt>
              <dd className="text-slate-600 whitespace-nowrap">Đổi góc nhìn</dd>

              <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                Chuột phải + kéo
              </dt>
              <dd className="text-slate-600 whitespace-nowrap">Xoay camera</dd>

              <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                Q / R
              </dt>
              <dd className="text-slate-600 whitespace-nowrap">
                Xoay camera trái / phải
              </dd>

              <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                E
              </dt>
              <dd className="text-slate-600 whitespace-nowrap">
                Ngồi xuống / Đứng dậy
              </dd>

              <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                Enter / Esc
              </dt>
              <dd className="text-slate-600 whitespace-nowrap">Mở / Đóng chat</dd>

              <dt className="font-mono-num rounded bg-slate-200/80 px-1.5 py-0.5 text-center text-[11px] font-semibold text-slate-800">
                Cuộn chuột
              </dt>
              <dd className="text-slate-600 whitespace-nowrap">
                Phóng to / Thu nhỏ
              </dd>
            </dl>
          )}
        </aside>
      </div>
    </div>
    </>
  );
}
