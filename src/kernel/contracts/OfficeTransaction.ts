import type { DomainEventMap } from '../events/DomainEventMap';
import type {
  EconomyCommandEnvelope,
  EconomyCommandResult,
  EconomyCommandType,
  OfficeAuditLogEntry,
  OfficeWorldState,
  PlayerProfileState,
} from '../ports/officeSave';
import type { EmployeeId } from '../types/actor';
import type { GameResultProof } from '../types/activity';
import type { DailyCapsState } from '../types/economy';
import type { ZoneId } from '../types/zone';
import type { EconomyPort } from './EconomyPort';
import type { InventoryPort } from './InventoryPort';
import type { RewardPort } from './RewardPort';

export interface DeskCandidate {
  id: string;
  zoneId: ZoneId;
  isExecutive?: boolean;
  isReception?: boolean;
}

export interface GameRewardEvaluation {
  rawRewardOc: number;
  grantedOc: number;
  cappedByDailyLimit: boolean;
  blockedByCooldown: boolean;
  cooldownRemainingMs: number;
  dailyRemainingAfter: number;
  reasonVi: string;
}

export interface OfficeTransaction {
  timeZone?: string;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  economy: EconomyPort;
  inventory: InventoryPort;
  itemBehaviors: import('./ItemBehaviorPort').ItemBehaviorPort;
  rewards: RewardPort;
  desks: readonly DeskCandidate[];
  deskOwners(layouts: OfficeWorldState['deskLayouts']): OfficeWorldState['deskOwners'];
  gameRewards: {
    normalizeCaps(caps: DailyCapsState, now: number): DailyCapsState;
    evaluate(caps: DailyCapsState, proof: GameResultProof, now: number, cooldown?: number): GameRewardEvaluation;
  };
  createAuditEntry(actorId: EmployeeId, action: string, detail: string, now: number): OfficeAuditLogEntry;
  publish<K extends keyof DomainEventMap>(event: K, data: DomainEventMap[K]): void;
  recordCommand(actorId: EmployeeId, key: string): string[];
}

export type OfficeCommandHandlers<K extends EconomyCommandType> = {
  [T in K]: (tx: OfficeTransaction, command: EconomyCommandEnvelope<T>, now: number) => EconomyCommandResult;
};

export interface ProfileDraft {
  read(actorId: EmployeeId): PlayerProfileState;
  write(actorId: EmployeeId, profile: PlayerProfileState): void;
}
