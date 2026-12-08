import type { ZoneId } from './zone';

export type MiniGameId = 'gomoku' | 'snake' | 'tetris' | 'memory';

export interface GameResultProof {
  gameId: MiniGameId;
  score: number;
  durationMs: number;
  movesCount: number;
  outcome: 'win' | 'draw' | 'complete' | 'loss';
  clientTimestamp: number;
}

export interface LeaderboardEntry {
  playerId: string;
  playerName: string;
  score: number;
  isNpc?: boolean;
  updatedAt: number;
}

export const LEADERBOARD_LIMIT = 10;
export type GameLeaderboards = Record<MiniGameId, LeaderboardEntry[]>;
export type LeaderboardPeriod = 'lifetime' | 'today' | 'week';
export interface LeaderboardPeriodBucket {
  key: string;
  boards: GameLeaderboards;
}

export interface LeaderboardPeriods {
  /** Format and rollover are based on the office time zone, not the user's browser. */
  timeZone: string;
  /** Timestamp of the first prospectively tracked accepted score in this time zone. */
  trackedFrom: number;
  today: LeaderboardPeriodBucket;
  week: LeaderboardPeriodBucket;
}

export type DailyQuestId =
  | 'quest_morning_start'
  | 'quest_arcade_play'
  | 'quest_desk_decor'
  | 'quest_friendly_colleague'
  | 'quest_office_detective';

export interface DailyQuestProgress {
  questId: DailyQuestId;
  progress: number;
  claimed: boolean;
}

export interface HiddenObjectSpawn {
  id: string;
  nameVi: string;
  zoneId: ZoneId;
  x: number;
  z: number;
  color: string;
  accentColor: string;
  rewardOc: number;
}

export type AchievementId =
  | 'ach_newcomer'
  | 'ach_shopper'
  | 'ach_desk_master'
  | 'ach_pet_friend'
  | 'ach_arcade_pro'
  | 'ach_detective'
  | 'ach_generous'
  | 'ach_overtime_hero';

export type SeasonalEventId = 'normal' | 'tet' | 'christmas' | 'birthday';

export interface CommunityGoalState {
  weekKey: string;
  titleVi: string;
  currentCount: number;
  targetCount: number;
  bonusOc: number;
  claimedByPlayer: boolean;
}

export interface PlayerStatsCounters {
  gamesPlayed: number;
  gamesWon: number;
  itemsPurchased: number;
  decorPlacedCount: number;
  hiddenObjectsFound: number;
  giftsSent: number;
  wavesSent: number;
  overtimeMinutes: number;
}

export type ActivityKind = 'morning_start' | 'friendly' | 'overtime';
