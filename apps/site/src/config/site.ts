// Усі контакти й посилання сайту — в одному місці.
// Коли з'являться справжні посилання (месенджери, соцмережі, карта) — міняйте тут.

export const SITE_URL = 'https://yaremiya.com';

export const business = {
  name: 'ЯРЕМІЯ — простір рослин',
  shortName: 'ЯРЕМІЯ',
  village: 'с. Мужиловичі',
  // Однакові назва, адреса й телефон (NAP) скрізь: сайт, футер, розмітка для Google, Google Business Profile.
  street: 'вул. Івана Франка, 3',
  address: 'вул. Івана Франка, 3, с. Мужиловичі, Яворівський р-н, Львівська обл.',
  addressFull: 'вул. Івана Франка, 3, с. Мужиловичі, Яворівський район, Львівська область',
  addressShort: 'с. Мужиловичі, Львівська обл.',
  distance: '≈ 40 км від Львова',
  postal: {
    streetAddress: 'вул. Івана Франка, 3',
    addressLocality: 'с. Мужиловичі',
    district: 'Яворівський район',
    addressRegion: 'Львівська область',
    addressCountry: 'UA',
  },
  hours: 'з 8:00 до 24:00',
  hoursShort: '8:00–24:00',
  email: 'yaremiya.prostir.roslyn@gmail.com',
  phones: {
    manager: { display: '+380 93 830 83 14', tel: '+380938308314', note: 'менеджер, замовлення' },
    owner: { display: '+380 98 992 77 65', tel: '+380989927765', note: 'Назар, власник' },
  },
  delivery: {
    radius: '10 км', // безкоштовна доставка в цьому радіусі від господарства
    carriers: ['Нова пошта', 'Укрпошта'],
  },
};

// Посилання, яких ще немає, — поки '#'.
// Координати господарства (Мужиловичі) — для карти, маршруту й розмітки для Google.
export const geo = {
  lat: 49.86421706187098,
  lng: 23.50298820496087,
};

export const map = {
  // Вбудована Google Карта (iframe) у секції «Контакти»
  embed: `https://www.google.com/maps?q=${geo.lat},${geo.lng}&z=15&hl=uk&output=embed`,
  // Без JavaScript «Показати карту» відкриває Google Карти в новій вкладці
  view: `https://www.google.com/maps/search/?api=1&query=${geo.lat},${geo.lng}`,
  // «Прокласти маршрут» / «Як доїхати» — відкривається в новій вкладці
  route: `https://www.google.com/maps/dir/?api=1&destination=${geo.lat},${geo.lng}`,
};

// Месенджери на номері: WhatsApp — https://wa.me/<номер без +>, Viber — viber://chat?number=%2B<номер>.
const wa = (tel: string) => `https://wa.me/${tel.replace(/\D/g, '')}`;
const viber = (tel: string) => `viber://chat?number=${encodeURIComponent(tel)}`;

export const messengers = {
  manager: { whatsapp: wa(business.phones.manager.tel), viber: viber(business.phones.manager.tel) },
  owner: { whatsapp: wa(business.phones.owner.tel), viber: viber(business.phones.owner.tel) },
};

export const links = {
  // Кнопки «Як замовити» й «Контактів» ведуть на номер менеджера (замовлення).
  viber: messengers.manager.viber,
  whatsapp: messengers.manager.whatsapp,
  // Telegram — посилання ще немає: порожній рядок = кнопку не показуємо.
  telegram: '',
  instagram: '#',
  facebook: '#',
  route: map.route, // «Прокласти маршрут» і «Як доїхати»
};

