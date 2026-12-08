import { CATALOG_ID_PATTERN } from '../../../kernel/types/catalogManagement';
import {
  MAX_SHOP_CART_LINES,
  MAX_SHOP_PURCHASE_QUANTITY,
  type QuotedShopCartLine,
} from '../../../kernel/types/inventory';
import { SHOP_OFFER_MAX_PRICE } from '../../../kernel/types/shopOffer';

export interface CartAttempt {
  key: string;
  lines: Required<QuotedShopCartLine>[];
}

export interface CartRecoveryScope {
  actorId: string;
  runtime: 'local' | 'cloudflare';
}

type CartRecoveryState = { status: 'empty' | 'blocked' } | { status: 'pending'; attempt: CartAttempt };

type SessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const operationKey = /^cart:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const storageKey = (scope: CartRecoveryScope) => `xbrain-office.cart-recovery:${scope.runtime}:${scope.actorId}`;

function parseAttempt(text: string): CartAttempt | null {
  if (text.length > 16_384) return null;
  const record = JSON.parse(text) as Partial<CartAttempt> | null;
  if (
    !record ||
    typeof record.key !== 'string' ||
    !operationKey.test(record.key) ||
    !Array.isArray(record.lines) ||
    record.lines.length < 1 ||
    record.lines.length > MAX_SHOP_CART_LINES
  )
    return null;
  const items = new Set<string>();
  const lines: Required<QuotedShopCartLine>[] = [];
  for (const line of record.lines) {
    if (
      !line ||
      typeof line.itemId !== 'string' ||
      !CATALOG_ID_PATTERN.test(line.itemId) ||
      items.has(line.itemId) ||
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > MAX_SHOP_PURCHASE_QUANTITY ||
      typeof line.expectedUnitPrice !== 'number' ||
      !Number.isInteger(line.expectedUnitPrice) ||
      line.expectedUnitPrice < 0 ||
      line.expectedUnitPrice > SHOP_OFFER_MAX_PRICE
    )
      return null;
    items.add(line.itemId);
    lines.push({ itemId: line.itemId, quantity: line.quantity, expectedUnitPrice: line.expectedUnitPrice });
  }
  return { key: record.key, lines };
}

// Browsers isolate sessionStorage by origin and tab; actor and runtime isolate
// transactions within an origin. No receipt is ever submitted automatically.
export function createCartRecovery(
  scope: CartRecoveryScope,
  storage: () => SessionStorage = () => window.sessionStorage,
) {
  const key = storageKey(scope);
  const read = (): CartRecoveryState => {
    try {
      const text = storage().getItem(key);
      if (text === null) return { status: 'empty' };
      const attempt = parseAttempt(text);
      return attempt ? { status: 'pending', attempt } : { status: 'blocked' };
    } catch {
      return { status: 'blocked' };
    }
  };
  return {
    read,
    begin(attempt: CartAttempt): boolean {
      if (read().status !== 'empty') return false;
      try {
        const text = JSON.stringify(attempt);
        if (!parseAttempt(text)) return false;
        storage().setItem(key, text);
        // Do not submit if storage claimed success without persisting the quote.
        return storage().getItem(key) === text;
      } catch {
        return false;
      }
    },
    complete(operationKey: string): CartRecoveryState {
      const current = read();
      if (current.status !== 'pending' || current.attempt.key !== operationKey) return current;
      try {
        storage().removeItem(key);
        return read();
      } catch {
        return current;
      }
    },
  };
}
