import { useCommerceStore } from '../store/useCommerceStore';

export function ShopOrderHistory() {
  const orders = useCommerceStore((state) => state.recentShopOrders);
  if (orders.length === 0) return null;
  return (
    <section aria-label="Hóa đơn cửa hàng" className="space-y-2">
      <h3 className="text-sm font-semibold">Hóa đơn cửa hàng gần đây</h3>
      {orders.map((order) => (
        <details key={order.id} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <summary className="cursor-pointer">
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