// Адреси сторінок. Сторінок, яких ще немає (кошик, вподобані…), — поки '#'.
export const routes = {
  home: '/',
  catalog: '/shop',
  /**
   * Сторінка каталогу: група (`roslyny`, `dlia-sadu`) або категорія з бази (`kvity`, `nasinnia`…).
   * Добірки з кількох категорій (`kushchi`, `rozsada`… — див. catalogAliases) — `/shop?cat=a,b`.
   */
  catalogCategory: (slug: string) => {
    if (slug === 'all') return '/shop';
    const alias = catalogAliases[slug];
    return alias ? `/shop?cat=${alias.join(',')}` : `/shop/${slug}`;
  },
  /** Сторінка товару: без категорії в адресі — переїзд товару в іншу категорію адресу не ламає. */
  plant: (slug: string) => `/tovar/${slug}`,
  favorites: '#',
  cart: '/koshyk',
  checkout: '/oformlennia',
  orderDone: '/zamovlennia-pryiniato',
  care: '#',
  delivery: '/#order',
  // Юридичні сторінки — чернетки, власник перевіряє (docs/decisions.md, 2026-12-04).
  privacy: '/konfidentsiinist',
  terms: '/umovy',
};

/** Секції головної — з інших сторінок посилання ведуть на головну. */
export const homeAnchors = {
  about: '/#about',
  season: '/#season',
  order: '/#order',
  orderForm: '/#order-form',
  faq: '/#faq',
  contacts: '/#contacts',
};

/*
 * Магазин (/shop): групи й категорії. Порядок тут = порядок плиток і фільтрів.
 * slug — категорія з бази (CRM); назва береться з бази, `short` — коротший підпис плитки на телефоні.
 * icon — назва іконки з components/Icon.astro (Lucide, лінія 1.75; `pot` — власна «горщик»).
 * Нова категорія в CRM — допишіть її в потрібну групу (інакше вона лише в «Усі товари» й
 * окремим пунктом під групами; збирання попередить).
 */
export interface CatalogCategoryDef {
  slug: string;
  short: string;
  icon: string;
}
export interface CatalogGroup {
  slug: string; // адреса /shop/<slug>
  label: string; // підпис групи
  h1: string;
  /** true — рослини (для них є фільтр «Умови»; без фото — «Фото — навесні», ціна «від»). */
  plants: boolean;
  categories: CatalogCategoryDef[];
}

export const catalogGroups: CatalogGroup[] = [
  {
    slug: 'roslyny',
    label: 'Рослини',
    h1: 'Рослини',
    plants: true,
    categories: [
      { slug: 'kvity', short: 'Квіти', icon: 'flower-2' },
      { slug: 'dekoratyvni-kushchi', short: 'Кущі', icon: 'shrub' },
      { slug: 'sadzhantsi', short: 'Саджанці', icon: 'tree-deciduous' },
      { slug: 'rozsada-kvitiv', short: 'Розсада квітів', icon: 'sprout' },
      { slug: 'rozsada-ovochiv', short: 'Розсада овочів', icon: 'carrot' },
    ],
  },
  {
    slug: 'dlia-sadu',
    label: 'Для саду',
    h1: 'Усе для саду',
    plants: false,
    categories: [
      { slug: 'nasinnia', short: 'Насіння', icon: 'bean' },
      { slug: 'dobryva', short: 'Добрива', icon: 'flask-conical' },
      { slug: 'horshchyky', short: 'Горщики', icon: 'pot' },
      { slug: 'sitky', short: 'Сітки й опори', icon: 'fence' },
      { slug: 'instrumenty', short: 'Інструменти', icon: 'shovel' },
    ],
  },
];

/** Добірки з кількох категорій без окремої сторінки (посилання футера, підказки «Зараз»). */
export const catalogAliases: Record<string, string[]> = {
  kushchi: ['dekoratyvni-kushchi', 'sadzhantsi'],
  rozsada: ['rozsada-kvitiv', 'rozsada-ovochiv'],
  'instrumenty-sitky': ['instrumenty', 'sitky'],
};

/** Каталог: скільки карток показати одразу й скільки додає «Показати ще» (комп'ютер / телефон). */
export const catalogPageSize = { desktop: 12, phone: 8 };

/*
 * Фільтри «Популярне зараз» на головній і старі адреси `/?category=<slug>` (до 2026-12-02).
 * Правило відбору (`match`):
 *   - name: частина назви (без урахування регістру) — «лаванд» знайде «Лаванда вузьколиста»;
 *   - category: категорія з бази (точний збіг або підкатегорія: «rozsada» → «rozsada-kvitiv»);
 *   - kind: 'plant' — усі рослини.
 * Без `match` — категорія з таким самим slug. `all` — усе.
 */
