import { BRAND } from '../../../kernel/config/brand';
import { create } from 'zustand';
import {
  CHAT_TEXT_MAX_LENGTH,
  EMOTE_COOLDOWN_MS,
  EMOTE_DURATIONS,
  SPEECH_BUBBLE_DURATION_MS,
} from '../../../kernel/types/social';
import type { RoomSessionPort, RoomSocialPort } from '../../../kernel/ports/NetworkPort';
import type {
  ActiveEmote,
  ActiveSpeechBubble,
  ChatChannel,
  ChatMessage,
  EmoteType,
} from '../../../kernel/types/social';
import type { NetworkPlayerSnapshot } from '../../../kernel/types/world';
import type { ZoneId } from '../../../kernel/types/zone';
import { appendUniqueChatMessage, getChannelForZone, sanitizeChatMessage } from '../domain/chatFilter';

interface SocialBindings {
  network: RoomSocialPort & Pick<RoomSessionPort, 'localPlayerId' | 'mode'>;
  canChat(channel: ChatChannel): boolean;
  canEmote(): boolean;
  denyChat(permission: 'chat.meeting' | 'chat.public'): void;
  onChatOpen(): void;
  faceCharacter(x: number, z: number): void;
  isPlaying(): boolean;
  unlockAudio(): void;
  playWave(): void;
  playChatSent(id: string): void;
  playChatReceived(id: string): void;
  recordFriendlyActivity(eventId: string): void;
}

let bindings: SocialBindings;
let bubbleTimeoutId: number | null = null;
let emoteTimeoutId: number | null = null;

export function configureSocialStore(dependencies: SocialBindings): void {
  bindings = dependencies;
}

interface SocialState {
  onlineCount: number;
  remotePlayers: NetworkPlayerSnapshot[];
  chatOpen: boolean;
  activeChatChannel: ChatChannel;
  chatMessages: ChatMessage[];
  speechBubble: ActiveSpeechBubble | null;
  activeEmote: ActiveEmote | null;
  waveAtCharacter: (id: string) => void;
  setChatOpen: (open: boolean) => void;
  setActiveChatChannel: (channel: ChatChannel) => void;
  sendChat: (rawText: string, channel?: ChatChannel) => boolean | Promise<boolean>;
  triggerEmote: (emote: EmoteType) => void;
}

export const useSocialStore = create<SocialState>((set, get) => ({
  onlineCount: 0,

  remotePlayers: [],

  chatOpen: false,

  activeChatChannel: 'proximity',

  chatMessages: [
    {
      id: 'welcome-sys-1',
      senderId: 'system',
      senderName: 'Hệ thống',
      text: `Chào mừng đến ${BRAND.name}! (Chế độ Demo nội bộ — chat khu mở trong phạm vi ~7m)`,
      timestamp: Date.now(),
      isSystem: true,
      channel: 'proximity',
    },
  ],

  speechBubble: null,

  activeEmote: null,

  waveAtCharacter: (id) => {
    const target = (bindings.network.getRemotePlayers?.() ?? get().remotePlayers).find((player) => player.id === id);
    if (!target) return;
    bindings.unlockAudio();
    bindings.faceCharacter(target.x, target.z);
    bindings.playWave();
    get().triggerEmote('wave');
  },

  setChatOpen: (open) => {
    if (open) {
      bindings.onChatOpen();
    }
    set({ chatOpen: open });
  },

  setActiveChatChannel: (channel) => {
    if (!bindings.canChat(channel)) {
      const permission = channel === 'meeting:A03' ? 'chat.meeting' : 'chat.public';
      bindings.denyChat(permission);
      return;
    }
    if (get().activeChatChannel === channel) return;
    bindings.network.setChatChannel?.(channel);
    set({ activeChatChannel: channel });
  },

  sendChat: (rawText, channel = get().activeChatChannel) => {
    const clean = sanitizeChatMessage(rawText, CHAT_TEXT_MAX_LENGTH);
    if (!clean) return false;

    bindings.unlockAudio();
    if (!bindings.canChat(channel)) {
      const permission = channel === 'meeting:A03' ? 'chat.meeting' : 'chat.public';
      bindings.denyChat(permission);
      return false;
    }
    const finishSend = (msg: ChatMessage | null) => {
      if (!msg) return false;
      bindings.playChatSent(msg.id);

      const bubble: ActiveSpeechBubble = {
        id: msg.id,
        text: msg.text,
        expiresAt: Date.now() + SPEECH_BUBBLE_DURATION_MS,
      };

      if (bubbleTimeoutId !== null) {
        window.clearTimeout(bubbleTimeoutId);
      }
      bubbleTimeoutId = window.setTimeout(() => {
        set((prev) => (prev.speechBubble?.id === bubble.id ? { speechBubble: null } : prev));
        bubbleTimeoutId = null;
      }, SPEECH_BUBBLE_DURATION_MS);

      set({ speechBubble: bubble });
      bindings.recordFriendlyActivity(`chat:${msg.id}`);
      return true;
    };
    const network = bindings.network;
    return network.mode === 'multiplayer' && network.sendChatMessageConfirmed
      ? network.sendChatMessageConfirmed(clean, channel).then(finishSend)
      : finishSend(network.sendChatMessage(clean, channel));
  },

  triggerEmote: (emote) => {
    if (!bindings.isPlaying() || !bindings.canEmote()) return;
    const now = Date.now();
    const prior = get().activeEmote;
    if (prior && now < prior.startedAt + EMOTE_COOLDOWN_MS) return;
    bindings.unlockAudio();
    bindings.network.triggerEmote(emote);
    const nextEmote: ActiveEmote = {
      type: emote,
      startedAt: now,
      expiresAt: now + EMOTE_DURATIONS[emote],
    };

    if (emoteTimeoutId !== null) {
      window.clearTimeout(emoteTimeoutId);
    }
    emoteTimeoutId = window.setTimeout(() => {
      set((prev) => (prev.activeEmote?.startedAt === nextEmote.startedAt ? { activeEmote: null } : prev));
      emoteTimeoutId = null;
    }, EMOTE_DURATIONS[emote]);

    set({ activeEmote: nextEmote });
    if (emote === 'wave') {
      bindings.recordFriendlyActivity(`wave:${crypto.randomUUID()}`);
    }
  },
}));

export function syncChatChannel(zoneId: ZoneId | null, force = false): void {
  const channel = getChannelForZone(zoneId);
  const next = bindings.canChat(channel) ? channel : 'proximity';
  if (force || useSocialStore.getState().activeChatChannel !== next) {
    bindings.network.setChatChannel?.(next);
    useSocialStore.setState({ activeChatChannel: next });
  }
}

export function receiveChatMessage(message: ChatMessage): void {
  if (message.senderId !== bindings.network.localPlayerId && !message.isSystem) bindings.playChatReceived(message.id);
  useSocialStore.setState((state) => ({ chatMessages: appendUniqueChatMessage(state.chatMessages, message, 45) }));
}

export function resetSocialSession(): void {
  useSocialStore.setState({
    remotePlayers: [],
    chatOpen: false,
    chatMessages: [
      {
        id: `welcome-sys-${Date.now()}`,
        senderId: 'system',
        senderName: 'Hệ thống',
        text: 'Đã đăng xuất. Chọn tài khoản để tiếp tục.',
        timestamp: Date.now(),
        isSystem: true,
        channel: 'proximity',
      },
    ],
    speechBubble: null,
    activeEmote: null,
    activeChatChannel: 'proximity',
    onlineCount: 0,
  });
}
