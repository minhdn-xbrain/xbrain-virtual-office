import type { OfficeCommandHandlers } from '../../../../kernel/contracts/OfficeTransaction';
import { mergeLeaderboardScore, getMiniGameLabelVi, recordPeriodLeaderboardScore } from '../domain/leaderboard';

export const minigamesCommands = {
  SUBMIT_GAME_SCORE: (tx, command, now) => {
    let { profile, world } = tx;
    const { proof, playerName, cooldownMs } = command.payload;
    const normalizedCaps = tx.gameRewards.normalizeCaps(profile.dailyCaps, now);
    const evalRes = tx.gameRewards.evaluate(normalizedCaps, proof, now, cooldownMs);

    const nextCaps = {
      ...normalizedCaps,
      gameCoinsEarned: normalizedCaps.gameCoinsEarned + evalRes.grantedOc,
      lastRewardAtByGame:
        evalRes.grantedOc > 0
          ? { ...normalizedCaps.lastRewardAtByGame, [proof.gameId]: now }
          : normalizedCaps.lastRewardAtByGame,
    };

    profile = {
      ...profile,
      dailyCaps: nextCaps,
    };

    tx.profile = profile;
    tx.rewards.grant(command.playerId, {
      amount: evalRes.grantedOc,
      source: proof.gameId,
      labelVi: `Thưởng ${getMiniGameLabelVi(proof.gameId)} (${proof.score} điểm)`,
      idempotencyKey: command.idempotencyKey,
      occurredAt: now,
    });
    profile = tx.profile;

    const nextBoard = mergeLeaderboardScore(
      world.leaderboards[proof.gameId] ?? [],
      command.playerId,
      playerName,
      proof.score,
      now,
    );

    world = {
      ...world,
      leaderboards: {
        ...world.leaderboards,
        [proof.gameId]: nextBoard,
      },
      leaderboardPeriods: recordPeriodLeaderboardScore(
        world.leaderboardPeriods,
        proof.gameId,
        command.playerId,
        playerName,
        proof.score,
        now,
        tx.timeZone,
      ),
    };

    tx.publish('minigame.completed', { actorId: command.playerId, occurredAt: now, won: proof.outcome === 'win' });
    return {
      ok: true,
      coinsDelta: evalRes.grantedOc,
      profile,
      world,
      meta: { rewardEvaluation: evalRes },
    };
  },
} satisfies OfficeCommandHandlers<'SUBMIT_GAME_SCORE'>;
