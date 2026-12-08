import { useState, type FormEvent } from 'react';
import type { SantaAction } from '../../../../shared/office/secretSantaOperation';
import { MAX_SANTA_BUDGET, type summarizeSanta } from '../domain/secretSanta';

export type SantaView = ReturnType<typeof summarizeSanta> & {
  canManage?: boolean;
  assignedRecipientName?: string;
  revealedSenderName?: string;
};
const phaseVi = { enrollment: 'Đăng ký', assigned: 'Đã chia cặp', completed: 'Đã kết thúc', cancelled: 'Đã hủy' };
const formatDate = (time: number) => new Date(time).toLocaleString('vi-VN');

export function SecretSantaPanel({
  campaigns,
  canCreate,
  execute,
  openShop,
  now = Date.now(),
}: {
  campaigns: readonly SantaView[];
  canCreate: boolean;
  execute: (action: SantaAction) => Promise<{ ok: true } | { ok: false; errorVi: string }>;
  openShop: (campaignId: string, amountLimit: number) => void;
  now?: number;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: SantaAction) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await execute(action);
      if (!result.ok) setError(result.errorVi);
    } catch {
      setError('Chưa lưu được thay đổi Secret Santa. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const get = (key: string) => String(fields.get(key) ?? '');
    void run({
      type: 'create',
      options: {
        id: get('id'),
        title: get('title'),
        enrollmentDeadline: new Date(get('enrollment')).getTime(),
        giftDeadline: new Date(get('gift')).getTime(),
        maxBudget: Number(get('budget')),
        revealPolicy: get('reveal') === 'never' ? 'never' : 'at-completion',
      },
    });
  }
  return (
    <section aria-label="Secret Santa">
      <h3>Secret Santa</h3>
      {error && <p role="alert">{error}</p>}
      {canCreate && (
        <details>
          <summary>Tạo chiến dịch</summary>
          <form onSubmit={create}>
            <label>
              Mã chiến dịch <input name="id" required pattern="[a-z][a-z0-9-]{2,39}" />
            </label>
            <label>
              Tên <input name="title" required maxLength={80} />
            </label>
            <label>
              Hạn đăng ký <input name="enrollment" type="datetime-local" required />
            </label>
            <label>
              Hạn tặng quà <input name="gift" type="datetime-local" required />
            </label>
            <label>
              Ngân sách tối đa (xu) <input name="budget" type="number" min="1" max={MAX_SANTA_BUDGET} required />
            </label>
            <label>
              Công bố người tặng{' '}
              <select name="reveal">
                <option value="at-completion">Sau khi kết thúc</option>
                <option value="never">Không công bố</option>
              </select>
            </label>
            <button disabled={busy} type="submit">
              Tạo chiến dịch
            </button>
          </form>
        </details>
      )}
      {campaigns.length === 0 && <p>Chưa có chiến dịch.</p>}
      {campaigns.map((campaign) => {
        const { id, title, phase, enrollmentDeadline, giftDeadline, maxBudget } = campaign;
        const enrollmentOpen = phase === 'enrollment' && now < enrollmentDeadline;
        return (
          <article key={id}>
            <h4>{title}</h4>
            <p>
              {phaseVi[phase]} · {campaign.numberRegistered} đã đăng ký · tối đa {maxBudget} xu
            </p>
            <p>
              Hạn đăng ký: {formatDate(enrollmentDeadline)}. Hạn tặng: {formatDate(giftDeadline)}.
            </p>
            {enrollmentOpen && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run({ type: campaign.enrolled ? 'withdraw' : 'join', id })}
              >
                {campaign.enrolled ? 'Rút đăng ký' : 'Tham gia'}
              </button>
            )}
            {campaign.canManage && phase === 'enrollment' && (
              <>
                <button
                  type="button"
                  disabled={busy || enrollmentOpen || now >= giftDeadline}
                  onClick={() => void run({ type: 'assign', id })}
                >
                  Chia cặp
                </button>
                <button type="button" disabled={busy} onClick={() => void run({ type: 'cancel', id })}>
                  Hủy chiến dịch
                </button>
              </>
            )}
            {campaign.assignedRecipient && (
              <p>Người bạn tặng quà: {campaign.assignedRecipientName ?? campaign.assignedRecipient}</p>
            )}
            {campaign.hasSent && <p>Đã gửi quà.</p>}
            {campaign.assignedRecipient && !campaign.hasSent && phase === 'assigned' && now < giftDeadline && (
              <button type="button" disabled={busy} onClick={() => openShop(id, maxBudget)}>
                Chọn quà trong cửa hàng
              </button>
            )}
            {campaign.canManage && phase === 'assigned' && (
              <button type="button" disabled={busy} onClick={() => void run({ type: 'complete', id })}>
                Kết thúc chiến dịch
              </button>
            )}
            {campaign.senderAfterReveal && (
              <p>Người tặng bạn: {campaign.revealedSenderName ?? campaign.senderAfterReveal}</p>
            )}
          </article>
        );
      })}
    </section>
  );
}
