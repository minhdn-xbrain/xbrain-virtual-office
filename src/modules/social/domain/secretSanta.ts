export type SantaPhase = 'enrollment' | 'assigned' | 'completed' | 'cancelled';
export type SantaRevealPolicy = 'at-completion' | 'never';
export const MAX_SANTA_PARTICIPANTS = 40;
export const MAX_SANTA_BUDGET = 2500;
export interface SantaOptions {
  id: string;
  title: string;
  enrollmentDeadline: number;
  giftDeadline: number;
  maxBudget: number;
  revealPolicy: SantaRevealPolicy;
}
export interface SantaState extends SantaOptions {
  ownerId: string;
  phase: SantaPhase;
  participants: readonly string[];
  assignments: readonly { senderId: string; recipientId: string; giftId: string | null }[];
}
type SantaResult = { ok: true; state: SantaState } | { ok: false; errorVi: string };
type PickRandom = (maxExclusive: number) => number;
const fail = (errorVi: string): SantaResult => ({ ok: false, errorVi });
const ok = (state: SantaState): SantaResult => ({ ok: true, state });
const employeeId = (id: unknown): id is string =>
  typeof id === 'string' && id.length > 0 && id.length <= 180 && !id.startsWith('guest:');

export function createSantaCampaign(ownerId: string, input: SantaOptions, now: number): SantaResult {
  if (
    !employeeId(ownerId) ||
    !input ||
    typeof input.id !== 'string' ||
    !/^[a-z][a-z0-9-]{2,39}$/.test(input.id) ||
    typeof input.title !== 'string' ||
    !input.title.trim() ||
    input.title.trim().length > 80 ||
    !Number.isSafeInteger(input.enrollmentDeadline) ||
    !Number.isSafeInteger(input.giftDeadline) ||
    input.enrollmentDeadline <= now ||
    input.giftDeadline <= input.enrollmentDeadline ||
    input.giftDeadline - now > 90 * 86_400_000 ||
    !Number.isSafeInteger(input.maxBudget) ||
    input.maxBudget < 1 ||
    input.maxBudget > MAX_SANTA_BUDGET ||
    (input.revealPolicy !== 'at-completion' && input.revealPolicy !== 'never')
  )
    return fail('Thời hạn hoặc ngân sách Secret Santa không hợp lệ.');
  return ok({
    id: input.id,
    title: input.title.trim(),
    enrollmentDeadline: input.enrollmentDeadline,
    giftDeadline: input.giftDeadline,
    maxBudget: input.maxBudget,
    revealPolicy: input.revealPolicy,
    ownerId,
    phase: 'enrollment',
    participants: [],
    assignments: [],
  });
}

export function enrollSanta(state: SantaState, actorId: string, join: boolean, now: number): SantaResult {
  if (!employeeId(actorId) || state.phase !== 'enrollment' || now >= state.enrollmentDeadline)
    return fail('Đã đóng đăng ký.');
  const exists = state.participants.includes(actorId);
  if ((join && exists) || (!join && !exists)) return ok(state);
  if (join && state.participants.length >= MAX_SANTA_PARTICIPANTS) return fail('Đã đạt giới hạn người tham gia.');
  return ok({
    ...state,
    participants: join ? [...state.participants, actorId] : state.participants.filter((id) => id !== actorId),
  });
}

function uniformInt(maxExclusive: number): number {
  const bound = Math.floor(2 ** 32 / maxExclusive) * maxExclusive;
  const values = new Uint32Array(1);
  do {
    crypto.getRandomValues(values);
  } while (values[0] >= bound);
  return values[0] % maxExclusive;
}

export function assignSanta(
  state: SantaState,
  actorId: string,
  eligible: ReadonlySet<string>,
  now: number,
  random: PickRandom = uniformInt,
): SantaResult {
  if (
    state.ownerId !== actorId ||
    state.phase !== 'enrollment' ||
    now < state.enrollmentDeadline ||
    now >= state.giftDeadline
  ) {
    return fail('Chỉ người tạo được chia cặp sau khi đóng đăng ký.');
  }
  const participants = state.participants.filter((id) => eligible.has(id));
  if (participants.length < 2) return fail('Cần ít nhất hai nhân viên đủ điều kiện.');
  const shuffled = [...participants];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = random(i + 1);
    if (!Number.isInteger(j) || j < 0 || j > i) throw new Error('Invalid random source');
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return ok({
    ...state,
    participants,
    phase: 'assigned',
    assignments: shuffled.map((senderId, i) => ({
      senderId,
      recipientId: shuffled[(i + 1) % shuffled.length],
      giftId: null,
    })),
  });
}

export function confirmSantaGift(
  state: SantaState,
  actorId: string,
  recipientId: string,
  giftId: string,
  price: number,
  now: number,
): SantaResult {
  if (
    state.phase !== 'assigned' ||
    now >= state.giftDeadline ||
    !giftId ||
    !Number.isSafeInteger(price) ||
    price < 0 ||
    price > state.maxBudget
  )
    return fail('Quà vượt ngân sách hoặc đã quá hạn.');
  const row = state.assignments.find((value) => value.senderId === actorId);
  if (!row || row.recipientId !== recipientId || row.recipientId === actorId)
    return fail('Người nhận không khớp lượt được phân.');
  if (row.giftId === giftId) return ok(state);
  if (row.giftId || state.assignments.some((value) => value.giftId === giftId)) return fail('Lượt này đã có quà.');
  return ok({
    ...state,
    assignments: state.assignments.map((value) => (value === row ? { ...value, giftId } : value)),
  });
}

export function closeSanta(state: SantaState, actorId: string, now: number, cancel = false): SantaResult {
  if (state.ownerId !== actorId) return fail('Không có quyền đóng chiến dịch.');
  if (cancel && state.phase === 'enrollment') return ok({ ...state, phase: 'cancelled' });
  if (
    !cancel &&
    state.phase === 'assigned' &&
    (now >= state.giftDeadline || state.assignments.every((row) => row.giftId))
  ) {
    return ok({ ...state, phase: 'completed' });
  }
  return fail('Chưa thể đóng chiến dịch.');
}

export function summarizeSanta(state: SantaState, actorId: string) {
  const sent = state.assignments.find((row) => row.senderId === actorId);
  const received =
    state.phase === 'completed' && state.revealPolicy === 'at-completion'
      ? state.assignments.find((row) => row.recipientId === actorId && row.giftId)
      : undefined;
  return {
    id: state.id,
    title: state.title,
    phase: state.phase,
    numberRegistered: state.participants.length,
    enrolled: state.participants.includes(actorId),
    enrollmentDeadline: state.enrollmentDeadline,
    giftDeadline: state.giftDeadline,
    maxBudget: state.maxBudget,
    revealPolicy: state.revealPolicy,
    ...(sent ? { assignedRecipient: sent.recipientId, hasSent: Boolean(sent.giftId) } : {}),
    ...(received ? { senderAfterReveal: received.senderId } : {}),
  };
}
