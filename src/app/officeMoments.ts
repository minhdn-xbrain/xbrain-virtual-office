import type { AchievementId } from '../kernel/types/activity';
import type { AssetGift } from '../kernel/types/assetGift';
import type { OfficeWorldState } from '../kernel/ports/officeSave';
import { MAX_OFFICE_MOMENTS, type OfficeMomentKind } from '../kernel/types/officeMoment';

export function appendOfficeMoment(
  world: OfficeWorldState,
  kind: OfficeMomentKind,
  occurredAt: number,
): OfficeWorldState {
  return {
    ...world,
    officeMoments: [...(world.officeMoments ?? []), { id: crypto.randomUUID(), kind, occurredAt }].slice(
      -MAX_OFFICE_MOMENTS,
    ),
  };
}

export function appendProgressMoments(
  world: OfficeWorldState,
  previous: readonly AchievementId[],
  unlocked: readonly AchievementId[],
  giftResult: { beforeGift: AssetGift | null; gift: AssetGift } | null,
  now: number,
): OfficeWorldState {
  if (unlocked.some((id) => !previous.includes(id))) world = appendOfficeMoment(world, 'badge-unlocked', now);
  if (giftResult?.beforeGift?.status === 'pending' && giftResult.gift.status === 'claimed' && !giftResult.gift.trade) {
    world = appendOfficeMoment(world, 'gift-received', now);
  }
  return world;
}
