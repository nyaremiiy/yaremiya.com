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
  categories?: string[]; // будь-яка з цих категорій (точний збіг slug)
  kind?: 'plant';
}

/*
 * Групи товарів — фільтри в «Популярне зараз» (згодом — основа меню магазину).
 * categories — slug-и категорій з бази (CRM). З'явилась нова категорія — допишіть її в потрібну групу.
 * Категорія, якої немає в жодній групі, видна лише в «Усі» (під час збирання буде попередження).
 */
export const productGroups: { slug: string; label: string; categories: string[] }[] = [
  { slug: 'kvity', label: 'Квіти', categories: ['kvity'] },
  { slug: 'kushchi', label: 'Кущі', categories: ['dekoratyvni-kushchi', 'sadzhantsi'] },
  { slug: 'rozsada', label: 'Розсада', categories: ['rozsada-kvitiv', 'rozsada-ovochiv'] },
  {
    slug: 'dlia-sadu',
    label: 'Для саду',
    categories: ['nasinnia', 'dobryva', 'horshchyky', 'sitky', 'instrumenty'],
  },
];

// «Усі» в «Популярне зараз» — не більше стількох карток (повний список — «Увесь каталог»).
export const popularLimit = 8;
export interface CatalogFilter {
  slug: string;
  label: string;
  match?: CatalogFilterRule;
}

// Колонка «Каталог» у футері (і всі фільтри, які розуміє адреса ?category=).
export const footerCatalogFilters: CatalogFilter[] = [
  { slug: 'roslyny', label: 'Рослини', match: { kind: 'plant' } },
  { slug: 'rozsada', label: 'Розсада' },
  { slug: 'nasinnia', label: 'Насіння' },
  { slug: 'dobryva', label: 'Добрива' },
  { slug: 'horshchyky', label: 'Горщики' },
  { slug: 'instrumenty', label: 'Інструменти й сітки' },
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
};
