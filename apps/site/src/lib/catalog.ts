// Модель каталогу (/catalog): групи, категорії й сторінки («область» — усі товари, група чи категорія).
// Назви категорій — з бази; порядок, іконки й групи — з config/site.ts; тексти — data/catalog-texts.ts.
import { catalogGroups, routes, type CatalogGroup } from '../config/site';
import { catalogTexts, fallbackText } from '../data/catalog-texts';
import { categories as dbCategories, plants, type Plant } from './data';

export interface ShopCategory {
  slug: string;
  name: string;
  short: string;
  icon: string;
  /** slug групи або null — категорія з бази без групи. */
  group: string | null;
  plants: boolean;
  count: number;
}

export interface ShopGroup {
  slug: string;
  label: string;
  h1: string;
  plants: boolean;
  categories: ShopCategory[];
  count: number;
}

const dbBySlug = new Map(dbCategories.map((c) => [c.slug, c]));
const countIn = (slug: string) => plants.filter((p) => p.categorySlug === slug).length;

/** Групи з категоріями, які є в базі (немає в базі → попередження, плитки не показуємо). */
export const shopGroups: ShopGroup[] = catalogGroups.map((g: CatalogGroup) => {
  const cats: ShopCategory[] = [];
  for (const c of g.categories) {
    const db = dbBySlug.get(c.slug);
    if (!db) {
      console.warn(`[catalog] Категорії «${c.slug}» немає в базі — запустіть pnpm db:ensure-categories.`);
      continue;
    }
    cats.push({ slug: c.slug, name: db.name, short: c.short, icon: c.icon, group: g.slug, plants: g.plants, count: countIn(c.slug) });
  }
  return { slug: g.slug, label: g.label, h1: g.h1, plants: g.plants, categories: cats, count: cats.reduce((n, c) => n + c.count, 0) };
});

const grouped = new Set(catalogGroups.flatMap((g) => g.categories.map((c) => c.slug)));

/** Категорії з бази без групи, у яких є товари: видно в «Усі товари» й окремим пунктом під групами. */
export const otherCategories: ShopCategory[] = dbCategories
  .filter((c) => !grouped.has(c.slug) && countIn(c.slug) > 0)
  .map((c) => ({ slug: c.slug, name: c.name, short: c.name, icon: 'package', group: null, plants: true, count: countIn(c.slug) }));
if (otherCategories.length) {
  console.warn(
    `[catalog] Категорії без групи (допишіть у catalogGroups у src/config/site.ts): ${otherCategories.map((c) => c.slug).join(', ')}`,
  );
}

export const allCategories: ShopCategory[] = [...shopGroups.flatMap((g) => g.categories), ...otherCategories];
const catBySlug = new Map(allCategories.map((c) => [c.slug, c]));

/** Чи товар — рослина (група «Рослини» або категорія без групи). Для «від», заглушки фото, «Умов». */
export const isPlantCategory = (slug: string) => {
  const c = catBySlug.get(slug);
  if (c) return c.plants;
  return !catalogGroups.some((g) => !g.plants && g.categories.some((x) => x.slug === slug));
};

/** Порядок «Спершу популярні»: як у базі (поле sort з CRM, потім свіжіше оновлені). */
export const shopItems: Plant[] = plants;

export interface Crumb {
  name: string;
  href: string;
}

export interface Scope {
  slug: string; // 'all' | група | категорія
  kind: 'all' | 'group' | 'category';
  path: string;
  h1: string;
  title: string;
  description: string;
  intro: string;
  seoTitle: string;
  seoText: string;
  crumbs: Crumb[];
  /** Категорії області (порожньо для «усі»). */
  categories: string[];
  count: number;
}

export const SEO_TITLE_ALL = 'Саджанці, квіти й товари для саду від сімейного господарства';

const crumbsBase: Crumb[] = [
  { name: 'Головна', href: routes.home },
  { name: 'Каталог', href: routes.catalog },
];

function makeScope(slug: string, kind: Scope['kind'], h1: string, cats: string[], name: string): Scope {
  const t = catalogTexts[slug] ?? fallbackText(name);
  if (t.description.length > 160) {
    console.warn(`[catalog] Опис сторінки «${slug}» довший за 160 символів (${t.description.length}).`);
  }
  const path = routes.catalogCategory(slug);
  return {
    slug,
    kind,
    path,
    h1,
    title: t.title,
    description: t.description,
    intro: t.intro,
    seoTitle: t.seoTitle ?? SEO_TITLE_ALL,
    seoText: t.seoText ?? '',
    crumbs: kind === 'all' ? crumbsBase : [...crumbsBase, { name: h1, href: path }],
    categories: cats,
    count: kind === 'all' ? plants.length : plants.filter((p) => cats.includes(p.categorySlug)).length,
  };
}

export const scopes: Scope[] = [
  makeScope('all', 'all', 'Рослини й усе для саду', [], 'Каталог'),
  ...shopGroups.map((g) => makeScope(g.slug, 'group', g.h1, g.categories.map((c) => c.slug), g.label)),
  ...allCategories.map((c) => makeScope(c.slug, 'category', c.name, [c.slug], c.name)),
];

export const scopeBySlug = new Map(scopes.map((s) => [s.slug, s]));

/** «32 товари», «1 товар», «5 товарів». */
export function plural(n: number, [one, few, many]: [string, string, string]) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
export const goodsWord = (n: number) => plural(n, ['товар', 'товари', 'товарів']);
