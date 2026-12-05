// Магазин (/shop/...): фільтри, пошук, сортування, «Показати ще», кошик, нижній лист фільтрів.
// Один модуль без бібліотек. Товари вже в HTML — скрипт лише ховає/показує картки атрибутом hidden
// (DOM не перебудовується; при сортуванні ті самі вузли лише переставляються).
//
// Стан — в адресі (history.replaceState), щоб посиланням із фільтрами можна було поділитися:
//   /shop/<група|категорія>?status=in_stock,low&max=300&sun=1&shade=1&hardy=1&sort=cheap&q=…
//   /shop?cat=a,b — кілька категорій, що не збігаються з групою.
// Плитки категорій — pushState (кнопка «Назад» повертає попередню категорію).
import { normalizeSearch } from '../lib/search';
import { addToCart, getCart, inCart, removeFromCart } from './cart';

interface ScopeData {
  path: string;
  kind: 'all' | 'group' | 'category';
  h1: string;
  title: string;
  description: string;
  intro: string;
  seoTitle: string;
  seoText: string;
  cats: string[];
}
interface ShopData {
  scopes: Record<string, ScopeData>;
  groups: Record<string, string[]>;
  plantCats: string[];
  catNames: Record<string, string>;
}

type Sort = 'pop' | 'new' | 'cheap' | 'expensive' | 'name';
type Cond = 'sun' | 'partShade' | 'hardy';

interface State {
  cats: Set<string>;
  status: Set<string>;
  max: number; // PRICE_ANY — без обмеження
  cond: Set<Cond>;
  sort: Sort;
  q: string;
}

const PRICE_ANY = 1000;
const SORTS: Sort[] = ['pop', 'new', 'cheap', 'expensive', 'name'];
const STATUS_IDS = ['in_stock', 'low', 'preorder'];
const STATUS_LABELS: Record<string, string> = { in_stock: 'В наявності', low: 'Закінчується', preorder: 'Передзамовлення' };
const COND_PARAM: Record<Cond, string> = { sun: 'sun', partShade: 'shade', hardy: 'hardy' };
const COND_LABELS: Record<Cond, string> = { sun: 'Сонце', partShade: 'Півтінь', hardy: 'Зимує без укриття' };

const plural = (n: number) => {
  const a = n % 10;
  const b = n % 100;
  if (a === 1 && b !== 11) return 'товар';
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return 'товари';
  return 'товарів';
};
const goods = (n: number) => `${n} ${plural(n)}`;
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [
  ...root.querySelectorAll<T>(sel),
];

