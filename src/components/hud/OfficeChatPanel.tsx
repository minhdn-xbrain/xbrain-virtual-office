import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { EMOTES } from '../../config/avatars';
import { getChannelLabelVi } from '../../engine/chatFilter';
import { useGameStore } from '../../store/useGameStore';
import { FOCUS_RING, getHudTheme } from './hudTheme';

/**
 * Bottom-left Proximity & Meeting Room Chat panel with quick Emotes strip.
 * WCAG 2.2 AA contrast in both Ban ngày and Tăng ca tối, compact footprint for 1280×720.
 */
export function OfficeChatPanel() {
  const lightingMode = useGameStore((s) => s.lightingMode);
  const chatOpen = useGameStore((s) => s.chatOpen);
  const activeChatChannel = useGameStore((s) => s.activeChatChannel);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const setChatOpen = useGameStore((s) => s.setChatOpen);
  const sendChat = useGameStore((s) => s.sendChat);
  const triggerEmote = useGameStore((s) => s.triggerEmote);

  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);
  const theme = getHudTheme(lightingMode);

  useEffect(() => {
    if (!chatOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [chatOpen]);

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

  const isMeetingChannel = activeChatChannel === 'meeting:A03';

  return (
    <section
      aria-label="Khung trò chuyện nội bộ"
      className={`pointer-events-auto w-full max-w-[324px] rounded-xl border xl:max-w-[356px] ${theme.panel}`}
    >
      {/* Header: Title + Active Channel Indicator + Emotes Strip */}
      <div className={`border-b px-3 py-2 ${theme.borderDivider}`}>
        <div className="flex items-center justify-between gap-2">
          <div className={`flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${theme.textPrimary}`}>
            <MessageSquare className={`h-3.5 w-3.5 shrink-0 ${theme.iconMuted}`} />
            <span>Trò chuyện</span>
          </div>
          <span
            data-testid="chat-channel-label"
            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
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
              className={`rounded-md border px-1.5 py-1 text-center text-[11px] font-medium transition-colors whitespace-nowrap ${FOCUS_RING} ${
                theme.isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-100 hover:border-slate-500 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-100'
              }`}
            >
              <span
                className={`font-mono-num mr-1 text-[10px] font-semibold ${
                  theme.isDark ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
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
        className="chat-scroll max-h-24 space-y-1.5 overflow-y-auto px-3 py-2 text-xs leading-relaxed xl:max-h-28"
      >
        {chatMessages.map((msg) => (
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
                <span className={theme.textSecondary}>{msg.text}</span>
              </>
            )}
          </div>
        ))}
        <div ref={listEndRef} />
      </div>

      {/* Chat Composer */}
      <div className={`border-t p-2 ${theme.borderDivider}`}>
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
              className={`min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${theme.input}`}
            />
            <span
              className={`font-mono-num text-[10px] font-medium ${
                theme.isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {draft.length}/140
            </span>
            <button
              type="submit"
              aria-label="Gửi tin nhắn"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${FOCUS_RING} ${
                theme.isDark
                  ? 'bg-sky-600 text-white hover:bg-sky-500'
                  : 'bg-[#223042] text-white hover:bg-[#182331]'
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
            <span>
              {isMeetingChannel
                ? 'Nhấn Enter nhắn phòng họp A03...'
                : 'Nhấn Enter để nhắn tin...'}
            </span>
            <kbd className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-semibold ${theme.kbd}`}>
              Enter
            </kbd>
          </button>
        )}
      </div>
    </section>
  );
}
