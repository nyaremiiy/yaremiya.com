// Блок «Зараз, у <місяці>» у секції «Сезон»: 2–3 підказки на кожен місяць — що купити й що зробити.
// Місяць сайт бере з дати в браузері відвідувача. Міняйте тексти тут.
// Грудень — з макета; решта місяців — ЧЕРНЕТКА, власник перегляне (див. docs/decisions.md).
//
// href: filter('<slug>') — магазин з увімкненим фільтром (групи й фільтри — у config/site.ts),
//       '#order' — форма заявки.
import { routes } from '../config/site';

export interface SeasonTip {
  icon: string; // назва іконки з components/Icon.astro
  title: string;
  text: string;
  action: string;
  href: string;
  /** slug фільтра каталогу — щоб на головній не перезавантажувати сторінку */
  filter?: string;
}

const filter = (slug: string) => ({ href: routes.catalogCategory(slug), filter: slug });
const order = { href: '#order' };

const seeds: SeasonTip = {
  icon: 'bean',
  title: 'Обирайте насіння на весну',
  text: 'Поки популярні сорти томатів, перцю й квітів ще в наявності.',
  action: 'До насіння',
  ...filter('nasinnia'),
};
const reserveSeedlings: SeasonTip = {
  icon: 'sprout',
  title: 'Бронюйте розсаду',
  text: 'Петунії й розсаду овочів відкладемо для вас на березень–травень.',
  action: 'Передзамовити',
  ...order,
};
const fertilizerSpring: SeasonTip = {
  icon: 'flask-conical',
  title: 'Весняні добрива',
  text: 'Підживіть ґрунт, щойно він відтане, — рослини швидше рушать у ріст.',
  action: 'До добрив',
  ...filter('dobryva'),
};
const fertilizerAutumn: SeasonTip = {
  icon: 'flask-conical',
  title: 'Осінні добрива',
  text: 'Калійно-фосфорне підживлення допоможе кущам і багаторічникам перезимувати.',
  action: 'До добрив',
  ...filter('dobryva'),
};
const supports: SeasonTip = {
  icon: 'fence',
  title: 'Сітки й опори',
  text: 'Встановіть опори для огірків і квітів, поки рослини ще невеликі.',
  action: 'До товарів для саду',
  ...filter('dlia-sadu'),
};
const watering: SeasonTip = {
  icon: 'droplets',
  title: 'Полив і догляд у спеку',
  text: 'Підкажемо, як поливати й мульчувати, щоб рослини легко пережили літо.',
  action: 'Запитати нас',
  ...order,
};
const chrysanthemums: SeasonTip = {
  icon: 'flower-2',
  title: 'Хризантеми в цвіту',
  text: 'Кущові й кулясті хризантеми — обирайте кольори для клумби й ґанку.',
  action: 'До квітів',
  ...filter('kvity'),
};
const boxwoodAutumn: SeasonTip = {
  icon: 'shrub',
  title: 'Самшит і лаванда на осінь',
  text: 'Осіння посадка — кущі встигнуть укорінитися до морозів.',
  action: 'До кущів',
  ...filter('kushchi'),
};
const winterCover: SeasonTip = {
  icon: 'snowflake',
  title: 'Підготуйте сад до зими',
  text: 'Мульча й укриття для лаванди та молодих кущів — підкажемо, що потрібно.',
  action: 'Запитати нас',
  ...order,
};
const pots: SeasonTip = {
  icon: 'cylinder',
  title: 'Горщики й кашпо',
  text: 'Для кімнатних рослин і зимових композицій — гарний подарунок до свят.',
  action: 'До горщиків',
  ...filter('horshchyky'),
};