export interface CatalogFilterRule {
  name?: string;
  category?: string;
  categories?: string[]; // будь-яка з цих категорій (точний збіг slug)
  kind?: 'plant';
}

/*
 * Групи товарів — фільтри в «Популярне зараз» на головній.
 * categories — slug-и категорій з бази (CRM).
 */
export const productGroups: { slug: string; label: string; categories: string[] }[] = [
  { slug: 'kvity', label: 'Квіти', categories: ['kvity'] },
  { slug: 'kushchi', label: 'Кущі', categories: catalogAliases.kushchi },
  { slug: 'rozsada', label: 'Розсада', categories: catalogAliases.rozsada },
  {
    slug: 'dlia-sadu',
    label: 'Для саду',
    categories: catalogGroups[1].categories.map((c) => c.slug),
  },
];

// «Усі» в «Популярне зараз» — не більше стількох карток (повний список — «Увесь каталог»).
export const popularLimit = 8;
export interface CatalogFilter {
  slug: string;
  label: string;
  match?: CatalogFilterRule;
}

// Колонка «Магазин» у футері — посилання на сторінки каталогу (routes.catalogCategory).
// Ці ж slug-и розуміє стара адреса головної `/?category=<slug>`.
export const footerCatalogFilters: CatalogFilter[] = [
  { slug: 'roslyny', label: 'Рослини', match: { kind: 'plant' } },
  { slug: 'rozsada', label: 'Розсада' },
  { slug: 'nasinnia', label: 'Насіння' },
  { slug: 'dobryva', label: 'Добрива' },
  { slug: 'horshchyky', label: 'Горщики' },
  { slug: 'instrumenty-sitky', label: 'Інструменти й сітки', match: { categories: catalogAliases['instrumenty-sitky'] } },
  { slug: 'all', label: 'Усі товари' },
];

// Переваги під кнопками головного екрана (не клікабельні).
// icon — назва іконки з components/Icon.astro; short — коротший текст для телефона (необов'язково).
export const heroBenefits: { icon: string; text: string; short?: string }[] = [
  { icon: 'sprout', text: 'Вирощуємо самі' },
  { icon: 'truck', text: 'Самовивіз і доставка поштою', short: 'Самовивіз і доставка' },
  { icon: 'message-circle', text: 'Порадимо з вибором' },
];

// Куди надсилати форми. Задається у файлі .env (див. .env.example).
// Якщо порожньо — форма просто показує подяку.
export const endpoints = {
  lead: import.meta.env.PUBLIC_FORM_ENDPOINT ?? '',
  subscribe: import.meta.env.PUBLIC_SUBSCRIBE_ENDPOINT ?? '',
  /**
   * CRM: прийом замовлень (`/api/public/orders`), мітка форми, підказки Нової пошти.
   * Локально — PUBLIC_CRM_URL=http://localhost:3001 у .env. Нову адресу допишіть і в CSP (connect-src).
   */
  crm: (import.meta.env.PUBLIC_CRM_URL || 'https://crm.yaremiya.com').replace(/\/$/, ''),
};

/*
 * Сторінка товару: «Знадобиться для догляду» (для рослини) і «Для яких рослин» (для товару для саду).
 * Діє, поки для товару немає ручного вибору в базі (таблиця plant_related; редагування — у CRM пізніше).
 * Ключ — категорії рослин, значення — категорії товарів для саду, які до них підходять.
 * Для товару для саду правило працює у зворотному напрямку: рослини з категорій, у яких є його категорія.
 */
export const relatedRules: { plants: string[]; goods: string[] }[] = [
  { plants: ['dekoratyvni-kushchi', 'sadzhantsi'], goods: ['dobryva', 'horshchyky', 'instrumenty'] },
  { plants: ['kvity', 'rozsada-kvitiv'], goods: ['dobryva', 'horshchyky', 'sitky'] },
  { plants: ['rozsada-ovochiv'], goods: ['dobryva', 'sitky', 'nasinnia'] },
];
/** Скільки карток у «Знадобиться…» / «Для яких рослин» і в «Схожих». */
export const relatedLimit = 4;
