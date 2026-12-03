// Сторінка товару (/tovar/<slug>): вибір розміру, кількість, «В кошик» / «Передзамовити»,
// галерея, акордеони на телефоні, липка нижня панель і «+» у міні-картках. Специфікація — docs/product.md.
// Без JavaScript усе важливе вже в HTML: перший розмір вибраний, ціни видно на всіх кнопках,
// фото гортаються прокруткою, розділи «Опис / Догляд / Доставка» відкриті.
import { addToCart, getCart, inCart, removeFromCart } from './cart';

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const desktop = matchMedia('(min-width: 900px)');

/** Перезапустити CSS-анімацію (клас на мить знімається й ставиться знову). */
function replay(el: Element, cls: string) {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

export function initProduct() {
  const root = $('[data-product]');
  if (!root) return;
  const slug = root.dataset.product!;
  const preorder = root.hasAttribute('data-preorder');

  initBuy(root, slug, preorder);
  initGallery();
  initAccordions();
  initQuick();
}

/* ───── Розмір, кількість, кошик ───── */

function initBuy(root: HTMLElement, slug: string, preorder: boolean) {
  const sizes = $$<HTMLButtonElement>('[data-size-id]', root);
  const priceBox = $('[data-price-box]', root);
  const priceEl = $('[data-price]', root);
  const priceSize = $('[data-price-size]', root);
  const per = $('[data-per]', root);
  const lows = $$('[data-low]', root); // у першому рядку (комп'ютер) і під описом (телефон)
  const lowNs = $$('[data-low-n]', root);
  const priceShort = $('[data-price-short]', root);
  const tracked = root.hasAttribute('data-stock-tracked');
  const qtyEl = $('[data-qty]', root)!;
  const minus = $<HTMLButtonElement>('[data-qty-minus]', root)!;
  const plus = $<HTMLButtonElement>('[data-qty-plus]', root)!;
  const add = $<HTMLButtonElement>('[data-add]', root)!;
  const addLabel = $('[data-add-label]', root)!;
  const added = $('[data-added]', root)!;
  const cartHref = root.dataset.cartHref || '#';
  const bar = $('[data-bar]');
  const barSize = $('[data-bar-size]');
  const barPrice = $('[data-bar-price]');
  const barAdd = $<HTMLButtonElement>('[data-bar-add]');

  const LOW = 5; // LOW_STOCK_THRESHOLD (packages/shared/src/plant-format.ts)
  let current = sizes.find((b) => b.getAttribute('aria-pressed') === 'true') ?? sizes[0];
  let qty = 1;

  const info = (b = current) => ({
    id: b ? Number(b.dataset.sizeId) : null,
    name: b?.dataset.sizeName ?? '',
    full: b?.dataset.sizeFull ?? '',
    price: b?.dataset.sizePrice ? Number(b.dataset.sizePrice) : null,
    stock: b ? Number(b.dataset.sizeStock) : 0,
    per: b?.dataset.sizePer ?? '',
  });
  /**
   * Скільки ще можна додати: залишок мінус те, що вже в кошику.
   * Передзамовлення або залишки не ведуть (у всіх розмірів 0) — до 99.
   */
  const room = () => {
    const s = info();
    if (preorder || !tracked) return 99;
    const have = getCart().find((i) => i.slug === slug && i.sizeId === s.id)?.qty ?? 0;
    return Math.max(0, s.stock - have);
  };

  const renderQty = () => {
    const max = room();
    if (qty > Math.max(1, max)) qty = Math.max(1, max);
    qtyEl.textContent = String(qty);
    minus.disabled = qty <= 1;
    plus.disabled = qty >= max;
    const s = info();
    const soldOut = !preorder && max <= 0;
    add.disabled = soldOut;
    if (preorder) addLabel.textContent = 'Передзамовити';
    else if (soldOut) addLabel.textContent = s.stock > 0 ? 'Уже в кошику весь залишок' : 'Немає в наявності';
    // Комп'ютер: сума на кнопці — лише коли кількість > 1 (ціна й так поруч). Телефон — як раніше, завжди.
    else if (s.price != null && (qty > 1 || !desktop.matches)) addLabel.textContent = `В кошик · ${s.price * qty} грн`;
    else addLabel.textContent = 'В кошик';
  };

  const renderAdded = () => {
    const s = info();
    const item = getCart().find((i) => i.slug === slug && i.sizeId === s.id);
    if (!item) {
      added.replaceChildren();
      return;
    }
    const text = `${preorder ? 'Заброньовано' : 'У кошику'}: ${item.qty} шт.${s.name ? ` · ${s.name}` : ''}`;
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '✓';
    const span = document.createElement('span');
    span.textContent = text;
    const link = document.createElement('a');
    link.href = cartHref;
    link.textContent = 'До кошика →';
    added.replaceChildren(icon, span, link);
  };

  const renderSize = (animate: boolean) => {
    const s = info();
    sizes.forEach((b) => b.setAttribute('aria-pressed', String(b === current)));
    if (priceEl) {
      priceEl.textContent = s.price != null ? `${s.price} грн` : 'Ціна навесні';
      priceEl.classList.toggle('pr-price__sum--none', s.price == null);
    }
    if (priceSize) priceSize.textContent = s.full;
    if (per) {
      per.textContent = s.per;
      per.hidden = s.price == null;
    }
    const showLow = tracked && s.stock > 0 && s.stock <= LOW;
    lows.forEach((el) => (el.hidden = !showLow));
    lowNs.forEach((el) => (el.textContent = String(s.stock)));
    if (priceShort) priceShort.textContent = s.price != null ? `${s.name} · ${s.per}` : s.name;
    if (barSize) barSize.textContent = s.name;
    if (barPrice) barPrice.textContent = s.price != null ? `${s.price} грн` : 'Ціна навесні';
    if (animate && priceBox && !reduced()) replay(priceBox, 'is-change');
    qty = 1;
    renderQty();
    renderAdded();
  };

  sizes.forEach((b) =>
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-disabled') === 'true' || b === current) return;
      current = b;
      renderSize(true);
    }),
  );
  minus.addEventListener('click', () => {
    qty = Math.max(1, qty - 1);
    renderQty();
  });
  plus.addEventListener('click', () => {
    qty = Math.min(room(), qty + 1);
    renderQty();
  });

  let doneTimer = 0;
  const doAdd = () => {
    const s = info();
    const n = Math.min(qty, room());
    if (n <= 0) return;
    addToCart({ slug, sizeId: s.id, preorder }, n);
    // «✓» на кнопці коротко пульсує, потім повертається підпис
    add.classList.add('is-done');
    clearTimeout(doneTimer);
    doneTimer = window.setTimeout(() => add.classList.remove('is-done'), 1200);
    qty = 1;
    renderQty();
    renderAdded();
  };
  add.addEventListener('click', doAdd);
  document.addEventListener('cart:change', () => {
    renderQty();
    renderAdded();
  });
  desktop.addEventListener('change', renderQty);

  // Липка панель на телефоні: показуємо, коли основної кнопки не видно на екрані
  if (bar && barAdd && 'IntersectionObserver' in window) {
    barAdd.addEventListener('click', () => {
      if (add.disabled) {
        add.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
        return;
      }
      doAdd();
    });
    bar.hidden = false;
    let visible = true;
    const sync = () => bar.classList.toggle('is-shown', !visible && !desktop.matches);
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    }).observe(add);
    desktop.addEventListener('change', sync);
  }

  renderSize(false);
}

