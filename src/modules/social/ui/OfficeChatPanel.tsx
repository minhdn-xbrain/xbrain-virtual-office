import { INVITABLE_GAMES, readGameInvitation } from '../domain/gameInvitation';
import type { MiniGameId } from '../../../kernel/types/activity';
import { CHAT_TEXT_MAX_LENGTH } from '../../../kernel/types/social';
import { useSocialStore } from '../store/useSocialStore';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { getChannelLabelVi } from '../domain/chatFilter';
import { useWorldStore } from '../../../world/store/useWorldStore';
import { EmotePicker } from '../../../ui/hud/EmotePicker';
import { FOCUS_RING, getHudTheme } from '../../../ui/hud/hudTheme';

/**
 * Bottom-left Proximity & Meeting Room Chat panel with compact EmotePicker.
 * WCAG 2.2 AA contrast in both Ban ngày and Tăng ca tối, compact footprint for 1280×720.
 */
export function OfficeChatPanel({
  canJoinMeeting,
  openGame,
}: {
  canJoinMeeting: boolean;
  openGame: (game: MiniGameId) => void;
}) {
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const chatOpen = useSocialStore((s) => s.chatOpen);
  const activeChatChannel = useSocialStore((s) => s.activeChatChannel);
  const chatMessages = useSocialStore((s) => s.chatMessages);
  const setChatOpen = useSocialStore((s) => s.setChatOpen);
  const triggerEmote = useSocialStore((s) => s.triggerEmote);
  const sendChat = useSocialStore((s) => s.sendChat);

  const [draft, setDraft] = useState('');
  const draftRevision = useRef(0);
  const pendingSend = useRef(false);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const followsLatest = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
  const theme = getHudTheme(lightingMode);

  useEffect(() => {
    if (!chatOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [chatOpen]);

  useEffect(() => {
    const history = historyRef.current;
    if (history && followsLatest.current) history.scrollTop = history.scrollHeight;
  }, [chatMessages]);

  function jumpToLatest() {
    const history = historyRef.current;
    if (!history) return;
    followsLatest.current = true;
    history.scrollTop = history.scrollHeight;
    setShowLatest(false);
    history.focus({ preventScroll: true });
  }

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (pendingSend.current) return;
    const revision = draftRevision.current;
    const form = e.currentTarget;
    const finishSend = (sent: boolean) => {
      if (!sent || draftRevision.current !== revision) return;
      setDraft('');
      if (document.activeElement === document.body || form.contains(document.activeElement)) {
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    const sent = sendChat(draft);
    if (typeof sent === 'boolean') return finishSend(sent);
    pendingSend.current = true;
    setSending(true);
    void sent.then(finishSend).finally(() => {
      pendingSend.current = false;
      setSending(false);
    });
  };

  const isMeetingChannel = activeChatChannel === 'meeting:A03';

  return (
    <section
      aria-label="Khung trò chuyện nội bộ"
      data-overlay-id="chat"
      data-testid="office-chat-panel"
      className={`pointer-events-auto w-full max-w-[262px] rounded-xl border md:max-w-[220px] lg:max-w-[288px] xl:max-w-[332px] ${theme.panel}`}
    >
      {!canJoinMeeting && (
        <p className={`px-2.5 pt-2 text-[10px] leading-relaxed ${theme.textMuted}`}>
          Kênh họp A03 dành cho Nhân viên; Khách vẫn có thể trò chuyện khu vực trong phạm vi gần.
        </p>
      )}
      {/* Header: Title + Active Channel Indicator + Compact EmotePicker */}
      <div className={`flex items-center justify-between gap-2 border-b px-2.5 py-2 ${theme.borderDivider}`}>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1">
          <span className={`flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${theme.textPrimary}`}>
            <MessageSquare className={`h-3.5 w-3.5 shrink-0 ${theme.iconMuted}`} />
            Trò chuyện
          </span>
          <span
            data-testid="chat-channel-label"
            className={`max-w-full rounded-md px-1.5 py-0.5 text-[10px] font-semibold wrap-anywhere ${
              isMeetingChannel
                ? theme.isDark
                  ? 'bg-sky-900/90 text-sky-100'
                  : 'bg-sky-100 text-sky-900'
                : theme.isDark
                  ? 'bg-slate-800 text-slate-200'
                  : 'bg-slate-200/85 text-slate-800'
            }`}
          >
            {getChannelLabelVi(activeChatChannel)}
          </span>
        </div>

        <EmotePicker triggerEmote={triggerEmote} />
      </div>

      {/* Message History */}
      <div
        ref={historyRef}
        role="log"
        aria-label="Tin nhắn văn phòng"
        aria-relevant="additions"
        tabIndex={0}
        onScroll={(event) => {
          const history = event.currentTarget;
          followsLatest.current = history.scrollHeight - history.clientHeight - history.scrollTop < 12;
          setShowLatest(!followsLatest.current);
        }}
        data-testid="chat-message-list"
        className={`chat-scroll max-h-24 space-y-1 overflow-y-auto overscroll-contain px-2.5 py-2 text-xs leading-relaxed xl:max-h-28 ${FOCUS_RING}`}
      >
        {chatMessages.map((msg) => {
          const invitation = readGameInvitation(msg.text);
          return (
            <div key={msg.id} className="break-words">
              {msg.isSystem ? (
                <span className={theme.textMuted}>{msg.text}</span>
              ) : (
                <>
                  {msg.channel === 'meeting:A03' && (
                    <span
                      className={`mr-1 rounded px-1 py-0.5 text-[10px] font-semibold ${
                        theme.isDark ? 'bg-sky-900 text-sky-100' : 'bg-sky-100 text-sky-900'
                      }`}
                    >
                      A03
                    </span>
                  )}
                  <span className={`font-semibold ${theme.textPrimary}`}>{msg.senderName}: </span>
                  <span className={theme.textSecondary}>{invitation?.message ?? msg.text}</span>
                  {invitation && (
                    <button
                      type="button"
                      className={`ml-1 rounded px-1.5 py-0.5 font-semibold underline ${theme.subSurface}`}
                      onClick={() => openGame(invitation.game)}
                    >
                      Mở {INVITABLE_GAMES[invitation.game]}
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      {showLatest && (
        <button
          type="button"
          onClick={jumpToLatest}
          className={`mx-2 mb-1 min-h-8 rounded-md px-2 text-xs font-semibold ${theme.buttonIdle} ${FOCUS_RING}`}
        >
          Đến tin mới nhất
        </button>
      )}

      {/* Chat Composer */}
      <div className={`border-t p-2 ${theme.borderDivider}`}>
        {chatOpen ? (
          <form onSubmit={handleChatSubmit} aria-busy={sending} className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              maxLength={CHAT_TEXT_MAX_LENGTH}
              value={draft}
              onChange={(e) => {
                draftRevision.current++;
                setDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing && e.key === 'Enter') {
                  e.preventDefault();
                }
              }}
              aria-label="Nhập tin nhắn trò chuyện"
              placeholder={
                isMeetingChannel ? 'Nhắn riêng trong Phòng họp A03...' : 'Nhắn với đồng nghiệp gần bạn (7m)...'
              }
              className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${theme.input}`}
            />
            <span
              className={`font-mono-num text-[10px] font-medium ${theme.isDark ? 'text-slate-300' : 'text-slate-600'}`}
            >
              {draft.length}/{CHAT_TEXT_MAX_LENGTH}
            </span>
            <button
              type="submit"
              aria-label="Gửi tin nhắn"
              disabled={sending}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors disabled:opacity-50 ${FOCUS_RING} ${
                theme.isDark ? 'bg-sky-600 text-white hover:bg-sky-500' : 'bg-[#223042] text-white hover:bg-[#182331]'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className={`flex min-h-[34px] w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${FOCUS_RING} ${
              theme.isDark
                ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:border-slate-500 hover:text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <span>{isMeetingChannel ? 'Nhấn Enter nhắn phòng họp A03...' : 'Nhấn Enter để nhắn tin...'}</span>
            <kbd className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-semibold ${theme.kbd}`}>Enter</kbd>
          </button>
        )}
      </div>
    </section>
  );
}
