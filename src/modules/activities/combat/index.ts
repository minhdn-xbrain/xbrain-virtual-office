import type { EmployeeId } from '../../../kernel/types/actor';

// TODO(future) Wire these contracts when the feature is implemented.
export interface CombatStats {
  health: number;
  attack: number;
  defense: number;
  skillIds: readonly string[];
}

export interface CombatMatch {
  id: string;
  mode: 'pve' | 'pvp';
  participants: readonly EmployeeId[];
  state: 'pending' | 'active' | 'completed';
}

export interface CombatMatchCompleted {
  type: 'combat.matchCompleted';
  matchId: string;
  winnerIds: readonly EmployeeId[];
  occurredAt: number;
}
