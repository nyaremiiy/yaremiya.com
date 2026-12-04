// Кошик — у браузері відвідувача (localStorage, ключ `yaremiya:cart`).
// Запис: { slug, sizeId, qty, preorder } — slug товару, id розміру з CRM, кількість,
// true — передзамовлення (товар ще не в наявності, «Заброньовано»).
// Назви, ціни й наявність — з /data/cart-catalog.json (сторінки /koshyk і /oformlennia).

export interface CartItem {
  slug: string;
  sizeId: number | null;
  qty: number;
  preorder: boolean;
}

const KEY = 'yaremiya:cart';

export function getCart(): CartItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    // Старий формат (до 2026-12-02) — { slug, qty } без розміру.
    return raw
      .filter((i) => i && typeof i.slug === 'string')
      .map((i) => ({
        slug: i.slug,
        sizeId: typeof i.sizeId === 'number' ? i.sizeId : null,
        qty: Math.max(1, Number(i.qty) || 1),
        preorder: Boolean(i.preorder),
      }));
  } catch {
    return [];
  }
}

function save(items: CartItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* приватний режим або заблоковане сховище — просто не зберігаємо */
  }
  renderCount(items);
  document.dispatchEvent(new CustomEvent('cart:change'));
}

/** Скільки одиниць у кошику (для лічильника). */
export const cartCount = (items = getCart()) => items.reduce((n, i) => n + i.qty, 0);

/** Чи є товар у кошику (будь-який розмір). */
export const inCart = (slug: string, items = getCart()) => items.some((i) => i.slug === slug);

export function addToCart(item: Omit<CartItem, 'qty'>, qty = 1) {
  const items = getCart();
  const same = items.find((i) => i.slug === item.slug && i.sizeId === item.sizeId);
  if (same) same.qty += qty;
  else items.push({ ...item, qty });
  save(items);
}

/** Прибрати товар з кошика (усі розміри). */
export function removeFromCart(slug: string) {
  save(getCart().filter((i) => i.slug !== slug));
}

/** Прибрати один рядок (товар + розмір). */
export function removeLine(slug: string, sizeId: number | null) {
  save(getCart().filter((i) => !(i.slug === slug && i.sizeId === sizeId)));
}

/** Нова кількість рядка (≥ 1). */
export function setLineQty(slug: string, sizeId: number | null, qty: number) {
  const items = getCart();
  const line = items.find((i) => i.slug === slug && i.sizeId === sizeId);
  if (!line) return;
  line.qty = Math.max(1, Math.min(999, Math.round(qty)));
  save(items);
}

/** Очистити кошик (після оформлення замовлення). Інші вкладки дізнаються через подію `storage`. */
export function clearCart() {
  save([]);
}

function renderCount(items = getCart()) {
  const n = String(cartCount(items));
  document.querySelectorAll<HTMLElement>('[data-cart-count]').forEach((el) => {
    el.textContent = n;
  });
}

let started = false;
/** Лічильник у шапці + синхронізація між вкладками. Викликати на кожній сторінці. */
export function initCartCount() {
  renderCount();
  if (started) return;
  started = true;
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    renderCount();
    document.dispatchEvent(new CustomEvent('cart:change'));
  });
}