/* ───── Галерея ───── */

function initGallery() {
  const g = $('[data-gallery]');
  const track = g && $('[data-track]', g);
  if (!g || !track) return;
  const slides = $$('[data-slide]', track);
  if (slides.length < 2) return;
  const dots = $$('[data-dot]', g);
  const thumbs = $$<HTMLButtonElement>('[data-thumb]', g);
  const counter = $('[data-counter]', g);
  const prev = $<HTMLButtonElement>('[data-prev]', g);
  const next = $<HTMLButtonElement>('[data-next]', g);
  let index = 0;

  const mark = (i: number) => {
    index = i;
    slides.forEach((s, k) => s.classList.toggle('is-active', k === i));
    dots.forEach((d, k) => d.classList.toggle('is-active', k === i));
    thumbs.forEach((t, k) => (k === i ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current')));
    if (counter) counter.textContent = String(i + 1);
  };

  const go = (i: number) => {
    const n = (i + slides.length) % slides.length;
    if (desktop.matches) mark(n);
    else track.scrollTo({ left: n * track.clientWidth, behavior: reduced() ? 'auto' : 'smooth' });
  };

  // Комп'ютер — проявлення; телефон — прокрутка пальцем зі «зачепленням» (scroll-snap).
  const mode = () => {
    g.classList.toggle('is-fade', desktop.matches);
    if (!desktop.matches) track.scrollLeft = index * track.clientWidth;
  };
  mode();
  desktop.addEventListener('change', mode);
  if (prev) prev.hidden = false;
  if (next) next.hidden = false;

  prev?.addEventListener('click', () => go(index - 1));
  next?.addEventListener('click', () => go(index + 1));
  thumbs.forEach((t, i) => t.addEventListener('click', () => go(i)));
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') go(index - 1);
    else if (e.key === 'ArrowRight') go(index + 1);
    else return;
    e.preventDefault();
  });

  // На телефоні активну крапку рахуємо з прокрутки
  let raf = 0;
  track.addEventListener(
    'scroll',
    () => {
      if (desktop.matches) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => mark(Math.round(track.scrollLeft / Math.max(1, track.clientWidth))));
    },
    { passive: true },
  );
}

