import {
  LEADERBOARD_LIMIT,
  type GameLeaderboards,
  type LeaderboardEntry,
  type LeaderboardPeriod,
  type LeaderboardPeriodBucket,
  type LeaderboardPeriods,
  type MiniGameId,
} from '../../../../kernel/types/activity';
import { DEFAULT_OFFICE_TIME_ZONE, getIsoWeekKey, getLocalDateKey } from '../../../../kernel/types/dateKeys';

export function mergeLeaderboardScore(
  entries: LeaderboardEntry[],
  playerId: string,
  playerName: string,
  score: number,
  nowMs = Date.now(),
  maxEntries = LEADERBOARD_LIMIT,
): LeaderboardEntry[] {
  const safeScore = Math.max(0, Math.floor(score));
  const existing = entries.find((e) => e.playerId === playerId);
  let next: LeaderboardEntry[];

  if (existing) {
    const bestScore = Math.max(existing.score, safeScore);
    next = entries.map((e) =>
      e.playerId === playerId
        ? { ...e, playerName, score: bestScore, updatedAt: bestScore > existing.score ? nowMs : e.updatedAt }
        : e,
    );
  } else {
    next = [
      ...entries,
      {
        playerId,
        playerName,
        score: safeScore,
        isNpc: false,
        updatedAt: nowMs,
      },
    ];
  }

  return next
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.updatedAt - b.updatedAt;
    })
    .slice(0, maxEntries);
}

/** Keep only fixed current-period buckets, independent of the lifetime top ten. */
export function recordPeriodLeaderboardScore(
  previous: LeaderboardPeriods | undefined,
  game: MiniGameId,
  playerId: string,
  playerName: string,
  score: number,
  acceptedAt: number,
  timeZone = DEFAULT_OFFICE_TIME_ZONE,
): LeaderboardPeriods {
  const current = previous?.timeZone === timeZone ? previous : undefined;
  const update = (bucket: LeaderboardPeriodBucket | undefined, key: string): LeaderboardPeriodBucket => {
    if (bucket && bucket.key > key) return bucket; // Never replace a newer window on a stale clock.
    const boards = bucket?.key === key ? bucket.boards : createSeededNpcLeaderboards(false, acceptedAt);
    return {
      key,
      boards: { ...boards, [game]: mergeLeaderboardScore(boards[game], playerId, playerName, score, acceptedAt) },
    };
  };
  return {
    timeZone,
    trackedFrom: current?.trackedFrom ?? acceptedAt,
    today: update(current?.today, getLocalDateKey(acceptedAt, timeZone)),
    week: update(current?.week, getIsoWeekKey(acceptedAt, timeZone)),
  };
}

function windowKey(period: 'today' | 'week', now: number, zone: string): string {
  return period === 'today' ? getLocalDateKey(now, zone) : getIsoWeekKey(now, zone);
}

/** A snapshot read before the current office window is not evidence that the new window is empty. */
export function isLeaderboardWindowObserved(
  period: LeaderboardPeriod,
  observation: { at: number; timeZone: string } | undefined,
  now: number,
  timeZone: string,
): boolean {
  return (
    period === 'lifetime' ||
    Boolean(
      observation &&
      observation.timeZone === timeZone &&
      windowKey(period, observation.at, timeZone) === windowKey(period, now, timeZone),
    )
  );
}

export function readLeaderboardPeriod(
  lifetime: GameLeaderboards,
  periods: LeaderboardPeriods | undefined,
  period: LeaderboardPeriod,
  game: MiniGameId,
  now: number,
  timeZone: string,
): readonly LeaderboardEntry[] {
  if (period === 'lifetime') return lifetime[game];
  if (!periods || periods.timeZone !== timeZone) return [];
  const key = windowKey(period, now, timeZone);
  const bucket = periods[period];
  return bucket.key === key ? bucket.boards[game] : [];
}

export function getMiniGameLabelVi(gameId: MiniGameId): string {
  switch (gameId) {
    case 'gomoku':
      return 'Cờ Caro 9×9';
    case 'snake':
      return 'Snake';
    case 'tetris':
      return 'Tetris';
    case 'memory':
      return 'Lật Thẻ';
  }
}

export function createSeededNpcLeaderboards(
  supportsDemoNPCs: boolean,
  nowMs = Date.now(),
): Record<MiniGameId, LeaderboardEntry[]> {
  if (!supportsDemoNPCs) {
    return {
      gomoku: [],
      snake: [],
      tetris: [],
      memory: [],
    };
  }
  return {
    gomoku: [
      { playerId: 'npc-huy', playerName: 'Huy', score: 340, isNpc: true, updatedAt: nowMs - 80_000 },
      { playerId: 'npc-minh', playerName: 'Minh', score: 280, isNpc: true, updatedAt: nowMs - 70_000 },
      { playerId: 'npc-an', playerName: 'An', score: 210, isNpc: true, updatedAt: nowMs - 60_000 },
      { playerId: 'npc-linh', playerName: 'Linh', score: 170, isNpc: true, updatedAt: nowMs - 50_000 },
    ],
    snake: [
      { playerId: 'npc-minh', playerName: 'Minh', score: 160, isNpc: true, updatedAt: nowMs - 80_000 },
      { playerId: 'npc-linh', playerName: 'Linh', score: 120, isNpc: true, updatedAt: nowMs - 70_000 },
      { playerId: 'npc-an', playerName: 'An', score: 90, isNpc: true, updatedAt: nowMs - 60_000 },
      { playerId: 'npc-huy', playerName: 'Huy', score: 70, isNpc: true, updatedAt: nowMs - 50_000 },
    ],
    tetris: [
      { playerId: 'npc-minh', playerName: 'Minh', score: 1450, isNpc: true, updatedAt: nowMs - 80_000 },
      { playerId: 'npc-huy', playerName: 'Huy', score: 1100, isNpc: true, updatedAt: nowMs - 70_000 },
      { playerId: 'npc-linh', playerName: 'Linh', score: 850, isNpc: true, updatedAt: nowMs - 60_000 },
      { playerId: 'npc-an', playerName: 'An', score: 620, isNpc: true, updatedAt: nowMs - 50_000 },
    ],
    memory: [
      { playerId: 'npc-linh', playerName: 'Linh', score: 240, isNpc: true, updatedAt: nowMs - 80_000 },
      { playerId: 'npc-an', playerName: 'An', score: 210, isNpc: true, updatedAt: nowMs - 70_000 },
      { playerId: 'npc-minh', playerName: 'Minh', score: 185, isNpc: true, updatedAt: nowMs - 60_000 },
      { playerId: 'npc-huy', playerName: 'Huy', score: 160, isNpc: true, updatedAt: nowMs - 50_000 },
    ],
  };
}
