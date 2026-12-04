// Сторінка кошика (/koshyk). Специфікація — docs/cart-checkout.md.
// Рядки малюємо з <template> сторінки; дані — з /data/cart-catalog.json (ціни — завжди свіжі з сайту).
import { addToCart, getCart } from './cart';
import {
  lineMeta,
  loadCatalog,
  positionsText,
  plural,
  removeLine,
  resolveLines,
  setLineQty,
  totals,
  uah,
  type CatalogItem,
  type Line,
} from './cart-model';
import type { CartCatalog } from '../pages/data/cart-catalog.json';

const $ = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T>(sel)!;

export async function initCartPage() {
  const page = document.querySelector<HTMLElement>('[data-cart-page]');
  if (!page) return;
  const loading = $(page, '[data-cart-loading]');
  const empty = $(page, '[data-cart-empty]');
  const full = $(page, '[data-cart-full]');
  const sticky = $(page, '[data-sticky]');
  const notes = $(page, '[data-cart-notes]');
  const tplLine = $<HTMLTemplateElement>(page, '#tpl-line');
  const tplCare = $<HTMLTemplateElement>(page, '#tpl-care');

  let catalog: CartCatalog;
  try {
    catalog = await loadCatalog();
  } catch {
    loading.hidden = true;
    notes.textContent = 'Не вдалося завантажити ціни. Перевірте інтернет і оновіть сторінку.';
    full.hidden = false;
    notes.classList.add('is-error');
    return;
  }
  loading.hidden = true;

  /** Куди повернути фокус після перемальовування (кнопка «−»/«+»/«Прибрати» зникає разом з рядком). */
  let focusKey: string | null = null;

  function render(adjustNotes: string[] = []) {
    const { lines, adjusted } = resolveLines(catalog, getCart());
    const t = totals(lines);
    const msgs = [...adjustNotes, ...adjusted];
    notes.textContent = msgs.join('. ');
    notes.classList.toggle('is-shown', msgs.length > 0);

    page!.querySelectorAll('[data-positions]').forEach((el) => (el.textContent = lines.length ? positionsText(lines.length) : ''));
    empty.hidden = lines.length > 0;
    full.hidden = lines.length === 0;
    if (!lines.length) {
      sticky.hidden = true;
      return;
    }

    const regular = lines.filter((l) => !l.preorder || (l.unavailable === 'gone' && !l.item));
    const pre = lines.filter((l) => l.preorder && !(l.unavailable === 'gone' && !l.item));
    fill($(page!, '[data-lines]'), regular);
    fill($(page!, '[data-pre-lines]'), pre);
    $(page!, '[data-pre]').hidden = pre.length === 0;

    // Підсумок
    page!.querySelectorAll('[data-units-label]').forEach((el) => (el.textContent = `Товари · ${t.units} шт.`));
    page!.querySelectorAll('[data-items-total]').forEach((el) => (el.textContent = uah(t.itemsTotal)));
    page!.querySelectorAll('[data-total]').forEach((el) => (el.textContent = uah(t.itemsTotal)));
    $(page!, '[data-pre-row]').hidden = t.preorderLines === 0;
    $(page!, '[data-pre-text]').textContent = `${t.preorderLines} ${plural(t.preorderLines, 'позиція', 'позиції', 'позицій')} · без оплати`;
    page!.querySelectorAll<HTMLAnchorElement>('[data-checkout-btn]').forEach((a) => {
      const off = t.orderable === 0;
      a.toggleAttribute('aria-disabled', off);
      a.classList.toggle('is-disabled', off);
    });

    renderCare(lines);
    restoreFocus();
  }

  function fill(list: HTMLElement, lines: Line[]) {
    list.replaceChildren(...lines.map(lineNode));
  }

  function lineNode(l: Line) {
    const node = tplLine.content.firstElementChild!.cloneNode(true) as HTMLElement;
    const key = `${l.slug}:${l.sizeId}`;
    node.dataset.key = key;
    const name = l.item?.name ?? 'Товар';
    const title = [name, l.size?.label].filter(Boolean).join(', ');
    if (l.item) {
      node.querySelectorAll<HTMLAnchorElement>('[data-link]').forEach((a) => (a.href = l.item!.url));
      $(node, '[data-cat]').textContent = l.item.category;
    } else {
      node.querySelectorAll<HTMLAnchorElement>('[data-link]').forEach((a) => a.removeAttribute('href'));
      $(node, '[data-cat]').hidden = true;
    }
    $(node, '[data-name]').textContent = name;
    photo(node, l.item?.photo ?? null);
    $(node, '[data-meta]').textContent = lineMeta(l);

    const qtyWrap = $(node, '[data-qty-wrap]');
    const remove = $(node, '[data-remove]');
    remove.setAttribute('aria-label', `Прибрати: ${title}`);
    remove.addEventListener('click', () => {
      focusKey = 'after-remove';
      removeLine(l.slug, l.sizeId);
    });

    if (l.unavailable) {
      node.classList.add('is-gone');
      const gone = $(node, '[data-gone]');
      gone.hidden = false;
      $(gone, '[data-gone-text]').textContent = l.unavailable === 'out' ? 'Зараз немає в наявності — приберіть, щоб оформити решту' : 'Цей товар більше недоступний';
      qtyWrap.hidden = true;
      $(node, '[data-sum]').textContent = '';
      return node;
    }

    $(node, '[data-qty-group]').setAttribute('aria-label', `Кількість: ${title}`);
    const out = $(node, '[data-qty]');
    out.textContent = String(l.qty);
    const minus = $<HTMLButtonElement>(node, '[data-minus]');
    const plus = $<HTMLButtonElement>(node, '[data-plus]');
    minus.disabled = l.qty <= 1;
    plus.disabled = l.qty >= l.max;
    $(node, '[data-limit]').hidden = !(l.item?.tracked && !l.preorder && l.qty >= l.max);
    minus.addEventListener('click', () => {
      focusKey = `${key}:minus`;
      setLineQty(l.slug, l.sizeId, l.qty - 1);
    });
    plus.addEventListener('click', () => {
      focusKey = `${key}:plus`;
      setLineQty(l.slug, l.sizeId, l.qty + 1);
    });
    $(node, '[data-sum]').textContent = l.preorder ? (l.sum !== null ? uah(l.sum) : 'Бронь') : uah(l.sum ?? 0);
    return node;
  }

  function photo(node: HTMLElement, src: string | null) {
    const img = $<HTMLImageElement>(node, '[data-img]');
    const ph = $(node, '[data-ph]');
    if (src) {
      img.src = src;
      ph.hidden = true;
    } else {
      img.remove();
    }
  }

  /** «Не забудьте для догляду»: 2 товари для саду до рослин у кошику, яких там ще немає. */
  function renderCare(lines: Line[]) {
    const section = $(page!, '[data-care]');
    const inCart = new Set(lines.map((l) => l.slug));
    const picks: [string, CatalogItem][] = [];
    for (const l of lines) {
      for (const slug of l.item?.care ?? []) {
        const it = catalog[slug];
        if (!it || inCart.has(slug) || picks.some(([s]) => s === slug)) continue;
        if (!smallestAvailable(it)) continue;
        picks.push([slug, it]);
      }
    }
    const list = $(section, '[data-care-list]');
    list.replaceChildren(
      ...picks.slice(0, 2).map(([slug, it]) => {
        const node = tplCare.content.firstElementChild!.cloneNode(true) as HTMLElement;
        const size = smallestAvailable(it)!;
        node.querySelectorAll<HTMLAnchorElement>('[data-link]').forEach((a) => (a.href = it.url));
        $(node, '[data-name]').textContent = it.name;
        photo(node, it.photo);
        const meta = $(node, '[data-meta]');
        meta.textContent = size.label;
        if (size.price !== null) {
          const b = document.createElement('strong');
          b.textContent = uah(size.price);
          meta.append(' · ', b);
        }
        const add = $(node, '[data-add]');
        add.setAttribute('aria-label', `Додати в кошик: ${it.name}, ${size.label}`);
        add.addEventListener('click', () => {
          focusKey = 'after-add';
          addToCart({ slug, sizeId: size.id, preorder: false });
        });
        return node;
      }),
    );
    section.hidden = list.children.length === 0;
  }

  function restoreFocus() {
    if (!focusKey) return;
    const key = focusKey;
    focusKey = null;
    const [slug, size, what] = key.split(':');
    if (what) {
      const row = page!.querySelector<HTMLElement>(`[data-key="${CSS.escape(`${slug}:${size}`)}"]`);
      const btn = row?.querySelector<HTMLButtonElement>(what === 'minus' ? '[data-minus]' : '[data-plus]');
      // Кнопка стала неактивною (межа) — фокус на сусідню.
      if (btn && !btn.disabled) return btn.focus();
      return row?.querySelector<HTMLButtonElement>('[data-qty-group] button:not(:disabled)')?.focus();
    }
    // Після «Прибрати» / «+» — на заголовок списку, щоб фокус не загубився.
    const h1 = page!.querySelector<HTMLElement>('.ct-h1');
    h1?.setAttribute('tabindex', '-1');
    h1?.focus();
  }

  render();
  // Зміни кошика (тут або в іншій вкладці — cart.ts пересилає подію storage).
  document.addEventListener('cart:change', () => render());

  // Телефон: нижня панель, коли підсумок пішов за екран.
  const summary = $(page, '[data-summary]');
  if ('IntersectionObserver' in window) {
    const mq = matchMedia('(max-width: 899px)');
    let summaryVisible = true;
    const update = () => {
      sticky.hidden = !mq.matches || summaryVisible || full.hidden;
    };
    new IntersectionObserver(([e]) => {
      summaryVisible = e.isIntersecting || e.boundingClientRect.top < 0;
      update();
    }).observe(summary);
    mq.addEventListener('change', update);
    document.addEventListener('cart:change', update);
  }

  // Посилання «Оформити», коли нічого оформлювати (усе недоступне), — не переходимо.
  page.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('[data-checkout-btn]');
    if (a?.hasAttribute('aria-disabled')) e.preventDefault();
  });
}

/** Найменший доступний розмір (як кнопка «+» у магазині). */
function smallestAvailable(it: CatalogItem) {
  if (it.status === 'preorder') return null;
  return it.sizes.find((s) => !it.tracked || s.stock > 0) ?? null;
}
