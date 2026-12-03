import { getCatalogItemById } from '../config/itemCatalog';
import type {
  DailyCapsState,
  GameResultProof,
  InventoryEntry,
  LeaderboardEntry,
  MiniGameId,
  PlayerProfileState,
  WalletTransaction,
} from '../types/v2';

export const INITIAL_WALLET_COINS = 500;
export const DAILY_GAME_COIN_CAP = 400;
export const DEFAULT_GAME_COOLDOWN_MS = 10_000;
export const MAX_TRANSACTION_HISTORY = 80;
export const MAX_IDEMPOTENCY_KEYS = 250;

export function getLocalDateKey(timestampMs = Date.now()): string {
  const d = new Date(timestampMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getIsoWeekKey(timestampMs = Date.now()): string {
  const d = new Date(timestampMs);
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function normalizeDailyCaps(caps: DailyCapsState, nowMs = Date.now()): DailyCapsState {
  const todayKey = getLocalDateKey(nowMs);
  if (caps.dateKey === todayKey) {
    return caps;
  }
  return {
    dateKey: todayKey,
    gameCoinsEarned: 0,
    lastRewardAtByGame: {},
  };
}

export function appendTransaction(
  existing: WalletTransaction[],
  tx: WalletTransaction,
): WalletTransaction[] {
  const next = [tx, ...existing];
  if (next.length > MAX_TRANSACTION_HISTORY) {
    return next.slice(0, MAX_TRANSACTION_HISTORY);
  }
  return next;
}

export function recordIdempotencyKey(existing: string[], key: string): string[] {
  if (existing.includes(key)) return existing;
  const next = [...existing, key];
  if (next.length > MAX_IDEMPOTENCY_KEYS) {
    return next.slice(next.length - MAX_IDEMPOTENCY_KEYS);
  }
  return next;
}

export function hasIdempotencyKey(profile: PlayerProfileState, key: string): boolean {
  return profile.processedIdempotencyKeys.includes(key);
}

export function getInventoryQuantity(inventory: InventoryEntry[], itemId: string): number {
  const entry = inventory.find((e) => e.itemId === itemId);
  return entry ? entry.quantity : 0;
}

export interface PurchaseValidationResult {
  ok: boolean;
  errorVi?: string;
  price?: number;
}

export function validatePurchase(
  profile: PlayerProfileState,
  itemId: string,
): PurchaseValidationResult {
  const item = getCatalogItemById(itemId);
  if (!item) {
    return { ok: false, errorVi: 'Vật phẩm không tồn tại trong cửa hàng.' };
  }
  const price = Math.max(0, Math.floor(item.price));
  if (!item.consumable && getInventoryQuantity(profile.inventory, itemId) > 0) {
    return { ok: false, errorVi: 'Bạn đã sở hữu vật phẩm này rồi.' };
  }
  if (profile.walletBalance < price) {
    return {
      ok: false,
      errorVi: `Không đủ Office Coins (cần ${price} OC, hiện có ${profile.walletBalance} OC).`,
    };
  }
  return { ok: true, price };
}

export function applyPurchaseToProfile(
  profile: PlayerProfileState,
  itemId: string,
  idempotencyKey: string,
  nowMs = Date.now(),
): { ok: boolean; errorVi?: string; profile: PlayerProfileState; coinsDelta: number } {
  const check = validatePurchase(profile, itemId);
  if (!check.ok || check.price === undefined) {
    return { ok: false, errorVi: check.errorVi, profile, coinsDelta: 0 };
  }
  const item = getCatalogItemById(itemId)!;
  const price = check.price;
  const nextBalance = Math.max(0, Math.floor(profile.walletBalance - price));

  const existingIndex = profile.inventory.findIndex((e) => e.itemId === itemId);
  const nextInventory: InventoryEntry[] =
    existingIndex >= 0
      ? profile.inventory.map((e, idx) =>
          idx === existingIndex ? { ...e, quantity: e.quantity + 1 } : e,
        )
      : [...profile.inventory, { itemId, quantity: 1, acquiredAt: nowMs }];

  const tx: WalletTransaction = {
    id: `tx-buy-${nowMs}-${itemId}`,
    idempotencyKey,
    type: 'spend',
    amount: price,
    source: 'shop_purchase',
    labelVi: `Mua ${item.nameVi}`,
    createdAt: nowMs,
  };

  return {
    ok: true,
    coinsDelta: -price,
    profile: {
      ...profile,
      walletBalance: nextBalance,
      inventory: nextInventory,
      transactions: appendTransaction(profile.transactions, tx),
      stats: {
        ...profile.stats,
        itemsPurchased: profile.stats.itemsPurchased + 1,
      },
      processedIdempotencyKeys: recordIdempotencyKey(
        profile.processedIdempotencyKeys,
        idempotencyKey,
      ),
    },
  };
}

export function consumeInventoryItem(
  inventory: InventoryEntry[],
  itemId: string,
  count = 1,
): { ok: boolean; inventory: InventoryEntry[]; errorVi?: string } {
  const qty = getInventoryQuantity(inventory, itemId);
  if (qty < count || count <= 0) {
    return { ok: false, inventory, errorVi: 'Bạn không đủ vật phẩm này trong kho.' };
  }
  const next: InventoryEntry[] = [];
  for (const entry of inventory) {
    if (entry.itemId === itemId) {
      const remaining = entry.quantity - count;
      if (remaining > 0) {
        next.push({ ...entry, quantity: remaining });
      }
    } else {
      next.push(entry);
    }
  }
  return { ok: true, inventory: next };
}

export function grantCoinsToProfile(
  profile: PlayerProfileState,
  amount: number,
  source: WalletTransaction['source'],
  labelVi: string,
  idempotencyKey: string,
  nowMs = Date.now(),
): PlayerProfileState {
  const safeAmount = Math.max(0, Math.floor(amount));
  if (safeAmount === 0) {
    return {
      ...profile,
      processedIdempotencyKeys: recordIdempotencyKey(
        profile.processedIdempotencyKeys,
        idempotencyKey,
      ),
    };
  }
  const tx: WalletTransaction = {
    id: `tx-earn-${nowMs}-${source}`,
    idempotencyKey,
    type: 'earn',
    amount: safeAmount,
    source,
    labelVi,
    createdAt: nowMs,
  };
  return {
    ...profile,
    walletBalance: Math.floor(profile.walletBalance + safeAmount),
    transactions: appendTransaction(profile.transactions, tx),
    processedIdempotencyKeys: recordIdempotencyKey(
      profile.processedIdempotencyKeys,
      idempotencyKey,
    ),
  };
}

export interface GameRewardCalculation {
  rawRewardOc: number;
  grantedOc: number;
  cappedByDailyLimit: boolean;
  blockedByCooldown: boolean;
  cooldownRemainingMs: number;
  dailyRemainingAfter: number;
  reasonVi: string;
}

export function getGameCooldownRemainingMs(
  dailyCaps: DailyCapsState,
  gameId: MiniGameId,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_GAME_COOLDOWN_MS,
): number {
  const normalized = normalizeDailyCaps(dailyCaps, nowMs);
  const last = normalized.lastRewardAtByGame[gameId];
  if (!last) return 0;
  const elapsed = nowMs - last;
  return elapsed >= cooldownMs ? 0 : Math.max(0, cooldownMs - elapsed);
}

/**
 * Deterministic reward formula per mini-game, designed to run identically on client
 * and inside future Cloudflare Workers anti-cheat validators.
 */
export function computeRawGameReward(proof: GameResultProof): number {
  const safeScore = Math.max(0, Math.floor(proof.score));
  switch (proof.gameId) {
    case 'gomoku': {
      if (proof.outcome === 'win') return 45;
      if (proof.outcome === 'draw') return 20;
      return proof.movesCount >= 4 ? 10 : 0;
    }
    case 'snake': {
      if (safeScore <= 0) return 0;
      return Math.min(60, Math.max(8, Math.floor(safeScore / 10) * 5 + 5));
    }
    case 'tetris': {
      if (safeScore <= 0) return 0;
      return Math.min(75, Math.max(10, Math.floor(safeScore / 100) * 6 + 6));
    }
    case 'memory': {
      if (proof.outcome === 'win') {
        const efficiencyBonus = proof.movesCount <= 12 ? 25 : proof.movesCount <= 18 ? 15 : 5;
        return 30 + efficiencyBonus;
      }
      return safeScore >= 40 ? 12 : 0;
    }
  }
}

export function evaluateGameReward(
  dailyCaps: DailyCapsState,
  proof: GameResultProof,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_GAME_COOLDOWN_MS,
): GameRewardCalculation {
  const normalized = normalizeDailyCaps(dailyCaps, nowMs);
  const rawRewardOc = computeRawGameReward(proof);
  const cooldownRemainingMs = getGameCooldownRemainingMs(normalized, proof.gameId, nowMs, cooldownMs);
  const remainingDaily = Math.max(0, DAILY_GAME_COIN_CAP - normalized.gameCoinsEarned);

  if (rawRewardOc <= 0) {
    return {
      rawRewardOc: 0,
      grantedOc: 0,
      cappedByDailyLimit: false,
      blockedByCooldown: false,
      cooldownRemainingMs,
      dailyRemainingAfter: remainingDaily,
      reasonVi: 'Chưa đủ điểm để nhận thưởng OC.',
    };
  }

  if (cooldownRemainingMs > 0) {
    const secs = Math.ceil(cooldownRemainingMs / 1000);
    return {
      rawRewardOc,
      grantedOc: 0,
      cappedByDailyLimit: false,
      blockedByCooldown: true,
      cooldownRemainingMs,
      dailyRemainingAfter: remainingDaily,
      reasonVi: `Đang chờ hồi thưởng (${secs}s). Điểm vẫn được ghi nhận vào bảng xếp hạng.`,
    };
  }

  if (remainingDaily <= 0) {
    return {
      rawRewardOc,
      grantedOc: 0,
      cappedByDailyLimit: true,
      blockedByCooldown: false,
      cooldownRemainingMs: 0,
      dailyRemainingAfter: 0,
      reasonVi: `Đã đạt giới hạn ${DAILY_GAME_COIN_CAP} OC/ngày từ mini-game.`,
    };
  }

  const grantedOc = Math.min(rawRewardOc, remainingDaily);
  const cappedByDailyLimit = grantedOc < rawRewardOc;
  return {
    rawRewardOc,
    grantedOc,
    cappedByDailyLimit,
    blockedByCooldown: false,
    cooldownRemainingMs: 0,
    dailyRemainingAfter: remainingDaily - grantedOc,
    reasonVi: cappedByDailyLimit
      ? `Nhận +${grantedOc} OC (đã chạm giới hạn ngày).`
      : `Nhận +${grantedOc} OC thưởng trò chơi!`,
  };
}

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
