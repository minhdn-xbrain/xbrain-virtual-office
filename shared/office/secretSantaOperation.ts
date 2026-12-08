import type { AssetGift } from '../../src/kernel/types/assetGift';
import {
  assignSanta,
  closeSanta,
  confirmSantaGift,
  createSantaCampaign,
  enrollSanta,
  summarizeSanta,
  type SantaOptions,
  type SantaState,
} from '../../src/modules/social/domain/secretSanta';

export type SantaAction =
  | { type: 'create'; options: SantaOptions }
  | { type: 'join' | 'withdraw' | 'assign' | 'complete' | 'cancel'; id: string };
export type SantaEmployee = { id: string; activeEmployee: boolean; canManageCampaigns: boolean };
export interface SantaRecord {
  state: SantaState;
  revision: number;
}
export interface SantaGiftBinding {
  campaignId: string;
  giftId: string;
  senderId: string;
  recipientId: string;
}
export type SantaWrite = { next: SantaRecord; expectedRevision: number | null; binding?: SantaGiftBinding };
const fail = (errorVi: string) => ({ ok: false as const, errorVi });

export async function prepareSantaAction(
  actor: SantaEmployee,
  action: SantaAction,
  now: number,
  read: {
    find(id: string): Promise<SantaRecord | null>;
    eligible(ids: readonly string[]): Promise<ReadonlySet<string>>;
  },
) {
  if (!actor.activeEmployee) return fail('Chỉ nhân viên đang hoạt động mới tham gia được.');
  if (!action || typeof action !== 'object') return fail('Yêu cầu Secret Santa không hợp lệ.');
  if (action.type === 'create') {
    if (!actor.canManageCampaigns) return fail('Bạn không có quyền tạo chiến dịch.');
    const created = createSantaCampaign(actor.id, action.options, now);
    if (!created.ok) return created;
    if (await read.find(created.state.id)) return fail('Mã chiến dịch đã tồn tại.');
    const write: SantaWrite = { next: { state: created.state, revision: 1 }, expectedRevision: null };
    return { ok: true as const, write, view: summarizeSanta(created.state, actor.id) };
  }
  if (!/^[a-z][a-z0-9-]{2,39}$/.test(action.id)) return fail('Mã chiến dịch không hợp lệ.');
  const current = await read.find(action.id);
  if (!current) return fail('Không tìm thấy chiến dịch.');
  const { state, revision } = current;
  const enrollment = action.type === 'join' || action.type === 'withdraw';
  if (!enrollment && (!actor.canManageCampaigns || state.ownerId !== actor.id))
    return fail('Bạn không có quyền quản lý chiến dịch này.');
  const updated = enrollment
    ? enrollSanta(state, actor.id, action.type === 'join', now)
    : action.type === 'assign'
      ? assignSanta(state, actor.id, await read.eligible(state.participants), now)
      : action.type === 'complete' || action.type === 'cancel'
        ? closeSanta(state, actor.id, now, action.type === 'cancel')
        : fail('Yêu cầu Secret Santa không hợp lệ.');
  if (!updated.ok) return updated;
  const write: SantaWrite | null =
    updated.state === state
      ? null
      : {
          next: { state: updated.state, revision: revision + 1 },
          expectedRevision: revision,
        };
  return { ok: true as const, write, view: summarizeSanta(updated.state, actor.id) };
}

/** Accepts a gift prepared (not committed) by the authoritative shop, never client prices or recipient claims. */
export function prepareSantaGift(
  current: SantaRecord,
  actor: SantaEmployee,
  gift: AssetGift,
  recipientActive: boolean,
  now: number,
) {
  if (
    !actor.activeEmployee ||
    !recipientActive ||
    gift.sender.id !== actor.id ||
    gift.source !== 'shop' ||
    gift.status !== 'pending' ||
    gift.trade ||
    gift.message.trim() ||
    gift.recognition ||
    gift.lines.length === 0 ||
    !Number.isSafeInteger(gift.totalPaid) ||
    gift.totalPaid < 1
  ) {
    return fail('Quà Secret Santa phải là quà mới mua bằng xu, không kèm lời nhắn hay yêu cầu trao đổi.');
  }
  const { state, revision } = current;
  const updated = confirmSantaGift(state, actor.id, gift.recipient.id, gift.id, gift.totalPaid, now);
  if (!updated.ok) return updated;
  const write: SantaWrite | null =
    updated.state === state
      ? null
      : {
          next: { state: updated.state, revision: revision + 1 },
          expectedRevision: revision,
          binding: { campaignId: state.id, giftId: gift.id, senderId: actor.id, recipientId: gift.recipient.id },
        };
  return { ok: true as const, write, view: summarizeSanta(updated.state, actor.id) };
}

/** For transport views only. The raw gift must remain available to settlement and authorized audit. */
export function projectSantaGift(gift: AssetGift, viewerId: string, state: SantaState | null): AssetGift | null {
  if (viewerId !== gift.sender.id && viewerId !== gift.recipient.id) return null;
  if (!state || viewerId === gift.sender.id || (state.phase === 'completed' && state.revealPolicy === 'at-completion'))
    return gift;
  return {
    ...gift,
    sender: { id: 'anonymous:secret-santa', displayName: 'Secret Santa' },
    message: '',
    lines: gift.lines.map(({ heldAsset: _held, purchasedAsset: _purchased, instance: _instance, ...line }) => line),
  };
}
