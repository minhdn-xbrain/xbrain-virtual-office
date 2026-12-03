import type { EconomyPort } from '../../../kernel/contracts/EconomyPort';
import type { ProfileDraft } from '../../../kernel/contracts/OfficeTransaction';
import type { RewardPort } from '../../../kernel/contracts/RewardPort';
import { hasIdempotencyKey, recordIdempotencyKey } from '../domain/idempotency';

export function createRewardPort(economy: EconomyPort, draft: ProfileDraft): RewardPort {
  return {
    grant(actorId, reward) {
      if (hasIdempotencyKey(draft.read(actorId), reward.idempotencyKey)) return;
      const amount = Math.max(0, Math.floor(reward.amount));
      if (amount !== 0) {
        economy.credit(actorId, {
          id: `tx-earn-${reward.occurredAt}-${reward.source}`,
          idempotencyKey: reward.idempotencyKey,
          type: 'earn',
          amount,
          source: reward.source,
          labelVi: reward.labelVi,
          createdAt: reward.occurredAt,
        });
      }
      const profile = draft.read(actorId);
      draft.write(actorId, {
        ...profile,
        processedIdempotencyKeys: recordIdempotencyKey(profile.processedIdempotencyKeys, reward.idempotencyKey),
      });
    },
  };
}
