// Кошик + дані з /data/cart-catalog.json → рядки з назвами, цінами й підсумками.
// Спільне для сторінок кошика (/koshyk) і оформлення (/oformlennia). Специфікація — docs/cart-checkout.md.
import { getCart, removeLine, setLineQty, type CartItem } from './cart';
import type { CartCatalog } from '../pages/data/cart-catalog.json';

export type CatalogItem = CartCatalog[string];
export type CatalogSize = CatalogItem['sizes'][number];

export interface Line {
  slug: string;
  sizeId: number | null;
  qty: number;
  item: CatalogItem | null;
  size: CatalogSize | null;
  /** Передзамовлення — за даними сайту, а не з браузера. */
  preorder: boolean;
  /** Максимум у лічильнику (залишок, якщо залишки ведуть). */
  max: number;
  /** Товар зник (сховали в CRM), розміру вже немає або на складі 0 — у замовлення не йде. */
  unavailable: 'gone' | 'out' | null;
  unitPrice: number | null;
  sum: number | null;
}

export interface Totals {
  /** Звичайні рядки (не передзамовлення). */
  units: number;
  itemsTotal: number;
  /** Рядки передзамовлення. */
  preorderLines: number;
  /** Позицій у кошику (рядків, зокрема недоступних). */
  positions: number;
  /** Рядків, що підуть у замовлення. */
  orderable: number;
}

const MAX_QTY = 999;

let catalogPromise: Promise<CartCatalog> | null = null;
/** Дані для кошика. `no-cache` — після перезбирання сайту одразу свіжі ціни. */
export function loadCatalog(): Promise<CartCatalog> {
  catalogPromise ??= fetch('/data/cart-catalog.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });
  return catalogPromise;
}

/** Розмір для рядка без sizeId (старий кошик): найменший доступний. */
function pickSize(item: CatalogItem, sizeId: number | null): CatalogSize | null {
  if (sizeId === null) return item.sizes.find((s) => !item.tracked || s.stock > 0) ?? item.sizes[0] ?? null;
  return item.sizes.find((s) => s.id === sizeId) ?? null;
}

/**
 * Рядки кошика з даними каталогу. Кількість понад залишок зменшуємо одразу (і в localStorage);
 * повертаємо, що змінили, — щоб пояснити покупцеві.
 */
export function resolveLines(catalog: CartCatalog, cart: CartItem[] = getCart()): { lines: Line[]; adjusted: string[] } {
  const adjusted: string[] = [];
  const lines = cart.map((c): Line => {
    const item = catalog[c.slug] ?? null;
    const size = item ? pickSize(item, c.sizeId) : null;
    const preorder = item?.status === 'preorder';
    if (!item || !size) {
      return { slug: c.slug, sizeId: c.sizeId, qty: c.qty, item, size, preorder, max: c.qty, unavailable: 'gone', unitPrice: null, sum: null };
    }
    const tracked = item.tracked && !preorder;
    if (tracked && size.stock <= 0) {
      return { slug: c.slug, sizeId: c.sizeId, qty: c.qty, item, size, preorder, max: c.qty, unavailable: 'out', unitPrice: size.price, sum: null };
    }
    const max = tracked ? Math.min(size.stock, MAX_QTY) : MAX_QTY;
    let qty = c.qty;
    if (qty > max) {
      qty = max;
      setLineQty(c.slug, c.sizeId, qty);
      adjusted.push(stockNote(item.name, size.label, max));
    }
    return {
      slug: c.slug,
      sizeId: c.sizeId,
      qty,
      item,
      size,
      preorder,
      max,
      unavailable: null,
      unitPrice: size.price,
      sum: size.price !== null ? size.price * qty : null,
    };
  });
  return { lines, adjusted };
}

export function totals(lines: Line[]): Totals {
  const ok = lines.filter((l) => !l.unavailable);
  return {
    units: ok.filter((l) => !l.preorder).reduce((n, l) => n + l.qty, 0),
    itemsTotal: ok.reduce((n, l) => n + (l.sum ?? 0), 0),
    preorderLines: ok.filter((l) => l.preorder).length,
    positions: lines.length,
    orderable: ok.length,
  };
}

export { removeLine, setLineQty };

/* ───── Тексти ───── */

/** «1 440 грн» — нерозривні пробіли, в один рядок. */
export const uah = (n: number) => `${new Intl.NumberFormat('uk-UA').format(n).replace(/\s/g, ' ')} грн`;

export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
export const positionsText = (n: number) => `${n} ${plural(n, 'позиція', 'позиції', 'позицій')}`;

/** «Самшит вічнозелений, Горщик 3 л: залишилось 2 шт. — ми оновили кількість». */
export const stockNote = (name: string, label: string, available: number) =>
  available > 0
    ? `${name}, ${label}: залишилось ${available} шт. — ми оновили кількість`
    : `${name}, ${label}: закінчився — ми прибрали його з кошика`;

/** «Горщик 0,5 л · 90 грн / шт.» або «Касета · 6 рослин · Ціна навесні». */
export function lineMeta(l: Line): string {
  if (!l.item || !l.size) return '';
  const parts = [l.size.label];
  if (l.preorder) {
    if (l.size.height) parts.push(l.size.height);
    parts.push(l.size.price !== null ? `${uah(l.size.price)} / шт.` : 'Ціна навесні');
  } else if (l.size.price !== null) {
    const per = l.item.plant || l.size.unit === 'шт' ? ' / шт.' : '';
    parts.push(`${uah(l.size.price)}${per}`);
  }
  return parts.join(' · ');
}
