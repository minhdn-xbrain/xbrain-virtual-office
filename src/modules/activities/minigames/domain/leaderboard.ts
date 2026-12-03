import type { LeaderboardEntry, MiniGameId } from '../../../../kernel/types/activity';

export function mergeLeaderboardScore(
  entries: LeaderboardEntry[],
  playerId: string,
  playerName: string,
  score: number,
  nowMs = Date.now(),
  maxEntries = 10,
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
