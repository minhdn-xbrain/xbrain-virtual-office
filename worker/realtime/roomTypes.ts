import type { SessionUser } from '../../src/kernel/types/identity';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import type { SfuSession } from './sfu/SfuSessionAdapter';

type AvatarAppearance = Pick<NetworkPlayerSnapshot, 'clothingColorId' | 'hasGlasses' | 'hasHeadphones'>;

export interface RoomIdentity {
  user: SessionUser;
  tokenHash: string;
  expiresAt: number;
}

export interface RoomConnection {
  identity: RoomIdentity;
  protocolVersion: number;
  profileRevision?: number;
  player: NetworkPlayerSnapshot | null;
  freeAppearance?: AvatarAppearance;
  equippedAppearance?: Partial<AvatarAppearance>;
  epoch: string;
  sequence: number;
  openedAt: number;
  joinedAt?: number;
  lastOvertimeMinute?: number;
  lastSeenAt: number;
  lastMoveAt: number;
  lastDisplacementAt?: number;
  lastChatAt: number;
  lastTravelAt: number;
  lastSfuAt: number;
  sfuWindow?: { startedAt: number; requests: number };
  lastWorldActionAt: number;
  lastPetAt: number;
  heldSlotOrigin?: string;
  lastPropAction?: { key: string; ok: boolean; error?: string };
  messagesInWindow: number;
  movementMessagesInWindow?: number;
  windowStartedAt: number;
  sfu?: SfuSession;
  sfuAdvertised?: boolean;
  sfuOrigin?: string;
}
