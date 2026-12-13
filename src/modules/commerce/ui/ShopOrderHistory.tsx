import type { ShopOrder } from '../../../kernel/types/inventory';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

export function ShopOrderHistory({ orders }: { orders: readonly ShopOrder[] }) {
  return (
    <section aria-label="Hóa đơn cửa hàng" className="space-y-2">
      <h3 className="text-base font-semibold text-office-ink">Hóa đơn cửa hàng</h3>
      {!orders.length && <p className="py-2 text-sm text-slate-600">Chưa có hóa đơn mua hàng.</p>}
      {orders.map((order) => (
        <details key={order.id} className="border-b border-office-border px-1 py-3 text-sm">
          <summary className={`cursor-pointer rounded-sm ${FOCUS_RING}`} data-shop-receipt={order.id}>
            {new Date(order.createdAt).toLocaleString('vi-VN')} · {order.total} OC
          </summary>
          <ul className="mt-2 space-y-1 pl-3 text-xs">
            {order.lines.map((line) => (
              <li key={line.itemId}>
                {line.quantity} × {line.nameVi} · {line.unitPrice} OC/món
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