/* ───── Акордеони «Опис / Догляд / Доставка й оплата» ───── */

function initAccordions() {
  const items = $$<HTMLDetailsElement>('[data-acc]');
  if (!items.length) return;
  // У HTML усі відкриті (текст видно без JavaScript і для Google). На телефоні — відкритий лише перший.
  const apply = () => {
    if (desktop.matches) items.forEach((d) => (d.open = true));
    else items.forEach((d, i) => (d.open = i === 0));
  };
  apply();
  desktop.addEventListener('change', apply);
  // На комп'ютері це звичайні розділи — заголовок не згортає вміст.
  items.forEach((d) =>
    d.querySelector('summary')?.addEventListener('click', (e) => {
      if (desktop.matches) e.preventDefault();
    }),
  );
}

/* ───── «+» у міні-картках ───── */

function initQuick() {
  const btns = $$<HTMLButtonElement>('[data-quick]');
  if (!btns.length) return;
  const render = (b: HTMLButtonElement, on: boolean) => {
    b.classList.toggle('is-in', on);
    const name = b.dataset.name ?? '';
    b.setAttribute('aria-label', on ? `${b.dataset.preorder != null ? 'Заброньовано' : 'У кошику'}: ${name}. Прибрати` : `${b.dataset.verb}: ${name}`);
  };
  const sync = () => {
    const items = getCart();
    btns.forEach((b) => render(b, inCart(b.dataset.quick!, items)));
  };
  btns.forEach((b) =>
    b.addEventListener('click', () => {
      const s = b.dataset.quick!;
      if (inCart(s)) removeFromCart(s);
      else {
        addToCart({ slug: s, sizeId: b.dataset.size ? Number(b.dataset.size) : null, preorder: b.dataset.preorder != null });
        replay(b, 'is-pop');
      }
    }),
  );
  document.addEventListener('cart:change', sync);
  sync();
}
