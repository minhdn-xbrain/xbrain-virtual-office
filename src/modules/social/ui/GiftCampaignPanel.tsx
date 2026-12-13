import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  ASSET_GIFT_MESSAGE_LIMIT,
  GIFT_CAMPAIGN_MAX_QUANTITY,
  GIFT_CAMPAIGN_MAX_RECIPIENTS,
  type AssetGiftStatus,
  type GiftCampaignRequest,
} from '../../../kernel/types/assetGift';
import { CAMPAIGN_TEMPLATES, MAX_CAMPAIGN_DELAY_MS } from '../../../kernel/types/giftCampaignSchedule';
import type { CatalogItem } from '../../../kernel/types/inventory';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { useGiftsStore } from '../store/useGiftsStore';

const button = `min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`;
const primaryButton = `min-h-9 rounded-lg bg-[#223042] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`;
const field = `mt-1 block min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 ${FOCUS_RING}`;
const labels: Record<AssetGiftStatus, string> = {
  pending: 'Chờ nhận',
  claimed: 'Đã nhận',
  declined: 'Đã từ chối',
  cancelled: 'Đã hủy',
  expired: 'Hết hạn',
};
const blank = { campaignId: '', itemId: '', quantity: 1, message: '', wrapping: 'celebration' as const };
export function GiftCampaignPanel({
  actorId,
  catalog,
  refresh,
  now,
  timeZone,
  scheduledCheckIntervalMinutes,
}: {
  actorId: string;
  catalog: readonly CatalogItem[];
  refresh: () => Promise<void>;
  now: () => number;
  timeZone: string;
  scheduledCheckIntervalMinutes?: number;
}) {
  const schedules = useGiftsStore((state) => state.campaignSchedules);
  const automaticDelivery = useGiftsStore((state) => state.campaignAutomaticDelivery);
  const manage = useGiftsStore((state) => state.manageGiftCampaign);
  const [delay, setDelay] = useState(0);
  const [scheduledAt, setScheduledAt] = useState<number | null>(null);
  const displayDate = (at: number) =>
    new Intl.DateTimeFormat('vi-VN', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(at);
  const launch = useGiftsStore((state) => state.launchGiftCampaign);
  const gifts = useGiftsStore((state) => state.assetGifts);
  const [draft, setDraft] = useState<Omit<GiftCampaignRequest, 'usernames'>>(blank);
  const [targets, setTargets] = useState('');
  const [pending, setPending] = useState<GiftCampaignRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const reviewButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (pending ? confirmButton : reviewButton).current?.focus();
  }, [pending]);
  const list = gifts.filter((gift) => gift.campaignId && gift.sender.id === actorId);
  const review = (event: FormEvent) => {
    event.preventDefault();
    const usernames = targets
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map((name) => name.toLowerCase());
    if (
      !usernames.length ||
      usernames.length > GIFT_CAMPAIGN_MAX_RECIPIENTS ||
      new Set(usernames).size !== usernames.length ||
      usernames.some((name) => !/^[\w.-]{1,80}$/.test(name))
    ) {
      setFeedback('Nhập danh sách tài khoản hợp lệ, không trùng.');
      return;
    }
    if (!Number.isSafeInteger(delay) || delay < 0 || delay * 60_000 > MAX_CAMPAIGN_DELAY_MS) return;
    setScheduledAt(delay > 0 ? Math.floor(now()) + delay * 60_000 : null);
    setFeedback('');
    moveFocus.current = true;
    setPending({ ...draft, usernames });
  };
  const send = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      const result =
        scheduledAt === null
          ? await launch(pending)
          : await manage({ action: 'schedule', at: scheduledAt, request: pending });
      if (!result) {
        setFeedback('Chưa lưu hoặc phát quà. Kiểm tra thông báo trước khi thử lại.');
        return;
      }
      setFeedback(
        scheduledAt === null
          ? `Đã tạo ${pending.usernames.length} quà đang chờ nhận.`
          : `Đã đặt lịch phát từ ${displayDate(scheduledAt)} (giờ văn phòng).`,
      );
      moveFocus.current = true;
      setPending(null);
      setDraft(blank);
      setTargets('');
      setDelay(0);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-sm"
      aria-label="Chiến dịch quà"
    >
      <h3 className="font-semibold text-slate-900">Chiến dịch quà</h3>
      <p className="text-xs text-slate-600">Múi giờ lên lịch: {timeZone}</p>
      <p className="text-xs text-slate-600">
        Tối đa {GIFT_CAMPAIGN_MAX_RECIPIENTS} tài khoản trong một lần phát. Quà vào hộp thư riêng và không trừ Office
        Coins.
      </p>
      {!pending ? (
        <form className="space-y-2.5" onSubmit={review}>
          <label className="block text-xs font-semibold text-slate-700">
            Mẫu lời nhắn
            <select
              className={field}
              defaultValue=""
              onChange={(event) => {
                const key = event.target.value as keyof typeof CAMPAIGN_TEMPLATES;
                const template = CAMPAIGN_TEMPLATES[key];
                if (template) setDraft({ ...draft, message: template.message, wrapping: template.wrapping });
              }}
            >
              <option value="">Tự soạn</option>
              {Object.entries(CAMPAIGN_TEMPLATES).map(([key, template]) => (
                <option key={key} value={key}>
                  {template.labelVi}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Chờ ít nhất bao nhiêu phút (0 = phát ngay)
            <input
              className={field}
              type="number"
              min={0}
              max={MAX_CAMPAIGN_DELAY_MS / 60_000}
              value={delay}
              onChange={(event) => setDelay(Number(event.target.value))}
            />
            {!automaticDelivery && (
              <span className="mt-1 block font-normal text-slate-600">
                Tính năng tự động phát quà theo lịch đang tắt.
              </span>
            )}
            {automaticDelivery && scheduledCheckIntervalMinutes !== undefined && (
              <span className="mt-1 block font-normal text-slate-600">
                Hệ thống kiểm tra lịch mỗi {scheduledCheckIntervalMinutes} phút.
              </span>
            )}
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Mã chiến dịch
            <input
              className={field}
              required
              pattern="[a-z][a-z0-9-]{2,39}"
              value={draft.campaignId}
              onChange={(event) => setDraft({ ...draft, campaignId: event.target.value })}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Danh sách tên đăng nhập
            <textarea
              className={field}
              required
              maxLength={900}
              value={targets}
              placeholder="Mỗi tên một dòng"
              onChange={(event) => setTargets(event.target.value)}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Quà
            <select
              className={field}
              required
              value={draft.itemId}
              onChange={(event) => setDraft({ ...draft, itemId: event.target.value })}
            >
              <option value="">Chọn quà tiêu hao</option>
              {catalog
                .filter((item) => item.consumable && item.category === 'gift')
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.nameVi}
                  </option>
                ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Số lượng mỗi người
            <input
              className={field}
              required
              type="number"
              min={1}
              max={GIFT_CAMPAIGN_MAX_QUANTITY}
              value={draft.quantity}
              onChange={(event) => setDraft({ ...draft, quantity: Number(event.target.value) })}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Gói quà
            <select
              className={field}
              value={draft.wrapping}
              onChange={(event) =>
                setDraft({ ...draft, wrapping: event.target.value as GiftCampaignRequest['wrapping'] })
              }
            >
              <option value="celebration">Lễ hội</option>
              <option value="classic">Cổ điển</option>
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            Lời nhắn
            <textarea
              className={field}
              maxLength={ASSET_GIFT_MESSAGE_LIMIT}
              value={draft.message}
              onChange={(event) => setDraft({ ...draft, message: event.target.value })}
            />
          </label>
          <button ref={reviewButton} type="submit" className={primaryButton} disabled={busy}>
            Xem lại trước khi phát
          </button>
        </form>
      ) : (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <p className="font-semibold text-slate-900">
            {pending.campaignId} · {pending.quantity} × {catalog.find((item) => item.id === pending.itemId)?.nameVi} mỗi
            người.
          </p>
          <p>Người nhận: {pending.usernames.join(', ')}</p>
          <p>
            {scheduledAt === null
              ? 'Phát ngay'
              : `Bắt đầu đủ điều kiện phát từ ${displayDate(scheduledAt)} (giờ văn phòng).`}
          </p>
          <p className="whitespace-pre-wrap">{pending.message}</p>
          <div className="flex flex-wrap gap-2">
            <button
              ref={confirmButton}
              type="button"
              className={primaryButton}
              disabled={busy}
              onClick={() => void send()}
            >
              {scheduledAt === null ? 'Xác nhận phát quà riêng tư' : 'Xác nhận đặt lịch'}
            </button>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => {
                moveFocus.current = true;
                setPending(null);
              }}
            >
              Quay lại
            </button>
          </div>
        </div>
      )}
      <p aria-live="polite" className="text-xs text-slate-700">
        {feedback}
      </p>
      <button
        type="button"
        className={button}
        disabled={busy}
        onClick={() => void refresh().catch(() => setFeedback('Chưa tải lại được trạng thái.'))}
      >
        Làm mới trạng thái
      </button>
      {schedules.length > 0 && (
        <ul className="space-y-1.5">
          {schedules.map((row) => (
            <li key={row.id} className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
              <p>
                <strong>{row.id}</strong> · {row.recipientCount} người ·{' '}
                {
                  { scheduled: 'Chờ tới giờ', sent: 'Đã phát', cancelled: 'Đã hủy', failed: 'Không phát được' }[
                    row.status
                  ]
                }
              </p>
              <p className="text-slate-600">
                Phát từ {displayDate(row.at)}
                {row.completedAt !== null && ` · Xử lý lúc ${displayDate(row.completedAt)}`} (giờ văn phòng)
              </p>
              {row.errorVi && <p className="text-rose-700">{row.errorVi}</p>}
              {row.status === 'scheduled' && (
                <button
                  type="button"
                  className={button}
                  disabled={busy || Boolean(pending)}
                  onClick={() => {
                    setBusy(true);
                    void manage({ action: 'cancel', id: row.id })
                      .then((ok) => {
                        if (ok) setFeedback('Đã hủy lịch phát.');
                      })
                      .finally(() => setBusy(false));
                  }}
                >
                  Hủy lịch này
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && (
        <ul className="space-y-1 text-xs text-slate-700">
          {list.map((gift) => (
            <li key={gift.id}>
              {gift.campaignId} · {gift.recipient.displayName} · {labels[gift.status]}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