/** Індекс — місяць (0 = січень). */
export const seasonNow: SeasonTip[][] = [
  // Січень
  [
    seeds,
    reserveSeedlings,
    {
      icon: 'cylinder',
      title: 'Горщики й касети для розсади',
      text: 'Підготуйте їх заздалегідь — до посіву вже недовго.',
      action: 'До горщиків',
      ...filter('horshchyky'),
    },
  ],
  // Лютий
  [
    {
      icon: 'bean',
      title: 'Час сіяти на розсаду',
      text: 'Перець, баклажани й петунії сіють уже в лютому.',
      action: 'До насіння',
      ...filter('nasinnia'),
    },
    {
      icon: 'cylinder',
      title: 'Горщики й касети для розсади',
      text: 'Усе для посіву в одному місці — підкажемо, скільки потрібно.',
      action: 'До горщиків',
      ...filter('horshchyky'),
    },
    reserveSeedlings,
  ],
  // Березень
  [
    {
      icon: 'sprout',
      title: 'Розсада овочів уже є',
      text: 'Томати, перець і капуста — загартовані й готові до теплиці.',
      action: 'До розсади',
      ...filter('rozsada'),
    },
    fertilizerSpring,
    {
      icon: 'shrub',
      title: 'Самшит для живоплоту',
      text: 'Садіть, поки не настала спека, — кущі швидше приживуться.',
      action: 'До кущів',
      ...filter('kushchi'),
    },
  ],
  // Квітень
  [
    {
      icon: 'flower-2',
      title: 'Петунії для балконів і клумб',
      text: 'Перша квітуча розсада петуній уже в продажу.',
      action: 'До розсади',
      ...filter('rozsada'),
    },
    supports,
    {
      icon: 'shrub',
      title: 'Лаванда й самшит',
      text: 'Весняна посадка — до зими кущі добре вкоріняться.',
      action: 'До кущів',
      ...filter('kushchi'),
    },
  ],
  // Травень
  [
    {
      icon: 'sprout',
      title: 'Остання розсада сезону',
      text: 'Встигніть висадити томати й перець після травневих приморозків.',
      action: 'До розсади',
      ...filter('rozsada'),
    },
    supports,
    {
      icon: 'flask-conical',
      title: 'Підживлення на старті',
      text: 'Добрива для розсади й молодих кущів — щоб швидше набрали силу.',
      action: 'До добрив',
      ...filter('dobryva'),
    },
  ],
  // Червень
  [
    {
      icon: 'flower',
      title: 'Лаванда зацвітає',
      text: 'Кущі з бутонами одразу прикрасять сад, клумбу чи балкон.',
      action: 'До кущів',
      ...filter('kushchi'),
    },
    watering,
    {
      icon: 'flask-conical',
      title: 'Літнє підживлення',
      text: 'Для пишного цвітіння петуній і здорових кущів.',
      action: 'До добрив',
      ...filter('dobryva'),
    },
  ],
  // Липень
  [
    {
      icon: 'flower',
      title: 'Лаванда в розпалі цвітіння',
      text: 'Найкращий час обрати кущі — видно колір і аромат.',
      action: 'До кущів',
      ...filter('kushchi'),
    },
    watering,
    {
      icon: 'scissors',
      title: 'Стрижка самшиту',
      text: 'Підстрижіть живопліт у липні — так він довше триматиме форму.',
      action: 'До самшиту',
      ...filter('kushchi'),
    },
  ],
  // Серпень
  [
    {
      icon: 'flower-2',
      title: 'Перші хризантеми',
      text: 'Кулясті хризантеми починають цвісти — обирайте кольори.',
      action: 'До квітів',
      ...filter('kvity'),
    },
    boxwoodAutumn,
    fertilizerAutumn,
  ],
  // Вересень
  [chrysanthemums, boxwoodAutumn, fertilizerAutumn],
  // Жовтень
  [
    {
      icon: 'flower-2',
      title: 'Хризантеми — до самих морозів',
      text: 'Цвітуть до листопада й прикрашають сад, коли решта вже відцвіла.',
      action: 'До квітів',
      ...filter('kvity'),
    },
    fertilizerAutumn,
    winterCover,
  ],
  // Листопад
  [
    {
      icon: 'flower-2',
      title: 'Останні хризантеми сезону',
      text: 'Поки є в наявності — для ґанку, клумби й осінніх композицій.',
      action: 'До квітів',
      ...filter('kvity'),
    },
    winterCover,
    seeds,
  ],
  // Грудень — з макета
  [seeds, reserveSeedlings, pots],
];
