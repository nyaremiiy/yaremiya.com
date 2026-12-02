// Фільтр каталогу. Працює через адресу `?category=<slug>` (див. routes.catalogCategory і
// footerCatalogFilters у config/site.ts): так само працюватиме й на окремій сторінці магазину.

interface FilterRule {
  name?: string;
  category?: string;
  categories?: string[];
  kind?: string;
}
type FilterDefs = Record<string, { label: string; match?: FilterRule }>;

const PARAM = 'category';

export function initCatalog() {
  const section = document.querySelector<HTMLElement>('#catalog');
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('.filter[data-filter]')];
  const temp = document.querySelector<HTMLButtonElement>('[data-filter-temp]');
  const cards = [...document.querySelectorAll<HTMLElement>('[data-catalog-grid] [data-category]')];
  const empty = document.querySelector<HTMLElement>('[data-catalog-empty]');
  const status = document.querySelector<HTMLElement>('[data-catalog-status]');
  if (!section || !buttons.length) return;

  let defs: FilterDefs = {};
  try {
    defs = JSON.parse(section.dataset.filters ?? '{}');
  } catch {}
  const known = new Set(buttons.map((b) => b.dataset.filter!));
  // «Усі» показує не більше стількох карток (порядок карток уже правильний з розмітки).
  const limit = Number(section.dataset.limit) || Infinity;

  // Чи підходить картка під фільтр: група категорій (Кущі = декоративні кущі + саджанці),
  // частина назви, «усі рослини» або одна категорія (з підкатегоріями: rozsada → rozsada-kvitiv).
  const matches = (card: HTMLElement, slug: string) => {
    if (slug === 'all') return true;
    const rule = defs[slug]?.match ?? {};
    if (rule.kind) return card.dataset.kind === rule.kind;
    if (rule.categories) return rule.categories.includes(card.dataset.category ?? '');
    if (rule.name) return (card.dataset.name ?? '').includes(rule.name.toLowerCase());
    const want = rule.category ?? slug;
    const cat = card.dataset.category ?? '';
    return cat === want || cat.startsWith(`${want}-`);
  };

  const apply = (slug: string) => {
    // Невідомий фільтр з адреси — показуємо все.
    if (slug !== 'all' && !known.has(slug) && !defs[slug]) slug = 'all';
    const own = known.has(slug);
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === slug)));
    if (temp) {
      temp.hidden = own;
      if (!own) temp.textContent = defs[slug].label;
    }
    let shown = 0;
    const appeared: HTMLElement[] = [];
    cards.forEach((card) => {
      const visible = matches(card, slug) && !(slug === 'all' && shown >= limit);
      card.classList.remove('is-filter-in');
      card.hidden = !visible;
      if (visible) {
        shown++;
        appeared.push(card);
      }
    });
    // Плавна поява карток після зміни фільтра (CSS, вимкнено при prefers-reduced-motion)
    if (appeared.length) {
      void appeared[0].offsetWidth;
      appeared.forEach((c) => c.classList.add('is-filter-in'));
    }
    if (empty) empty.hidden = shown > 0;
    if (status) status.textContent = shown ? `Показано товарів: ${shown}` : (empty?.textContent ?? '');
  };

  const fromUrl = () => new URLSearchParams(location.search).get(PARAM) ?? 'all';

  const urlFor = (slug: string) => {
    const url = new URL(location.href);
    if (slug === 'all') url.searchParams.delete(PARAM);
    else url.searchParams.set(PARAM, slug);
    url.hash = 'catalog';
    return url.toString();
  };

  // Кнопки в секції: фільтр + адреса (щоб посиланням можна було поділитися).
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      apply(b.dataset.filter!);
      history.replaceState(null, '', urlFor(b.dataset.filter!));
    }),
  );

  // Чипи в головному екрані й посилання у футері ведуть на /?category=…#catalog.
  // Якщо каталог на цій самій сторінці — не перезавантажуємо її, а фільтруємо й прокручуємо.
  document.querySelectorAll<HTMLAnchorElement>('a[data-filter-link]').forEach((a) => {
    a.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (new URL(a.href).pathname !== location.pathname) return;
      e.preventDefault();
      const slug = a.dataset.filterLink!;
      apply(slug);
      history.pushState(null, '', urlFor(slug));
      section.scrollIntoView();
    });
  });

  window.addEventListener('popstate', () => apply(fromUrl()));

  // Фільтр з адреси під час відкриття сторінки.
  if (fromUrl() !== 'all') apply(fromUrl());

  // Кнопка «Замовити» в картці: переходимо до форми й підставляємо назву рослини.
  document.querySelectorAll<HTMLAnchorElement>('a[data-order]').forEach((a) => {
    a.addEventListener('click', () => {
      const field = document.querySelector<HTMLTextAreaElement>('#lead-msg');
      const name = a.dataset.order!;
      if (field && !field.value.includes(name)) {
        field.value = field.value.trim() ? `${field.value.trim()}\n${name}` : name;
      }
      setTimeout(() => document.querySelector<HTMLInputElement>('#lead-name')?.focus({ preventScroll: true }), 400);
    });
  });
}
