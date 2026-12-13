import { useEffect, useState, type FormEvent } from 'react';
import {
  ASSET_GIFT_MAX_LINES,
  ASSET_GIFT_MESSAGE_LIMIT,
  ASSET_GIFT_STATUSES,
  ASSET_TRADE_MAX_COINS,
  GIFT_RECOGNITION,
  GIFT_RECOGNITION_VI,
  type GiftRecognition,
  type AssetGiftDecision,
  type AssetGiftSelection,
  type AssetGiftSource,
  type AssetGiftStatus,
  type AssetGiftWrapping,
} from '../../../kernel/types/assetGift';
import type { InventoryAsset, ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { MAX_SHOP_PURCHASE_QUANTITY, type InventoryEntry } from '../../../kernel/types/inventory';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import {
  isGiftPastDue,
  selectGiftMailbox,
  type GiftMailboxDirection,
  type GiftMailboxFilter,
} from '../domain/giftMailbox';
import { useGiftsStore } from '../store/useGiftsStore';

const states: Record<AssetGiftStatus, string> = {
  pending: 'Chờ nhận',
  claimed: 'Đã nhận',
  cancelled: 'Đã hủy',
  declined: 'Đã từ chối',
  expired: 'Đã quá hạn, đã hoàn',
};
const inputClass = `mt-1 min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 ${FOCUS_RING}`;
const control = `min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`;
const activeControl = `min-h-9 rounded-lg border border-[#223042] bg-[#223042] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`;

export function GiftCenter({
  actorId,
  canSend,
  canManage,
  canBuy,
  walletBalance,
  catalog,
  inventory,
  inventoryAssets,
  protectedIds,
  refresh,
  listEmployees,
  shopGift,
  inventoryGift,
  businessNow,
  reservations,
}: {
  actorId?: string;
  canSend: boolean;
  canManage: boolean;
  canBuy: boolean;
  walletBalance: number;
  catalog: readonly ItemDefinition[];
  inventory: readonly InventoryEntry[];
  inventoryAssets: readonly InventoryAsset[];
  protectedIds: readonly string[];
  refresh: () => Promise<void>;
  listEmployees?: () => Promise<readonly { id: string; displayName: string }[]>;
  shopGift?: { itemId: string; quantity: number };
  inventoryGift?: AssetGiftSelection;
  businessNow: () => number;
  reservations: ReadonlyMap<string, number>;
}) {
  const draftRecipient = useGiftsStore((state) => state.draftGiftRecipient);
  const setDraftRecipient = useGiftsStore((state) => state.setDraftGiftRecipient);
  const [directory, setDirectory] = useState<readonly { id: string; displayName: string }[]>([]);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const gifts = useGiftsStore((state) => state.assetGifts);
  const accepts = useGiftsStore((state) => state.acceptsAssetGifts);
  const send = useGiftsStore((state) => state.sendAssetGift);
  const thank = useGiftsStore((state) => state.thankAssetGift);
  const settle = useGiftsStore((state) => state.settleAssetGift);
  const changePreference = useGiftsStore((state) => state.setAcceptsAssetGifts);
  const [composing, setComposing] = useState(Boolean(shopGift || inventoryGift || draftRecipient));
  const [direction, setDirection] = useState<GiftMailboxDirection>('inbox');
  const [statusFilter, setStatusFilter] = useState<GiftMailboxFilter>('all');
  const [source, setSource] = useState<AssetGiftSource>(shopGift ? 'shop' : 'inventory');
  const [trade, setTrade] = useState(false);
  const [wantId, setWantId] = useState('');
  const [wantQty, setWantQty] = useState(1);
  const [wantAssetId, setWantAssetId] = useState('');
  const [wantLevel, setWantLevel] = useState(0);
  const [offerCoins, setOfferCoins] = useState(0);
  const [requestCoins, setRequestCoins] = useState(0);
  const [recognition, setRecognition] = useState<GiftRecognition | ''>('');
  const [wrapping, setWrapping] = useState<AssetGiftWrapping>('classic');
  const [recipient, setRecipient] = useState('');
  const [message, setMessage] = useState('');
  const [selection, setSelection] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [lines, setLines] = useState<Record<string, AssetGiftSelection>>(() => {
    if (shopGift) return { [shopGift.itemId]: shopGift };
    return inventoryGift ? { [inventoryGift.instance?.assetId ?? inventoryGift.itemId]: inventoryGift } : {};
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openedGift, setOpenedGift] = useState<{ id: string; sender: string; items: string } | null>(null);
  const [confirmTradeId, setConfirmTradeId] = useState<string | null>(null);
  useEffect(() => {
    void refresh().catch(() => setError('Không thể làm mới hộp quà.'));
  }, [refresh]);

  const owned = (id: string) => inventory.find((entry) => entry.itemId === id)?.quantity ?? 0;
  const canTransfer = (item: ItemDefinition) => (trade ? item.capabilities.trade : item.capabilities.gift);
  const available = catalog.filter(
    (item) =>
      canTransfer(item) &&
      (source === 'shop'
        ? item.capabilities.shop
        : item.consumable && owned(item.id) > 0 && !protectedIds.includes(item.id)),
  );
  const instances =
    source === 'inventory'
      ? inventoryAssets.filter(
          (asset) =>
            asset.kind === 'instance' &&
            !protectedIds.includes(asset.itemId) &&
            !reservations.has(asset.assetId) &&
            catalog.some((item) => item.id === asset.itemId && canTransfer(item)),
        )
      : [];
  const instance = selection.startsWith('instance:')
    ? instances.find((asset) => asset.assetId === selection.slice(9))
    : undefined;
  const itemId = instance?.itemId ?? (selection.startsWith('stack:') ? selection.slice(6) : '');
  const max =
    instance || (source === 'shop' && !available.find((item) => item.id === itemId)?.consumable)
      ? 1
      : source === 'shop'
        ? MAX_SHOP_PURCHASE_QUANTITY
        : Math.min(MAX_SHOP_PURCHASE_QUANTITY, owned(itemId));
  const linesToSend = Object.values(lines);
  const wantsInstance = Boolean(wantId && !catalog.find((item) => item.id === wantId)?.consumable);
  const price = (id: string) => catalog.find((item) => item.id === id)?.price ?? 0;
  const name = (id: string) => catalog.find((item) => item.id === id)?.nameVi ?? id;
  const total = linesToSend.reduce((sum, line) => sum + line.quantity * price(line.itemId), 0);
  const eligible =
    !busy &&
    itemId &&
    Number.isInteger(quantity) &&
    quantity >= 1 &&
    (lines[itemId]?.quantity ?? 0) + quantity <= max &&
    (lines[itemId] || linesToSend.length < ASSET_GIFT_MAX_LINES);
  const addLine = () => {
    if (!eligible) return;
    setLines((previous) => ({
      ...previous,
      [itemId]: {
        itemId,
        quantity: (previous[itemId]?.quantity ?? 0) + quantity,
        ...(instance ? { instance: { assetId: instance.assetId, expectedLevel: instance.enhancement } } : {}),
      },
    }));
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (
      busy ||
      (!draftRecipient && !recipient.trim()) ||
      !linesToSend.length ||
      !canSend ||
      (source === 'shop' && (!canBuy || total > walletBalance))
    )
      return;
    if (
      trade &&
      (!wantId ||
        (wantsInstance && (!wantAssetId.trim() || !Number.isInteger(wantLevel) || wantLevel < 0 || wantLevel > 100)) ||
        !Number.isSafeInteger(wantQty) ||
        wantQty < 1 ||
        wantQty > MAX_SHOP_PURCHASE_QUANTITY ||
        ![offerCoins, requestCoins].every(
          (amount) => Number.isSafeInteger(amount) && amount >= 0 && amount <= ASSET_TRADE_MAX_COINS,
        ) ||
        offerCoins > walletBalance)
    )
      return;
    setBusy(true);
    try {
      if (
        await send({
          ...(draftRecipient ? { recipientId: draftRecipient.id } : { recipientUsername: recipient }),
          source,
          wrapping,
          message,
          lines:
            source === 'shop'
              ? linesToSend.map((line) => ({ ...line, expectedUnitPrice: price(line.itemId) }))
              : linesToSend,
          ...(!trade && recognition ? { recognition } : {}),
          ...(trade
            ? {
                trade: {
                  requested: [
                    {
                      itemId: wantId,
                      quantity: wantsInstance ? 1 : wantQty,
                      ...(wantsInstance ? { instance: { assetId: wantAssetId.trim(), expectedLevel: wantLevel } } : {}),
                    },
                  ],
                  offerCoins,
                  requestCoins,
                },
              }
            : {}),
        })
      ) {
        setLines({});
        setMessage('');
        setRecognition('');
        setDraftRecipient(null);
        setRecipient('');
        setDirection('outbox');
        setComposing(false);
        setStatusFilter('all');
      }
    } finally {
      setBusy(false);
    }
  };
  const act = async (id: string, action: AssetGiftDecision) => {
    if (busy || !canManage) return;
    setBusy(true);
    try {
      const gift = gifts.find((entry) => entry.id === id);
      if (await settle(id, action)) {
        setConfirmTradeId(null);
        if (action === 'claim' && gift && !gift.trade) {
          setOpenedGift({
            id,
            sender: gift.sender.displayName,
            items: gift.lines.map((line) => `${line.quantity} × ${line.nameVi}`).join(', '),
          });
        }
      }
    } finally {
      setBusy(false);
    }
  };
  const switchMailbox = (nextDirection: GiftMailboxDirection) => {
    if (direction === nextDirection) return;
    setDirection(nextDirection);
    setStatusFilter('all');
    setConfirmTradeId(null);
  };
  const mailboxNow = businessNow();
  const { empty, visibleGifts } = selectGiftMailbox(gifts, actorId, direction, statusFilter, mailboxNow);
  return (
    <div className="space-y-4">
      {canSend && (
        <div role="group" aria-label="Công cụ hộp quà" className="flex flex-wrap gap-2">
          <button
            type="button"
            className={composing ? control : activeControl}
            aria-pressed={!composing}
            onClick={() => setComposing(false)}
          >
            Hộp thư quà
          </button>
          <button
            type="button"
            className={composing ? activeControl : control}
            aria-pressed={composing}
            onClick={() => setComposing(true)}
          >
            Soạn quà hoặc trao đổi
          </button>
        </div>
      )}
      <div hidden={composing} className="space-y-4">
        <header className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={direction === 'inbox'}
            className={direction === 'inbox' ? activeControl : control}
            onClick={() => switchMailbox('inbox')}
          >
            Quà nhận
          </button>
          <button
            type="button"
            aria-pressed={direction === 'outbox'}
            className={direction === 'outbox' ? activeControl : control}
            onClick={() => switchMailbox('outbox')}
          >
            Quà gửi
          </button>
          <button
            type="button"
            className={control}
            onClick={() => {
              setError('');
              void refresh().catch(() => setError('Không thể làm mới hộp quà.'));
            }}
          >
            Làm mới
          </button>
          {canManage && (
            <label className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#223042]"
                checked={accepts}
                disabled={busy}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setBusy(true);
                  void changePreference(checked).finally(() => setBusy(false));
                }}
              />{' '}
              Cho phép nhận quà
            </label>
          )}
        </header>
        <label className="block w-full text-xs font-semibold text-slate-700 sm:max-w-xs">
          Lọc theo trạng thái
          <select
            className={inputClass}
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.currentTarget.value as GiftMailboxFilter);
              setConfirmTradeId(null);
            }}
          >
            <option value="all">Tất cả trạng thái</option>
            {ASSET_GIFT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status === 'expired' ? 'Đã quá hạn' : states[status]}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p
            role="status"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900"
          >
            {error}
          </p>
        )}
        {openedGift && (
          <aside
            key={openedGift.id}
            aria-live="polite"
            className="space-y-1.5 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950"
          >
            <p className="font-semibold">Đã nhận quà của {openedGift.sender}</p>
            <p className="text-xs">{openedGift.items} đã vào kho.</p>
            <button type="button" className={control} onClick={() => setOpenedGift(null)}>
              Đóng
            </button>
          </aside>
        )}
        {visibleGifts.length === 0 ? (
          <div
            role="status"
            className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-600"
          >
            {!empty
              ? 'Không có quà hoặc đề nghị trao đổi nào khớp với bộ lọc.'
              : direction === 'inbox'
                ? 'Hộp thư quà nhận đang trống. Khi đồng nghiệp gửi quà hoặc đề nghị trao đổi, thông báo sẽ xuất hiện tại đây.'
                : 'Bạn chưa gửi món quà hoặc đề nghị trao đổi nào.'}
          </div>
        ) : (
          <ul className="space-y-2">
            {visibleGifts.map((gift) => {
              const expiredPending = isGiftPastDue(gift, mailboxNow);
              const reviewingTrade = confirmTradeId === gift.id && Boolean(gift.trade);
              return (
                <li key={gift.id} className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-sm">
                  <p className="font-semibold text-slate-900">
                    {direction === 'inbox' ? gift.sender.displayName : gift.recipient.displayName} ·{' '}
                    <span className="text-slate-600">
                      {expiredPending ? 'Đã quá hạn, có thể hoàn lại' : states[gift.status]}
                    </span>
                  </p>
                  <p className="text-xs text-slate-700">
                    {gift.lines
                      .map(
                        (line) =>
                          `${line.quantity} × ${line.nameVi}${line.heldAsset ? ` +${line.heldAsset.enhancement}` : ''}`,
                      )
                      .join(', ')}{' '}
                    · {gift.wrapping === 'celebration' ? 'Gói lễ hội' : 'Gói cổ điển'}
                  </p>
                  {gift.shopOffer && (
                    <p className="text-xs text-slate-600">
                      Quà ưu đãi · {gift.shopOffer.units} gói · đã trả {gift.totalPaid} OC
                    </p>
                  )}
                  {gift.campaignId && <p className="text-xs text-slate-600">Chiến dịch: {gift.campaignId}</p>}
                  {gift.recognition && (
                    <p className="text-xs text-slate-700">Ghi nhận riêng: {GIFT_RECOGNITION_VI[gift.recognition]}</p>
                  )}
                  {gift.thankedAt != null && <p className="text-xs text-emerald-700">Người nhận đã gửi lời cảm ơn.</p>}
                  {direction === 'inbox' &&
                    canManage &&
                    !gift.trade &&
                    gift.status === 'claimed' &&
                    gift.thankedAt == null && (
                      <button
                        type="button"
                        className={control}
                        disabled={busy}
                        onClick={() => {
                          setBusy(true);
                          void thank(gift.id).finally(() => setBusy(false));
                        }}
                      >
                        Cảm ơn người gửi
                      </button>
                    )}
                  {gift.trade && (
                    <p className="text-xs text-slate-700">
                      Trao đổi: người nhận gửi{' '}
                      {gift.trade.requested
                        .map(
                          (line) =>
                            `${line.quantity} × ${line.nameVi}${line.instance ? ` +${line.instance.expectedLevel} · ${line.instance.assetId.slice(-8)}` : ''}`,
                        )
                        .join(', ')}{' '}
                      + {gift.trade.requestCoins} OC; người gửi thêm {gift.trade.offerCoins} OC.
                    </p>
                  )}
                  {gift.message && (
                    <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                      {gift.message}
                    </p>
                  )}
                  <p className="text-xs text-slate-500">Hạn nhận: {new Date(gift.expiresAt).toLocaleString('vi-VN')}</p>
                  {gift.status === 'pending' && canManage && (
                    <div className="space-y-2 pt-1">
                      {reviewingTrade && gift.trade ? (
                        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/75 p-2.5 text-xs text-slate-800">
                          <p className="font-semibold text-slate-900">Xác nhận điều khoản trao đổi hai chiều</p>
                          <p>
                            <strong>Bạn nhận:</strong>{' '}
                            {gift.lines
                              .map(
                                (line) =>
                                  `${line.quantity} × ${line.nameVi}${line.heldAsset ? ` +${line.heldAsset.enhancement}` : ''}`,
                              )
                              .join(', ')}
                            {gift.trade.offerCoins > 0 ? ` + ${gift.trade.offerCoins.toLocaleString('vi-VN')} OC` : ''}
                          </p>
                          <p>
                            <strong>Bạn gửi:</strong>{' '}
                            {gift.trade.requested
                              .map(
                                (line) =>
                                  `${line.quantity} × ${line.nameVi}${line.instance ? ` +${line.instance.expectedLevel} · ${line.instance.assetId.slice(-8)}` : ''}`,
                              )
                              .join(', ')}
                            {gift.trade.requestCoins > 0
                              ? ` + ${gift.trade.requestCoins.toLocaleString('vi-VN')} OC`
                              : ''}
                          </p>
                          <p className="text-slate-700">
                            Số dư hiện tại: <strong>{walletBalance.toLocaleString('vi-VN')} OC</strong> · Dự kiến sau
                            trao đổi:{' '}
                            <strong>
                              {Math.max(
                                0,
                                walletBalance - gift.trade.requestCoins + gift.trade.offerCoins,
                              ).toLocaleString('vi-VN')}{' '}
                              OC
                            </strong>
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              className={activeControl}
                              disabled={busy || walletBalance < gift.trade.requestCoins}
                              onClick={() => void act(gift.id, 'claim')}
                            >
                              {walletBalance < gift.trade.requestCoins ? 'Không đủ OC' : 'Đồng ý trao đổi'}
                            </button>
                            <button
                              type="button"
                              className={control}
                              disabled={busy}
                              onClick={() => setConfirmTradeId(null)}
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {expiredPending ? (
                            <button
                              type="button"
                              className={control}
                              disabled={busy}
                              onClick={() => void act(gift.id, 'reclaim-expired')}
                            >
                              Hoàn quà quá hạn
                            </button>
                          ) : direction === 'inbox' ? (
                            <>
                              <button
                                type="button"
                                className={activeControl}
                                disabled={busy}
                                onClick={() => {
                                  if (gift.trade) setConfirmTradeId(gift.id);
                                  else void act(gift.id, 'claim');
                                }}
                              >
                                {gift.trade ? 'Xem & xác nhận trao đổi' : 'Nhận quà'}
                              </button>
                              <button
                                type="button"
                                className={control}
                                disabled={busy}
                                onClick={() => void act(gift.id, 'decline')}
                              >
                                Từ chối
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className={control}
                              disabled={busy}
                              onClick={() => void act(gift.id, 'cancel')}
                            >
                              Hủy và hoàn lại
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {composing && error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      {canSend && composing && (
        <form
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
          onSubmit={(event) => void submit(event)}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Gửi quà hoặc đề nghị trao đổi</h3>
            <label className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#223042]"
                checked={trade}
                onChange={(event) => {
                  setTrade(event.target.checked);
                  setSource('inventory');
                  setLines({});
                  setSelection('');
                }}
              />{' '}
              Trao đổi hai chiều
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {draftRecipient ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                <span>
                  Người nhận: <strong>{draftRecipient.displayName}</strong>
                </span>
                <button type="button" className={control} onClick={() => setDraftRecipient(null)}>
                  Đổi người nhận
                </button>
              </div>
            ) : (
              <label className="block text-xs font-semibold text-slate-700">
                Tên đăng nhập người nhận
                <input
                  className={inputClass}
                  value={recipient}
                  maxLength={80}
                  required
                  onChange={(event) => setRecipient(event.target.value)}
                />
              </label>
            )}
            {listEmployees &&
              !draftRecipient &&
              (directoryOpen ? (
                <label className="block text-xs font-semibold text-slate-700">
                  Danh bạ đồng nghiệp
                  <select
                    className={inputClass}
                    value=""
                    onChange={(event) => {
                      const chosen = directory.find((employee) => employee.id === event.target.value);
                      if (chosen) {
                        setDraftRecipient(chosen);
                        setRecipient('');
                        setDirectoryOpen(false);
                      }
                    }}
                  >
                    <option value="">Chọn người nhận</option>
                    {directory
                      .filter((employee) => employee.id !== actorId)
                      .map((employee) => (
                        <option key={employee.id} value={employee.id}>
                          {employee.displayName}
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                <div className="flex items-end">
                  <button
                    type="button"
                    className={`${control} w-full sm:w-auto`}
                    onClick={() => {
                      void listEmployees()
                        .then((employees) => {
                          setDirectory(employees);
                          setDirectoryOpen(true);
                        })
                        .catch(() => setError('Chưa tải được danh bạ; có thể nhập tên đăng nhập.'));
                    }}
                  >
                    Chọn từ danh bạ
                  </button>
                </div>
              ))}
            <label className="block text-xs font-semibold text-slate-700">
              Nguồn quà
              <select
                className={inputClass}
                value={source}
                onChange={(event) => {
                  setSource(event.target.value as AssetGiftSource);
                  setLines({});
                  setSelection('');
                }}
              >
                <option value="inventory">Từ kho</option>
                {canBuy && !trade && <option value="shop">Mua từ cửa hàng</option>}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Vật phẩm
              <select
                className={inputClass}
                value={selection}
                onChange={(event) => {
                  setSelection(event.target.value);
                  setQuantity(1);
                }}
              >
                <option value="">Chọn vật phẩm</option>
                <optgroup label={source === 'shop' ? 'Vật phẩm cửa hàng' : 'Vật phẩm tiêu hao'}>
                  {available.map((item) => (
                    <option value={`stack:${item.id}`} key={item.id}>
                      {item.nameVi}
                    </option>
                  ))}
                </optgroup>
                {instances.length > 0 && (
                  <optgroup label="Vật phẩm theo bản thể">
                    {instances.map((asset) => (
                      <option key={asset.assetId} value={`instance:${asset.assetId}`}>
                        {name(asset.itemId)} +{asset.enhancement} · {asset.assetId.slice(-8)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Số lượng
              <input
                className={inputClass}
                type="number"
                min={1}
                max={Math.max(1, max)}
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Gói quà
              <select
                className={inputClass}
                value={wrapping}
                onChange={(event) => setWrapping(event.target.value as AssetGiftWrapping)}
              >
                <option value="classic">Cổ điển</option>
                <option value="celebration">Lễ hội</option>
              </select>
            </label>
            {!trade && (
              <label className="block text-xs font-semibold text-slate-700">
                Ghi nhận riêng
                <select
                  className={inputClass}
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
            )}
            <label className="block text-xs font-semibold text-slate-700">
              Lời nhắn
              <textarea
                className={inputClass}
                value={message}
                maxLength={ASSET_GIFT_MESSAGE_LIMIT}
                onChange={(event) => setMessage(event.target.value)}
              />
            </label>
          </div>
          {trade && (
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Vật phẩm muốn nhận
                <select
                  className={inputClass}
                  required
                  value={wantId}
                  onChange={(event) => {
                    setWantId(event.target.value);
                    setWantQty(1);
                    setWantLevel(0);
                    setWantAssetId('');
                  }}
                >
                  <option value="">Chọn vật phẩm được yêu cầu</option>
                  {catalog
                    .filter((item) => item.capabilities.trade)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nameVi}
                      </option>
                    ))}
                </select>
              </label>
              {wantsInstance ? (
                <>
                  <label className="block text-xs font-semibold text-slate-700">
                    Mã bản thể do người nhận chia sẻ
                    <input
                      className={inputClass}
                      required
                      maxLength={180}
                      value={wantAssetId}
                      onChange={(event) => setWantAssetId(event.target.value)}
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">
                    Cấp nâng cấp đã thống nhất
                    <input
                      className={inputClass}
                      type="number"
                      required
                      min={0}
                      max={100}
                      value={wantLevel}
                      onChange={(event) => setWantLevel(Number(event.target.value))}
                    />
                  </label>
                </>
              ) : (
                <label className="block text-xs font-semibold text-slate-700">
                  Số lượng muốn nhận
                  <input
                    className={inputClass}
                    type="number"
                    min={1}
                    max={MAX_SHOP_PURCHASE_QUANTITY}
                    value={wantQty}
                    onChange={(event) => setWantQty(Number(event.target.value))}
                  />
                </label>
              )}
              <label className="block text-xs font-semibold text-slate-700">
                Xu tôi gửi thêm
                <input
                  className={inputClass}
                  type="number"
                  min={0}
                  max={Math.min(ASSET_TRADE_MAX_COINS, walletBalance)}
                  value={offerCoins}
                  onChange={(event) => setOfferCoins(Number(event.target.value))}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Xu tôi muốn nhận
                <input
                  className={inputClass}
                  type="number"
                  min={0}
                  max={ASSET_TRADE_MAX_COINS}
                  value={requestCoins}
                  onChange={(event) => setRequestCoins(Number(event.target.value))}
                />
              </label>
            </div>
          )}
          {linesToSend.length > 0 && (
            <ul className="space-y-1.5">
              {linesToSend.map((line) => (
                <li
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm"
                  key={line.itemId}
                >
                  <span>
                    {line.quantity} × {name(line.itemId)}
                    {line.instance ? ` +${line.instance.expectedLevel}` : ''}
                  </span>
                  <button
                    type="button"
                    className={control}
                    disabled={busy}
                    onClick={() =>
                      setLines((previous) => {
                        const next = { ...previous };
                        delete next[line.itemId];
                        return next;
                      })
                    }
                  >
                    Bỏ
                  </button>
                </li>
              ))}
            </ul>
          )}
          {source === 'shop' && linesToSend.length > 0 && (
            <p className="text-xs text-slate-700">
              Tổng chi phí quà: <strong>{total.toLocaleString('vi-VN')} OC</strong> · Số dư hiện tại:{' '}
              <strong>{walletBalance.toLocaleString('vi-VN')} OC</strong> · Còn lại dự kiến:{' '}
              <strong>{Math.max(0, walletBalance - total).toLocaleString('vi-VN')} OC</strong>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" className={control} disabled={!eligible} onClick={addLine}>
              Thêm vào gói quà
            </button>
            <button
              className={activeControl}
              type="submit"
              disabled={busy || !linesToSend.length || (source === 'shop' && total > walletBalance)}
            >
              {busy
                ? 'Đang xử lý…'
                : source === 'shop'
                  ? `Mua và gửi · ${total.toLocaleString('vi-VN')} OC`
                  : trade
                    ? 'Xác nhận gửi đề nghị trao đổi'
                    : 'Xác nhận gửi'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
