import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';

export const rewardsCommands = {
  CLAIM_REWARD: (tx, command, now) => {
    let { profile, world } = tx;
    const { amount, source, labelVi } = command.payload;
    const safeAmount = Math.max(0, Math.floor(amount));
    tx.profile = profile;
    tx.rewards.grant(command.playerId, {
      amount: safeAmount,
      source: source,
      labelVi: labelVi,
      idempotencyKey: command.idempotencyKey,
      occurredAt: now,
    });
    profile = tx.profile;
    return { ok: true, coinsDelta: safeAmount, profile, world };
  },
} satisfies OfficeCommandHandlers<'CLAIM_REWARD'>;
