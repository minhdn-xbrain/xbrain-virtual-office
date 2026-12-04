import type { EconomyCommandType } from '../kernel/ports/officeSave';
import type { PermissionId, SessionUser } from '../kernel/types/identity';
import { hasPermission } from '../modules/identity/domain/permissionPolicy';

export type RuntimeCommandAccess = 'supported' | 'evidence-required' | 'internal-only' | 'unsupported';
export type OfficeRuntime = 'local' | 'cloudflare';
type Policy = { local: RuntimeCommandAccess; cloudflare: RuntimeCommandAccess; permissions: readonly PermissionId[] };

function policy(access: RuntimeCommandAccess, ...permissions: PermissionId[]): Policy {
  return { local: access, cloudflare: access, permissions };
}

export const runtimeCommandPolicies = {
  PURCHASE_ITEM: policy('supported', 'shop.purchase'),
  EQUIP_ITEM: policy('supported', 'inventory.manage'),
  CLAIM_DESK: policy('supported', 'desk.claim'),
  RELEASE_DESK: policy('supported', 'desk.claim'),
  SAVE_DESK_LAYOUT: policy('supported', 'desk.edit.own'),
  EQUIP_PET: policy('supported', 'pet.manage'),
  CLAIM_QUEST: policy('supported', 'quest.claim', 'economy.earn'),
  CLAIM_ACHIEVEMENT: policy('supported', 'quest.claim', 'economy.earn'),
  EQUIP_BADGE: policy('supported', 'quest.claim'),
  SEND_GIFT: policy('supported', 'gift.send'),
  SET_SEASONAL_EVENT: policy('supported', 'admin.event.trigger'),
  COLLECT_HIDDEN_OBJECT: policy('evidence-required', 'quest.claim', 'economy.earn', 'world.interact.basic'),
  SUBMIT_GAME_SCORE: policy('evidence-required', 'minigame.play', 'economy.earn'),
  CLAIM_COMMUNITY_GOAL: policy('evidence-required', 'quest.claim', 'economy.earn'),
  RECORD_ACTIVITY_EVENT: policy('internal-only', 'economy.earn'),
  CLAIM_REWARD: policy('internal-only', 'economy.earn'),
} satisfies Record<EconomyCommandType, Policy>;

export function isOfficeCommand(value: string): value is EconomyCommandType {
  return Object.hasOwn(runtimeCommandPolicies, value);
}

export function canRunOfficeCommand(user: SessionUser | null, type: EconomyCommandType): boolean {
  return user?.accountType === 'employee' &&
    runtimeCommandPolicies[type].permissions.every((permission) => hasPermission(user, permission));
}