export function initShop() {
  const root = $('[data-shop]');
  const dataEl = $('[data-shop-data]');
  const grid = $('[data-grid]');
  if (!root || !dataEl || !grid) return;
  const data = JSON.parse(dataEl.textContent ?? '{}') as ShopData;
  const plantCats = new Set(data.plantCats);

  const cards = $$<HTMLElement>(':scope > .plant', grid);
  const info = cards.map((el) => ({
    el,
    cat: el.dataset.category ?? '',
    status: el.dataset.status ?? '',
    price: el.dataset.price ? Number(el.dataset.price) : null,
    cond: new Set((el.dataset.cond ?? '').split(' ').filter(Boolean)),
    search: el.dataset.search ?? '',
    created: Number(el.dataset.created) || 0,
    pop: Number(el.dataset.pop) || 0,
    name: el.dataset.name ?? '',
  }));
  type Card = (typeof info)[number];

  const phoneMq = matchMedia('(max-width: 599px)');
  const pageSize = () => Number(phoneMq.matches ? root.dataset.pageSizePhone : root.dataset.pageSize) || 12;
  let limit = pageSize();

  /* ───── Стан ↔ адреса ───── */

  const scopeOf = (cats: Set<string>): string => {
    if (!cats.size) return 'all';
    if (cats.size === 1) {
      const [only] = cats;
      if (data.scopes[only]) return only;
    }
    for (const [g, list] of Object.entries(data.groups)) {
      if (list.length === cats.size && list.every((c) => cats.has(c))) return g;
    }
    return 'all';
  };

  const readUrl = (): State => {
    const url = new URL(location.href);
    const p = url.searchParams;
    const slug = decodeURIComponent(url.pathname.replace(/\/+$/, '').split('/').pop() ?? '');
    const scope = data.scopes[slug];
    const cats = new Set<string>(scope && scope.kind !== 'all' ? scope.cats : []);
    if (!scope || scope.kind === 'all') {
      for (const c of (p.get('cat') ?? '').split(',')) if (data.catNames[c]) cats.add(c);
    }
    const list = (k: string, allowed: string[]) =>
      new Set((p.get(k) ?? '').split(',').filter((v) => allowed.includes(v)));
    const max = Number(p.get('max'));
    const cond = new Set<Cond>();
    (Object.keys(COND_PARAM) as Cond[]).forEach((c) => p.get(COND_PARAM[c]) === '1' && cond.add(c));
    const sort = p.get('sort') as Sort;
    return {
      cats,
      status: list('status', STATUS_IDS),
      max: max >= 50 && max < PRICE_ANY ? Math.round(max / 10) * 10 : PRICE_ANY,
      cond,
      sort: SORTS.includes(sort) ? sort : 'pop',
      q: (p.get('q') ?? '').slice(0, 80),
    };
  };

  const urlOf = (s: State) => {
    const slug = scopeOf(s.cats);
    const url = new URL(data.scopes[slug]?.path ?? '/shop', location.origin);
    const p = url.searchParams;
    if (slug === 'all' && s.cats.size) p.set('cat', [...s.cats].join(','));
    if (s.status.size) p.set('status', [...s.status].join(','));
    if (s.max < PRICE_ANY) p.set('max', String(s.max));
    (Object.keys(COND_PARAM) as Cond[]).forEach((c) => s.cond.has(c) && p.set(COND_PARAM[c], '1'));
    if (s.sort !== 'pop') p.set('sort', s.sort);
    if (s.q.trim()) p.set('q', s.q.trim());
    return url.pathname + url.search.replace(/%2C/gi, ',');
  };

  let state = readUrl();
  let currentScope = root.dataset.scope ?? 'all';

  /* ───── Відбір ───── */

  // Умови — лише коли не вибрано категорій або серед вибраних є рослинні.
  const condVisible = () => !state.cats.size || [...state.cats].some((c) => plantCats.has(c));
  const words = () => normalizeSearch(state.q).split(' ').filter(Boolean);

  const passOthers = (c: Card, w: string[]) => {
    if (state.status.size && !state.status.has(c.status)) return false;
    if (state.max < PRICE_ANY && (c.price == null || c.price > state.max)) return false;
    if (condVisible()) for (const k of state.cond) if (!c.cond.has(k)) return false;
    return w.every((x) => c.search.includes(x));
  };
  const passCat = (c: Card) => !state.cats.size || state.cats.has(c.cat);

  /* ───── Сортування (переставляє ті самі вузли, лише коли змінилось) ───── */

  let sortedBy: Sort = 'pop';
  const collator = new Intl.Collator('uk');
  const sortCards = () => {
    if (state.sort === sortedBy) return;
    sortedBy = state.sort;
    const byPrice = (dir: 1 | -1) => (a: Card, b: Card) =>
      a.price == null ? (b.price == null ? a.pop - b.pop : 1) : b.price == null ? -1 : (a.price - b.price) * dir || a.pop - b.pop;
    const cmp: Record<Sort, (a: Card, b: Card) => number> = {
      pop: (a, b) => a.pop - b.pop,
      new: (a, b) => b.created - a.created || a.pop - b.pop,
      cheap: byPrice(1),
      expensive: byPrice(-1),
      name: (a, b) => collator.compare(a.name, b.name),
    };
    const frag = document.createDocumentFragment();
    [...info].sort(cmp[state.sort]).forEach((c) => frag.append(c.el));
    grid.append(frag);
  };
  const byEl = new Map(info.map((c) => [c.el, c]));
  const ordered = () => $$<HTMLElement>(':scope > .plant', grid).map((el) => byEl.get(el)!);

  /* ───── Елементи керування ───── */

  const live = $('[data-live]');
  const foundEls = $$('[data-found]');
  const sheetFound = $$('[data-sheet-found]');
  const chipsEl = $('[data-chips]');
  const chipsRow = $('[data-chips-row]');
  const moreEl = $('[data-more]');
  const emptyEl = $('[data-empty]');
  const soonEl = $('[data-soon]');
  const searchEls = $$<HTMLInputElement>('[data-search]');
  // Сортування — два поля: у рядку заголовка (комп'ютер) і в липкій панелі (планшет, телефон).
  const sortEls = $$<HTMLSelectElement>('[data-sort]');
  const priceEls = $$<HTMLInputElement>('[data-price-range]');
  const filterCount = $('[data-filter-count]');

  let liveTimer = 0;
  const announce = (text: string, delay = 0) => {
    clearTimeout(liveTimer);
    liveTimer = window.setTimeout(() => {
      if (live) live.textContent = text;
    }, delay);
  };

  const priceText = (max: number) => (max >= PRICE_ANY ? 'Будь-яка' : `до ${max} грн`);

  const syncControls = () => {
    $$<HTMLInputElement>('[data-cat-check]').forEach((i) => (i.checked = state.cats.has(i.value)));
    $$<HTMLInputElement>('[data-group-check]').forEach((i) => {
      const list = data.groups[i.dataset.groupCheck!] ?? [];
      const n = list.filter((c) => state.cats.has(c)).length;
      i.checked = list.length > 0 && n === list.length;
      i.indeterminate = n > 0 && n < list.length;
    });
    $$<HTMLButtonElement>('[data-chip-cat]').forEach((b) =>
      b.setAttribute('aria-pressed', String(state.cats.has(b.dataset.chipCat!))),
    );
    $$<HTMLInputElement>('[data-status-check]').forEach((i) => (i.checked = state.status.has(i.value)));
    $$<HTMLButtonElement>('[data-chip-status]').forEach((b) =>
      b.setAttribute('aria-pressed', String(state.status.has(b.dataset.chipStatus!))),
    );
    $$<HTMLInputElement>('[data-cond-check]').forEach((i) => (i.checked = state.cond.has(i.value as Cond)));
    $$<HTMLButtonElement>('[data-chip-cond]').forEach((b) =>
      b.setAttribute('aria-pressed', String(state.cond.has(b.dataset.chipCond as Cond))),
    );
    priceEls.forEach((i) => {
      if (Number(i.value) !== state.max) i.value = String(state.max);
      i.setAttribute('aria-valuetext', priceText(state.max));
    });
    $$('[data-price-out]').forEach((o) => (o.textContent = priceText(state.max)));
    searchEls.forEach((i) => {
      if (i !== document.activeElement && i.value !== state.q) i.value = state.q;
    });
    sortEls.forEach((el) => (el.value = state.sort));
    $$('[data-cond-block]').forEach((b) => (b.hidden = !condVisible()));
  };

  /** Активні фільтри — для темних чипів з хрестиком і лічильника «Фільтри · N». */
  const activeFilters = () => {
    const out: { label: string; clear: () => void }[] = [];
    const scope = scopeOf(state.cats);
    if (scope !== 'all' && data.scopes[scope].kind === 'group') {
      out.push({ label: data.scopes[scope].h1, clear: () => state.cats.clear() });
    } else {
      state.cats.forEach((c) => out.push({ label: data.catNames[c] ?? c, clear: () => state.cats.delete(c) }));
    }
    state.status.forEach((s) => out.push({ label: STATUS_LABELS[s], clear: () => state.status.delete(s) }));
    if (state.max < PRICE_ANY) out.push({ label: `Ціна до ${state.max} грн`, clear: () => (state.max = PRICE_ANY) });
    if (condVisible()) state.cond.forEach((c) => out.push({ label: COND_LABELS[c], clear: () => state.cond.delete(c) }));
    if (state.q.trim()) out.push({ label: `«${state.q.trim()}»`, clear: () => (state.q = '') });
    return out;
  };

  const renderChips = (list: ReturnType<typeof activeFilters>) => {
    if (!chipsEl) return;
    // Рядок «увімкнені фільтри + Скинути» — лише коли є що показати.
    if (chipsRow) chipsRow.hidden = list.length === 0;
    chipsEl.replaceChildren(
      ...list.map((f) => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', `Прибрати фільтр: ${f.label}`);
        b.innerHTML =
          '<span></span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
        b.firstElementChild!.textContent = f.label;
        b.addEventListener('click', () => {
          f.clear();
          update({ focusAfter: chipsEl });
        });
        li.append(b);
        return li;
      }),
    );
  };

  /** Заголовок, title, опис, крихти, SEO-текст і плитки — під поточну область (усі / група / категорія). */
  const renderScope = (slug: string) => {
    const s = data.scopes[slug];
    if (!s) return;
    const changed = slug !== currentScope;
    currentScope = slug;
    $('[data-shop-h1]')!.textContent = s.h1;
    const intro = $('[data-shop-intro]');
    if (intro) {
      intro.textContent = s.intro;
      intro.hidden = !s.intro;
    }
    document.title = s.title;
    $('meta[name="description"]')?.setAttribute('content', s.description);
    $('link[rel="canonical"]')?.setAttribute('href', new URL(s.path, 'https://yaremiya.com').href);
    const seoTitle = $('[data-seo-title]');
    const seoText = $('[data-seo-text]');
    if (seoTitle) seoTitle.textContent = s.seoTitle;
    if (seoText) {
      seoText.textContent = s.seoText;
      seoText.hidden = !s.seoText;
    }
    const crumbs = $('[data-crumbs]');
    if (crumbs) {
      const items: [string, string][] = [
        ['Головна', '/'],
        ['Магазин', '/shop'],
      ];
      if (s.kind !== 'all') items.push([s.h1, s.path]);
      crumbs.replaceChildren(
        ...items.map(([name, href], i) => {
          const li = document.createElement('li');
          const el = document.createElement(i < items.length - 1 ? 'a' : 'span');
          el.textContent = name;
          if (el instanceof HTMLAnchorElement) el.href = href;
          else el.setAttribute('aria-current', 'page');
          li.append(el);
          return li;
        }),
      );
    }
    let active: HTMLElement | null = null;
    $$('[data-tile]').forEach((t) => {
      const on = t.dataset.tile === slug;
      if (on) {
        t.setAttribute('aria-current', 'page');
        active = t;
      } else t.removeAttribute('aria-current');
    });
    if (changed && active) scrollTileIntoView(active);
  };

  // Активна плитка — у видиму зону стрічки (лише горизонтальна прокрутка, сторінка не стрибає).
  const scrollTileIntoView = (tile: HTMLElement) => {
    const strip = $('[data-tiles]');
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    const t = tile.getBoundingClientRect();
    const s = strip.getBoundingClientRect();
    if (t.left >= s.left && t.right <= s.right) return;
    strip.scrollLeft += t.left - s.left - (s.width - t.width) / 2;
  };

  let firstRun = true;

  /** Головне: відбір, лічильники, «Показати ще», чипи, адреса. */
  const update = (opts: { push?: boolean; keepLimit?: boolean; announceDelay?: number; focusAfter?: HTMLElement | null } = {}) => {
    if (!opts.keepLimit) limit = pageSize();
    sortCards();
    const w = words();
    const list = ordered();

    // Лічильники в дереві категорій — з урахуванням інших фільтрів, крім категорії.
    const perCat: Record<string, number> = {};
    let total = 0;
    const matched: Card[] = [];
    for (const c of list) {
      if (!passOthers(c, w)) continue;
      perCat[c.cat] = (perCat[c.cat] ?? 0) + 1;
      if (passCat(c)) {
        matched.push(c);
        total++;
      }
    }
    $$('[data-count-cat]').forEach((el) => (el.textContent = String(perCat[el.dataset.countCat!] ?? 0)));
    $$('[data-count-group]').forEach((el) => {
      const n = (data.groups[el.dataset.countGroup!] ?? []).reduce((s, c) => s + (perCat[c] ?? 0), 0);
      el.textContent = String(n);
    });

    // Показ: перші `limit` з відібраних; решта — hidden. Нові видимі — плавна поява (200 мс).
    const show = new Set(matched.slice(0, limit).map((c) => c.el));
    const appeared: HTMLElement[] = [];
    for (const c of info) {
      const visible = show.has(c.el);
      if (visible && c.el.hidden) appeared.push(c.el);
      c.el.hidden = !visible;
      c.el.removeAttribute('data-page-hidden');
      if (!visible) c.el.classList.remove('is-filter-in');
    }
    if (appeared.length && !firstRun) {
      appeared.forEach((el) => el.classList.remove('is-filter-in'));
      void grid.offsetWidth;
      appeared.forEach((el) => el.classList.add('is-filter-in'));
    }

    const shown = Math.min(limit, total);
    foundEls.forEach((el) => (el.textContent = goods(total)));
    sheetFound.forEach((el) => (el.textContent = goods(total)));
    if (moreEl) {
      moreEl.hidden = total <= limit;
      $('[data-shown]', moreEl)!.textContent = String(shown);
      $('[data-total]', moreEl)!.textContent = String(total);
      $('[data-progress]', moreEl)?.style.setProperty('--p', String(total ? shown / total : 0));
    }

    // Порожньо: в області взагалі немає товарів — «Скоро буде»; інакше — «Нічого не знайшли».
    const scope = scopeOf(state.cats);
    const scopeEmpty = !info.some(passCat);
    if (soonEl) soonEl.hidden = !(total === 0 && scopeEmpty);
    if (emptyEl) emptyEl.hidden = !(total === 0 && !scopeEmpty);

    const filters = activeFilters();
    renderChips(filters);
    const n = filters.length;
    if (filterCount) filterCount.textContent = n ? ` · ${n}` : '';
    $$('[data-reset]').forEach((b) => {
      if (b.closest('[data-fpanel]') || b.closest('[data-chips-row]')) b.hidden = n === 0;
    });
    syncControls();
    renderScope(scope);

    if (!firstRun) {
      const url = urlOf(state);
      if (url !== location.pathname + location.search) {
        if (opts.push) history.pushState(null, '', url);
        else history.replaceState(null, '', url);
      }
      announce(total ? `Знайдено ${goods(total)}` : soonEl && !soonEl.hidden ? 'Скоро буде' : 'Нічого не знайшли', opts.announceDelay ?? 0);
    }
    if (opts.focusAfter && document.activeElement === document.body) opts.focusAfter.querySelector<HTMLElement>('button')?.focus();
    firstRun = false;
  };

  const reset = () => {
    state = { cats: new Set(), status: new Set(), max: PRICE_ANY, cond: new Set(), sort: state.sort, q: '' };
    searchEls.forEach((i) => (i.value = ''));
    update();
  };

  /* ───── Події ───── */

  const toggle = <T>(set: Set<T>, v: T, on: boolean) => (on ? set.add(v) : set.delete(v));

  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches('[data-cat-check]')) toggle(state.cats, t.value, t.checked);
    else if (t.matches('[data-group-check]')) {
      (data.groups[t.dataset.groupCheck!] ?? []).forEach((c) => toggle(state.cats, c, t.checked));
    } else if (t.matches('[data-status-check]')) toggle(state.status, t.value, t.checked);
    else if (t.matches('[data-cond-check]')) toggle(state.cond, t.value as Cond, t.checked);
    else if (t.matches('[data-sort]')) state.sort = (t as unknown as HTMLSelectElement).value as Sort;
    else return;
    update();
  });

  const sheet = $<HTMLDialogElement>('[data-sheet]');
  sheet?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-chip-cat],[data-chip-status],[data-chip-cond]');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    if (b.dataset.chipCat) toggle(state.cats, b.dataset.chipCat, on);
    if (b.dataset.chipStatus) toggle(state.status, b.dataset.chipStatus, on);
    if (b.dataset.chipCond) toggle(state.cond, b.dataset.chipCond as Cond, on);
    update();
  });

  // Ціна: підпис — одразу, відбір — теж (100+ карток фільтруються за кілька мс), адреса — replaceState.
  priceEls.forEach((i) =>
    i.addEventListener('input', () => {
      state.max = Number(i.value);
      update({ announceDelay: 600 });
    }),
  );

  // Пошук — після паузи у введенні (щоб не оголошувати кожну літеру).
  let searchTimer = 0;
  searchEls.forEach((i) =>
    i.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        state.q = i.value.slice(0, 80);
        searchEls.forEach((o) => o !== i && (o.value = i.value));
        update({ announceDelay: 700 });
      }, 120);
    }),
  );
  $$<HTMLFormElement>('[role="search"]').forEach((f) => f.addEventListener('submit', (e) => e.preventDefault()));

  $$('[data-reset]').forEach((b) => b.addEventListener('click', reset));

  // «Показати ще» — +12 (на телефоні +8); фокус — на першу нову картку.
  $('[data-more-btn]')?.addEventListener('click', () => {
    const before = limit;
    limit += pageSize();
    update({ keepLimit: true });
    const next = ordered().filter((c) => !c.el.hidden)[before];
    next?.el.querySelector<HTMLElement>('.plant__name a')?.focus({ preventScroll: true });
  });

  // Плитки: миттєве перемикання категорії (pushState). Без JS — звичайний перехід.
  $$<HTMLAnchorElement>('[data-tile]').forEach((a) =>
    a.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const s = data.scopes[a.dataset.tile!];
      state.cats = new Set(s && s.kind !== 'all' ? s.cats : []);
      update({ push: true });
      scrollTileIntoView(a);
    }),
  );

  window.addEventListener('popstate', () => {
    state = readUrl();
    update();
  });

  /* ───── Кошик у картках ───── */

  const renderCart = (btn: HTMLButtonElement, on: boolean) => {
    const pre = btn.hasAttribute('data-preorder');
    const name = btn.dataset.name ?? '';
    btn.classList.toggle('is-in', on);
    btn.setAttribute(
      'aria-label',
      on ? `${pre ? 'Заброньовано' : 'У кошику'}: ${name}. Натисніть, щоб прибрати` : `${pre ? 'Передзамовити' : 'В кошик'}: ${name}`,
    );
  };
  const cartBtns = $$<HTMLButtonElement>('[data-cart]', grid);
  const syncCart = () => {
    const items = getCart();
    cartBtns.forEach((b) => renderCart(b, inCart(b.dataset.cart!, items)));
  };
  grid.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cart]');
    if (!btn) return;
    const slug = btn.dataset.cart!;
    if (inCart(slug)) {
      removeFromCart(slug);
      announce(`Прибрано з кошика: ${btn.dataset.name}`);
    } else {
      addToCart({ slug, sizeId: btn.dataset.size ? Number(btn.dataset.size) : null, preorder: btn.hasAttribute('data-preorder') });
      btn.classList.remove('is-pop');
      void btn.offsetWidth;
      btn.classList.add('is-pop');
      announce(btn.hasAttribute('data-preorder') ? `Заброньовано: ${btn.dataset.name}` : `Додано в кошик: ${btn.dataset.name}`);
    }
  });
  document.addEventListener('cart:change', syncCart);
  syncCart();

  /* ───── Нижній лист фільтрів (телефон) ───── */

  if (sheet) {
    const openBtn = $<HTMLButtonElement>('[data-sheet-open]');
    const close = () => sheet.open && sheet.close();
    openBtn?.addEventListener('click', () => {
      sheet.showModal();
      document.documentElement.classList.add('is-locked'); // сторінка під листом не прокручується
    });
    sheet.addEventListener('close', () => {
      document.documentElement.classList.remove('is-locked');
      sheet.style.transform = '';
    });
    $$('[data-sheet-close]', sheet).forEach((b) => b.addEventListener('click', close));
    // Тап по затемненню: клік припадає на сам <dialog> поза панеллю.
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) close();
    });
    // Свайп униз за «ручку» чи заголовок (покращення: без нього є хрестик, Esc і затемнення).
    const drag = $('[data-sheet-drag]', sheet);
    let startY = 0;
    let dy = 0;
    let dragging = false;
    drag?.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      dragging = true;
      startY = e.clientY;
      dy = 0;
      drag.setPointerCapture(e.pointerId);
    });
    drag?.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dy = Math.max(0, e.clientY - startY);
      sheet.style.transform = `translateY(${dy}px)`;
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      if (dy > 90) close();
      else sheet.style.transform = '';
    };
    drag?.addEventListener('pointerup', end);
    drag?.addEventListener('pointercancel', end);
    // Лист — лише для вузьких екранів; якщо екран розширився — закриваємо.
    matchMedia('(min-width: 1024px)').addEventListener('change', (e) => e.matches && close());
  }

  phoneMq.addEventListener('change', () => update({ keepLimit: false }));

  update();
  const active = $<HTMLElement>('[data-tile][aria-current="page"]');
  if (active) scrollTileIntoView(active);
}
