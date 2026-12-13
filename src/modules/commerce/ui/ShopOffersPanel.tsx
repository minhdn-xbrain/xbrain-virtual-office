import type { SeasonalEventId } from '../../../kernel/types/activity';
import {
  ASSET_GIFT_MESSAGE_LIMIT,
  GIFT_RECOGNITION,
  GIFT_RECOGNITION_VI,
  type GiftRecognition,
  type AssetGiftWrapping,
} from '../../../kernel/types/assetGift';
import { useEffect, useState, type FormEvent } from 'react';
import type { CatalogItem } from '../../../kernel/types/inventory';
import { MAX_SHOP_PURCHASE_QUANTITY } from '../../../kernel/types/inventory';
import {
  SHOP_OFFER_MAX_DURATION_MINUTES,
  SHOP_OFFER_MAX_PRICE,
  SHOP_OFFER_MAX_STOCK,
  SHOP_OFFER_MAX_BUNDLE_LINES,
  SHOP_ROTATIONS,
  SHOP_OFFER_EVENTS,
  shopOfferIsOpen,
  shopBundlePrice,
  type PublishShopOffer,
  type ShopOffer,
  type ShopOfferBundleLine,
} from '../../../kernel/types/shopOffer';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { useCommerceStore } from '../store/useCommerceStore';

