import { getLocalDateKey } from '../../../kernel/types/dateKeys';
import type { DailyCapsState } from '../../../kernel/types/economy';
import type { GameResultProof, MiniGameId } from '../../../kernel/types/activity';

export const DAILY_GAME_COIN_CAP = 400;
export const DEFAULT_GAME_COOLDOWN_MS = 10_000;

export function normalizeDailyCaps(caps: DailyCapsState, nowMs = Date.now(), timeZone?: string): DailyCapsState {
  const todayKey = getLocalDateKey(nowMs, timeZone);
  if (caps.dateKey === todayKey) {
    return caps;
  }
  return {
    dateKey: todayKey,
    gameCoinsEarned: 0,
    lastRewardAtByGame: caps.lastRewardAtByGame,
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
  timeZone?: string,
): number {
  const normalized = normalizeDailyCaps(dailyCaps, nowMs, timeZone);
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
  timeZone?: string,
): GameRewardCalculation {
  const normalized = normalizeDailyCaps(dailyCaps, nowMs, timeZone);
  const rawRewardOc = computeRawGameReward(proof);
  const cooldownRemainingMs = getGameCooldownRemainingMs(normalized, proof.gameId, nowMs, cooldownMs, timeZone);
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
