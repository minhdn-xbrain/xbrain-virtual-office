import type { SessionUser } from '../../src/kernel/types/identity';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';

export interface RoomIdentity {
  user: SessionUser;
  tokenHash: string;
  expiresAt: number;
}

export interface RoomConnection {
  identity: RoomIdentity;
  player: NetworkPlayerSnapshot | null;
  openedAt: number;
  lastSeenAt: number;
  lastMoveAt: number;
  lastChatAt: number;
  messagesInWindow: number;
  windowStartedAt: number;
}