const rotationLabels = {
  permanent: 'Không hạn',
  once: 'Một lần',
  weekend: 'Cuối tuần',
  'month-start': '7 ngày đầu tháng',
} as const;
const eventLabels = { tet: 'Tết', christmas: 'Giáng Sinh', birthday: 'Sinh nhật công ty' } as const;
const sections = { featured: 'Nổi bật', seasonal: 'Theo mùa', collection: 'Sưu tầm' } as const;
const button = `min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`;
const primaryButton = `min-h-9 rounded-lg bg-[#223042] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`;
const field = `block min-h-9 w-full rounded-lg border border-slate-300 bg-white p-1.5 text-sm ${FOCUS_RING}`;
const initial: PublishShopOffer = {
  itemId: '',
  section: 'featured',
  unitPrice: 30,
  stockLimit: 20,
  perBuyerLimit: 2,
  startsInMinutes: 0,
  lastsMinutes: 1440,
};
export function ShopOffersPanel({
  catalog,
  canAdmin,
  canBuy,
  canGift,
  walletBalance,
  refresh,
  businessNow,
  timeZone,
  activeEvent,
}: {
  businessNow: () => number;
  timeZone: string;
  activeEvent: SeasonalEventId;
  catalog: readonly CatalogItem[];
  canAdmin: boolean;
  canBuy: boolean;
  canGift: boolean;
  walletBalance: number;
  refresh: () => Promise<void>;
}) {
  const offers = useCommerceStore((state) => state.shopOffers);
  const publish = useCommerceStore((state) => state.publishOffer);
  const close = useCommerceStore((state) => state.closeOffer);
  const redeem = useCommerceStore((state) => state.redeemOffer);
  const sendGift = useCommerceStore((state) => state.sendOfferGift);
  const [refreshError, setRefreshError] = useState(false);
  const [giftMode, setGiftMode] = useState(false);
  const [recognition, setRecognition] = useState<GiftRecognition | ''>('');
  const [recipient, setRecipient] = useState('');
  const [message, setMessage] = useState('');
  const [wrapping, setWrapping] = useState<AssetGiftWrapping>('celebration');
  const [draft, setDraft] = useState(initial);
  const [bundleLines, setBundleLines] = useState<ShopOfferBundleLine[]>([]);
  const purchasable = catalog.filter(
    (item) =>
      item.category !== 'material' &&
      (!('capabilities' in item) ||
        (item as import('../../../kernel/types/inventoryAsset').ItemDefinition).capabilities.shop),
  );
  const bundlePrice = shopBundlePrice(bundleLines);
  const bundleReady =
    bundleLines.length >= 2 &&
    bundleLines.every((line) => line.itemId) &&
    new Set(bundleLines.map((line) => line.itemId)).size === bundleLines.length &&
    bundlePrice <= SHOP_OFFER_MAX_PRICE;
  const resetDraft = () => {
    setDraft(initial);
    setBundleLines([]);
  };
  const edit = (offer: ShopOffer) => {
    const minutes = (ms: number, minimum: number) =>
      Math.min(SHOP_OFFER_MAX_DURATION_MINUTES, Math.max(minimum, Math.ceil(ms / 60_000)));
    const now = businessNow();
    setDraft({
      itemId: offer.itemId,
      section: offer.section,
      unitPrice: offer.unitPrice,
      stockLimit: offer.stockLimit,
      perBuyerLimit: offer.perBuyerLimit,
      startsInMinutes: minutes(offer.startsAt - now, 0),
      lastsMinutes: minutes(
        offer.endsAt - Math.max(now, offer.startsAt),
        offer.rotation === 'weekend' || offer.rotation === 'month-start' ? 10080 : 1,
      ),
      rotation: offer.rotation ?? 'once',
      eventId: offer.eventId ?? null,
      edit: { offerId: offer.id, revision: offer.revision },
    });
    setBundleLines(offer.bundleLines ?? []);
  };
  const [choice, setChoice] = useState<ShopOffer | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [time, setTime] = useState(businessNow);
  useEffect(() => {
    const timer = setInterval(() => setTime(businessNow()), 15_000);
    return () => clearInterval(timer);
  }, [businessNow]);
  const relevant = offers.filter((offer) => canAdmin || shopOfferIsOpen(offer, time, timeZone, activeEvent));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canAdmin || busy || (bundleLines.length ? !bundleReady : !draft.itemId)) return;
    const request = bundleLines.length
      ? { ...draft, itemId: bundleLines[0].itemId, unitPrice: bundlePrice, bundleLines }
      : draft;
    setBusy(true);
    try {
      if (await publish(request)) resetDraft();
    } finally {
      setBusy(false);
    }
  };
  const buy = async () => {
    if (!choice || !canBuy || busy) return;
    setBusy(true);
    try {
      const completed = giftMode
        ? canGift &&
          (await sendGift({
            offerId: choice.id,
            revision: choice.revision,
            quantity,
            recipientUsername: recipient,
            message,
            wrapping,
            ...(recognition ? { recognition } : {}),
          }))
        : await redeem(choice.id, choice.revision, quantity);
      if (completed) {
        setChoice(null);
        setRecipient('');
        setMessage('');
        setGiftMode(false);
        setRecognition('');
      }
    } finally {
      setBusy(false);
    }
  };
  const bundleCap =
    choice?.bundleLines?.reduce(
      (max, line) =>
        Math.min(
          max,
          purchasable.find((item) => item.id === line.itemId)?.consumable
            ? Math.floor(MAX_SHOP_PURCHASE_QUANTITY / line.quantity)
            : 1,
        ),
      MAX_SHOP_PURCHASE_QUANTITY,
    ) ?? MAX_SHOP_PURCHASE_QUANTITY;
  const limit = choice ? Math.min(choice.stockLimit - choice.sold, choice.perBuyerLimit, bundleCap) : 0;
  const bundleLabel = (offer: ShopOffer) =>
    offer.bundleLines
      ?.map((line) => `${line.quantity} × ${catalog.find((item) => item.id === line.itemId)?.nameVi ?? line.itemId}`)
      .join(' + ');
  return (
    <section
      className="space-y-2 rounded-xl border border-office-border bg-office-surface p-3"
      aria-label="Ưu đãi có thời hạn"
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className="text-sm font-semibold">Ưu đãi có thời hạn</h3>
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void refresh()
              .catch(() => setRefreshError(true))
              .finally(() => setBusy(false));
            setRefreshError(false);
          }}
        >
          Làm mới ưu đãi
        </button>
      </div>
      {refreshError && (
        <p role="alert" className="text-sm text-rose-700">
          Không thể làm mới ưu đãi. Vui lòng thử lại.
        </p>
      )}
      {!relevant.length && <p className="text-xs">Chưa có ưu đãi đang mở.</p>}
      {relevant.map((offer) => {
        const item = catalog.find((item) => item.id === offer.itemId);
        if (!item) return null;
        const remaining = offer.stockLimit - offer.sold;
        const eligible = (offer.bundleLines ?? [{ itemId: offer.itemId }]).every((line) =>
          purchasable.some((item) => item.id === line.itemId),
        );
        const available = eligible && shopOfferIsOpen(offer, time, timeZone, activeEvent) && remaining > 0;
        return (
          <div
            key={offer.id}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-office-border py-3 text-xs"
          >
            <p>
              {sections[offer.section]} ·{' '}
              {offer.bundleLines ? (
                `Gói: ${bundleLabel(offer)}`
              ) : (
                <>
                  {item.nameVi} <ItemRankBadge rank={item.rank} />
                </>
              )}{' '}
              · {offer.unitPrice} OC · còn {remaining}/{offer.stockLimit} · tối đa {offer.perBuyerLimit}/người ·{' '}
              {rotationLabels[offer.rotation ?? 'once']}
              {offer.eventId ? ` · ${eventLabels[offer.eventId]}` : ''}
            </p>
            {canBuy && (
              <button
                type="button"
                className={button}
                disabled={busy || !available || offer.unitPrice > walletBalance}
                onClick={() => {
                  setChoice(offer);
                  setQuantity(1);
                  setGiftMode(false);
                }}
              >
                Xem giá ưu đãi
              </button>
            )}
            {canGift && (
              <button
                type="button"
                className={button}
                disabled={
                  busy ||
                  !available ||
                  offer.unitPrice > walletBalance ||
                  (offer.bundleLines ?? [{ itemId: offer.itemId }]).some(({ itemId }) => {
                    const definition = catalog.find((row) => row.id === itemId);
                    return !definition || definition.category === 'avatar_style';
                  })
                }
                onClick={() => {
                  setChoice(offer);
                  setQuantity(1);
                  setGiftMode(true);
                }}
              >
                Mua làm quà
              </button>
            )}
            {canAdmin && offer.active && time < offer.endsAt && (
              <button type="button" className={button} disabled={busy} onClick={() => edit(offer)}>
                Sửa ưu đãi
              </button>
            )}
            {canAdmin && offer.active && (
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void close(offer.id, offer.revision).finally(() => setBusy(false));
                }}
              >
                Đóng ưu đãi
              </button>
            )}
          </div>
        );
      })}
      {choice && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-sm text-slate-800">
          <p className="font-semibold">
            {bundleLabel(choice) ?? catalog.find((item) => item.id === choice.itemId)?.nameVi} ·{' '}
            {choice.unitPrice.toLocaleString('vi-VN')} OC/{choice.bundleLines ? 'gói' : 'món'}
          </p>
          <label className="block text-xs font-semibold">
            Số lượng
            <input
              className={field}
              type="number"
              value={quantity}
              min={1}
              max={Math.max(1, limit)}
              onChange={(event) => setQuantity(Number(event.target.value))}
            />
          </label>
          <p className="text-xs text-slate-700">
            Tổng: <strong>{(quantity * choice.unitPrice).toLocaleString('vi-VN')} OC</strong> · Số dư hiện tại:{' '}
            <strong>{walletBalance.toLocaleString('vi-VN')} OC</strong> · Còn lại dự kiến:{' '}
            <strong>{Math.max(0, walletBalance - quantity * choice.unitPrice).toLocaleString('vi-VN')} OC</strong>
          </p>
          {giftMode && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold">
                Tên đăng nhập người nhận
                <input
                  className={field}
                  maxLength={80}
                  required
                  value={recipient}
                  onChange={(event) => setRecipient(event.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold">
                Ghi nhận riêng
                <select
                  className={field}
                  value={recognition}
                  onChange={(event) => setRecognition(event.target.value as GiftRecognition | '')}
                >
                  <option value="">Không chọn</option>
                  {GIFT_RECOGNITION.map((key) => (
                    <option key={key} value={key}>
                      {GIFT_RECOGNITION_VI[key]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Lời nhắn riêng
                <textarea
                  className={field}
                  maxLength={ASSET_GIFT_MESSAGE_LIMIT}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold">
                Gói quà
                <select
                  className={field}
                  value={wrapping}
                  onChange={(event) => setWrapping(event.target.value as AssetGiftWrapping)}
                >
                  <option value="celebration">Lễ hội</option>
                  <option value="classic">Cổ điển</option>
                </select>
              </label>
              <p className="text-xs text-slate-600">
                Quà chờ trong hộp thư riêng. Nếu bị hủy, bị từ chối hoặc hết hạn, số xu đã trả được hoàn lại.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className={primaryButton}
              type="button"
              disabled={
                busy ||
                !Number.isInteger(quantity) ||
                quantity < 1 ||
                quantity > limit ||
                quantity * choice.unitPrice > walletBalance ||
                (giftMode && (!canGift || !/^[\w.-]{1,80}$/.test(recipient.trim())))
              }
              onClick={() => void buy()}
            >
              {giftMode ? 'Xác nhận gửi quà · ' : 'Xác nhận trả '}
              {(quantity * choice.unitPrice).toLocaleString('vi-VN')} OC
            </button>
            <button className={button} type="button" disabled={busy} onClick={() => setChoice(null)}>
              Hủy
            </button>
          </div>
        </div>
      )}
      {canAdmin && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Quản lý ưu đãi</summary>
          <form className="mt-2 space-y-2" onSubmit={(event) => void submit(event)}>
            {draft.edit && (
              <p className="text-xs">Đang sửa phiên bản {draft.edit.revision}. Các đơn đã mua giữ nguyên.</p>
            )}
            <label className="text-xs">
              Loại ưu đãi
              <select
                className={field}
                value={bundleLines.length ? 'bundle' : 'single'}
                onChange={(event) =>
                  setBundleLines(
                    event.target.value === 'bundle'
                      ? [
                          { itemId: draft.itemId, quantity: 1, unitPrice: draft.unitPrice },
                          { itemId: '', quantity: 1, unitPrice: 0 },
                        ]
                      : [],
                  )
                }
              >
                <option value="single">Một vật phẩm</option>
                <option value="bundle">Gói nhiều vật phẩm</option>
              </select>
            </label>
            {!bundleLines.length ? (
              <label className="text-xs">
                Vật phẩm
                <select
                  required
                  className={field}
                  value={draft.itemId}
                  onChange={(event) => setDraft({ ...draft, itemId: event.target.value })}
                >
                  <option value="">Chọn vật phẩm</option>
                  {purchasable.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nameVi}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <fieldset className="space-y-1">
                <legend className="text-xs">Thành phần của một gói</legend>
                {bundleLines.map((line, index) => {
                  const update = (patch: Partial<ShopOfferBundleLine>) =>
                    setBundleLines(bundleLines.map((current, i) => (i === index ? { ...current, ...patch } : current)));
                  return (
                    <div key={index} className="grid gap-1 sm:grid-cols-4">
                      <select
                        aria-label={`Vật phẩm ${index + 1}`}
                        required
                        className={field}
                        value={line.itemId}
                        onChange={(event) => update({ itemId: event.target.value, quantity: 1 })}
                      >
                        <option value="">Chọn vật phẩm</option>
                        {purchasable.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.nameVi}
                          </option>
                        ))}
                      </select>
                      <label className="text-xs">
                        Số lượng
                        <input
                          type="number"
                          required
                          min={1}
                          max={
                            purchasable.find((item) => item.id === line.itemId)?.consumable
                              ? MAX_SHOP_PURCHASE_QUANTITY
                              : 1
                          }
                          className={field}
                          value={line.quantity}
                          onChange={(event) => update({ quantity: Number(event.target.value) })}
                        />
                      </label>
                      <label className="text-xs">
                        Giá mỗi món
                        <input
                          type="number"
                          required
                          min={0}
                          max={SHOP_OFFER_MAX_PRICE}
                          className={field}
                          value={line.unitPrice}
                          onChange={(event) => update({ unitPrice: Number(event.target.value) })}
                        />
                      </label>
                      <button
                        type="button"
                        className={button}
                        disabled={bundleLines.length <= 2}
                        onClick={() => setBundleLines(bundleLines.filter((_, i) => i !== index))}
                      >
                        Bỏ dòng {index + 1}
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  className={button}
                  disabled={bundleLines.length >= SHOP_OFFER_MAX_BUNDLE_LINES}
                  onClick={() => setBundleLines([...bundleLines, { itemId: '', quantity: 1, unitPrice: 0 }])}
                >
                  Thêm vật phẩm
                </button>
                <p className="text-xs">Tổng giá một gói: {bundlePrice} OC</p>
              </fieldset>
            )}
            <label className="text-xs">
              Khu
              <select
                className={field}
                value={draft.section}
                onChange={(event) => setDraft({ ...draft, section: event.target.value as PublishShopOffer['section'] })}
              >
                {Object.entries(sections).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              Lịch mở
              <select
                className={field}
                value={draft.rotation ?? 'once'}
                onChange={(event) =>
                  setDraft({ ...draft, rotation: event.target.value as NonNullable<PublishShopOffer['rotation']> })
                }
              >
                {SHOP_ROTATIONS.map((mode) => (
                  <option key={mode} value={mode}>
                    {rotationLabels[mode]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              Chỉ mở trong sự kiện
              <select
                className={field}
                value={draft.eventId ?? ''}
                onChange={(event) =>
                  setDraft({ ...draft, eventId: (event.target.value || null) as PublishShopOffer['eventId'] })
                }
              >
                <option value="">Không giới hạn sự kiện</option>
                {SHOP_OFFER_EVENTS.map((event) => (
                  <option key={event} value={event}>
                    {eventLabels[event]}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-2 md:grid-cols-3">
              {(
                [
                  ['unitPrice', 'Giá OC', 0, SHOP_OFFER_MAX_PRICE],
                  ['stockLimit', 'Tổng số hàng', 1, SHOP_OFFER_MAX_STOCK],
                  ['perBuyerLimit', 'Số lượng mỗi người', 1, SHOP_OFFER_MAX_STOCK],
                  ['startsInMinutes', 'Mở sau (phút)', 0, SHOP_OFFER_MAX_DURATION_MINUTES],
                  ['lastsMinutes', 'Thời lượng (phút)', 1, SHOP_OFFER_MAX_DURATION_MINUTES],
                ] as const
              )
                .filter(
                  ([key]) =>
                    (key !== 'unitPrice' || !bundleLines.length) &&
                    (key !== 'lastsMinutes' || draft.rotation !== 'permanent'),
                )
                .map(([key, label, min, max]) => (
                  <label className="text-xs" key={key}>
                    {label}
                    <input
                      className={field}
                      type="number"
                      min={min}
                      max={max}
                      value={draft[key]}
                      onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })}
                    />
                  </label>
                ))}
            </div>
            <button
              className={button}
              type="submit"
              disabled={busy || (bundleLines.length ? !bundleReady : !draft.itemId)}
            >
              {draft.edit ? 'Lưu phiên bản mới' : 'Xác nhận công bố'}
            </button>
            {draft.edit && (
              <button type="button" className={button} disabled={busy} onClick={resetDraft}>
                Hủy sửa
              </button>
            )}
          </form>
        </details>
      )}
    </section>
  );
}
