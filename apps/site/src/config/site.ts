// Усі контакти й посилання сайту — в одному місці.
// Коли з'являться справжні посилання (месенджери, соцмережі, карта) — міняйте тут.

export const SITE_URL = 'https://yaremiya.com';

export const business = {
  name: 'ЯРЕМІЯ — простір рослин',
  shortName: 'ЯРЕМІЯ',
  village: 'с. Мужиловичі',
  address: 'с. Мужиловичі, Яворівський р-н, Львівська обл.',
  addressShort: 'с. Мужиловичі, Львівська обл.',
  hours: 'з 8:00 до 24:00',
  hoursShort: '8:00–24:00',
  email: 'yaremiya.prostir.roslyn@gmail.com',
  phones: {
    manager: { display: '+380 93 830 83 14', tel: '+380938308314', note: 'менеджер, замовлення' },
    owner: { display: '+380 98 992 77 65', tel: '+380989927765', note: 'власник' },
  },
  delivery: {
    radius: '[радіус]',
    carrier: '[перевізник]',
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
  // «Прокласти маршрут» / «Як доїхати» — відкривається в новій вкладці
  route: `https://www.google.com/maps/dir/?api=1&destination=${geo.lat},${geo.lng}`,
};

export const links = {
  viber: '#',
  telegram: '#',
  whatsapp: '#',
  instagram: '#',
  facebook: '#',
  route: map.route, // «Прокласти маршрут» і «Як доїхати»
};

// Адреси сторінок. Поки інших сторінок немає — ведуть на секції головної або '#'.
// Коли з'явиться сторінка, достатньо змінити адресу тут (наприклад catalog: '/catalog').
export const routes = {
  home: '/',
  catalog: '#catalog',
  // Каталог з увімкненим фільтром. Поки окремої сторінки магазину немає — секція на головній.
  // Коли з'явиться сторінка: (slug) => `/catalog?category=${slug}` — фільтр там читає той самий `?category=`.
  catalogCategory: (slug: string) => (slug === 'all' ? '/#catalog' : `/?category=${slug}#catalog`),
  plant: (_slug: string) => '#',
  favorites: '#',
  cart: '#',
  care: '#',
  delivery: '#order',
  privacy: '#',
  terms: '#',
};

/*
 * Фільтри каталогу за адресою `?category=<slug>`.
 * Правило відбору (`match`):
 *   - name: частина назви (без урахування регістру) — «лаванд» знайде «Лаванда вузьколиста»;
 *   - category: категорія з бази (точний збіг або підкатегорія: «rozsada» → «rozsada-kvitiv»);
 *   - kind: 'plant' — усі рослини.
 * Без `match` — категорія з таким самим slug. `all` — усе.
 */
export interface CatalogFilterRule {
  name?: string;
  category?: string;
  kind?: 'plant';
}
export interface CatalogFilter {
  slug: string;
  label: string;
  icon?: string; // назва іконки з components/Icon.astro
  match?: CatalogFilterRule;
}

// Чипи «Популярне в магазині» в головному екрані. Міняйте набір тут.
export const popularFilters: CatalogFilter[] = [
  { slug: 'lavanda', label: 'Лаванда', icon: 'flower', match: { name: 'лаванд' } },
  { slug: 'khryzantemy', label: 'Хризантеми', icon: 'flower-2', match: { name: 'хризантем' } },
  { slug: 'samshyt', label: 'Самшит', icon: 'shrub', match: { name: 'самшит' } },
  { slug: 'nasinnia', label: 'Насіння', icon: 'bean' },
  { slug: 'dobryva', label: 'Добрива', icon: 'flask-conical' },
  { slug: 'horshchyky', label: 'Горщики', icon: 'cylinder' },
  { slug: 'all', label: 'Усі товари', icon: 'layout-grid' },
];

// Колонка «Каталог» у футері.
export const footerCatalogFilters: CatalogFilter[] = [
  { slug: 'roslyny', label: 'Рослини', match: { kind: 'plant' } },
  { slug: 'rozsada', label: 'Розсада' },
  { slug: 'nasinnia', label: 'Насіння' },
  { slug: 'dobryva', label: 'Добрива' },
  { slug: 'horshchyky', label: 'Горщики' },
  { slug: 'instrumenty', label: 'Інструменти й сітки' },
  { slug: 'all', label: 'Усі товари' },
];

// Куди надсилати форми. Задається у файлі .env (див. .env.example).
// Якщо порожньо — форма просто показує подяку.
export const endpoints = {
  lead: import.meta.env.PUBLIC_FORM_ENDPOINT ?? '',
  subscribe: import.meta.env.PUBLIC_SUBSCRIBE_ENDPOINT ?? '',
};
