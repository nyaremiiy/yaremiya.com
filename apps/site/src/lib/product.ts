// Сторінка товару (/tovar/<slug>): усе, що рахується з даних товару. Специфікація — docs/product.md.
// Одна сторінка для рослин і товарів для саду; відмінності — через `isPlant` (група «Рослини»).
import { LOW_STOCK_THRESHOLD, tracksStock } from '@yaremiya/shared/plant-format';
import { business, catalogGroups, relatedLimit, relatedRules, routes } from '../config/site';
import type { IconName } from '../components/Icon.astro';
import { isPlantCategory, type Crumb } from './catalog';
import { plants, season, type Plant } from './data';

export { LOW_STOCK_THRESHOLD, tracksStock };

export type Size = Plant['sizes'][number];

/** Назва розміру на кнопці: у рослин «0,5 л» → «Горщик 0,5 л»; інше — як у CRM, з великої літери. */
export function sizeName(pot: string, isPlant: boolean) {
  const p = pot.trim();
  if (isPlant && /^\d[\d.,\s–-]*\s*л$/i.test(p)) return `Горщик ${p}`;
  return p.charAt(0).toUpperCase() + p.slice(1);
}

/** «Горщик 0,5 л · 10–15 см» — підпис біля ціни й у нижній панелі. */
export const sizeFull = (s: Size, isPlant: boolean) =>
  [sizeName(s.pot, isPlant), s.height].filter(Boolean).join(' · ');

/** Підпис під ціною: рослини — «за шт.»; товари для саду — «за упаковку» або одиниця з CRM. */
export function perUnit(s: Size | undefined, isPlant: boolean) {
  if (isPlant) return 'за шт.';
  const u = s?.unit?.trim();
  if (!u) return 'за упаковку';
  return u === 'шт' ? 'за шт.' : `за ${u}`;
}

/** Розмір, вибраний одразу: найменший доступний (як кнопка в магазині), інакше перший. */
export const defaultSize = (p: Plant) => p.sizes.find((s) => s.id === p.cartSizeId) ?? p.sizes[0];

/**
 * Розмір «Немає»: залишок 0 — лише якщо для товару ведуть залишки (хоч в одного розміру stock > 0).
 * Усі розміри з 0 у товару «в наявності» — залишки не ведуть, усе доступне. Передзамовлення — без залишку.
 */
export const sizeUnavailable = (p: Plant, s: Size) => tracksStock(p.status, p.sizes) && s.stock <= 0;

/* ───── Характеристики (2×2) ───── */

export interface SpecView {
  icon: IconName;
  label: string;
  value: string;
}

/** Іконка за ключовими словами в підписі. */
function specIcon(label: string): IconName {
  const l = label.toLowerCase();
  if (/світл|сонц/.test(l)) return 'sun';
  if (/зим/.test(l)) return 'snowflake';
  if (/висот|кущ|пагон|розмір/.test(l)) return 'ruler';
  if (/цвіт/.test(l)) return 'flower';
  if (/коли|висадк|сезон|продаж/.test(l)) return 'calendar';
  if (/норм/.test(l)) return 'scale';
  if (/діє/.test(l)) return 'clock';
  if (/рослин/.test(l)) return 'shrub';
  return 'leaf';
}

/** «березень – травень»; кілька проміжків — через кому; цілий рік — null. */
export function monthsRange(months: number[]): string | null {
  const set = [...new Set(months)].filter((m) => m >= 0 && m <= 11).sort((a, b) => a - b);
  if (!set.length || set.length === 12) return null;
  const segs: [number, number][] = [];
  for (const m of set) {
    const last = segs.at(-1);
    if (last && m === last[1] + 1) last[1] = m;
    else segs.push([m, m]);
  }
  // Проміжок через Новий рік (листопад – лютий)
  if (segs.length > 1 && segs[0][0] === 0 && segs.at(-1)![1] === 11) {
    const first = segs.shift()!;
    segs.at(-1)![1] = first[1];
  }
  const name = (m: number) => season.monthsFull[m];
  return segs.map(([a, b]) => (a === b ? name(a) : `${name(a)} – ${name(b)}`)).join(', ');
}

/** З CRM (`specs`) або, якщо порожньо, — зібрані з умов і сезону продажу. */
export function productSpecs(p: Plant): SpecView[] {
  if (p.specs.length) return p.specs.map((s) => ({ icon: specIcon(s.label), label: s.label, value: s.value }));
  const out: SpecView[] = [];
  const { sun, partShade, hardy } = p.conditions ?? {};
  if (sun || partShade) {
    const value = sun && partShade ? 'сонце або півтінь' : sun ? 'повне сонце' : 'півтінь';
    out.push({ icon: 'sun', label: 'Світло', value });
  }
  if (hardy) out.push({ icon: 'snowflake', label: 'Зимує', value: 'без укриття' });
  const months = monthsRange(p.seasonMonths);
  if (months) out.push({ icon: 'calendar', label: 'Продаж', value: months });
  return out;
}

/* ───── Тексти ───── */

/** Опис з CRM → абзаци (порожній рядок або новий рядок — новий абзац). */
export const paragraphs = (text: string) =>
  text
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean);

export type CareItem = { title: string; text: string } | { title: null; text: string };

/** Поле «Догляд»: рядок «Назва: текст» — окремий пункт; рядок без двокрапки — звичайний абзац. */
export function careItems(text: string): CareItem[] {
  return paragraphs(text).map((line) => {
    const m = line.match(/^([^:]{1,40}):\s*(.+)$/);
    return m ? { title: m[1].trim(), text: m[2].trim() } : { title: null, text: line };
  });
}

/* ───── Рекомендації й схожі ───── */

const bySlug = new Map(plants.map((p) => [p.slug, p]));
const available = (p: Plant) => p.status !== 'preorder';
/** Порядок — як у базі (sort з CRM); те, чого немає в наявності, — в кінець. */
const availableFirst = (list: Plant[]) => [...list.filter(available), ...list.filter((p) => !available(p))];

export function relatedFor(p: Plant): Plant[] {
  const manual = p.related.map((s) => bySlug.get(s)).filter((x): x is Plant => Boolean(x));
  if (manual.length) return manual.slice(0, relatedLimit);
  if (isPlantCategory(p.categorySlug)) {
    const cats = new Set(relatedRules.filter((r) => r.plants.includes(p.categorySlug)).flatMap((r) => r.goods));
    return availableFirst(plants.filter((x) => cats.has(x.categorySlug))).slice(0, relatedLimit);
  }
  const cats = new Set(relatedRules.filter((r) => r.goods.includes(p.categorySlug)).flatMap((r) => r.plants));
  // «4 рослини в наявності» — без передзамовлень.
  return plants.filter((x) => cats.has(x.categorySlug) && available(x)).slice(0, relatedLimit);
}

/** «Схожі»: з тієї ж категорії; якщо мало — добираємо з тієї ж групи. Без поточного товару. */
export function similarFor(p: Plant): Plant[] {
  const others = plants.filter((x) => x.slug !== p.slug);
  const same = others.filter((x) => x.categorySlug === p.categorySlug);
  const group = catalogGroups.find((g) => g.categories.some((c) => c.slug === p.categorySlug));
  const groupCats = new Set(group?.categories.map((c) => c.slug) ?? []);
  const rest = others.filter((x) => x.categorySlug !== p.categorySlug && groupCats.has(x.categorySlug));
  return [...availableFirst(same), ...availableFirst(rest)].slice(0, relatedLimit);
}

/** Підпис міні-картки: рослина — розмір («Горщик 0,5 л»); товар — перша частина короткого опису до « · ». */
export function miniCaption(p: Plant): string {
  const isPlant = isPlantCategory(p.categorySlug);
  const size = defaultSize(p);
  if (isPlant) return size ? sizeName(size.pot, true) : '';
  const first = p.shortDescription.split(' · ')[0].trim();
  if (first && first.length <= 40) return first;
  return size ? sizeName(size.pot, false) : '';
}

/* ───── SEO ───── */

const SUFFIX = ' | ЯРЕМІЯ';

export function productTitle(p: Plant): string {
  if (p.seoTitle?.trim()) return p.seoTitle.trim();
  if (p.status === 'preorder') return `${p.name} — передзамовлення на весну${SUFFIX}`;
  if (p.priceFrom == null) return `${p.name} — купити${SUFFIX}`;
  const variants = [
    `${p.name} — купити, ціна від ${p.priceFrom} грн${SUFFIX}`,
    `${p.name} — ціна від ${p.priceFrom} грн${SUFFIX}`,
    `${p.name}${SUFFIX}`,
  ];
  return variants.find((t) => t.length <= 65) ?? variants.at(-1)!;
}

export function productDescription(p: Plant): string {
  if (p.seoDescription?.trim()) return p.seoDescription.trim();
  const lede = (p.shortDescription || paragraphs(p.description)[0] || p.name).trim().replace(/[.!…]?$/, '.');
  const radius = business.delivery.radius;
  const tails = [
    ` Самовивіз у Мужиловичах, доставка до ${radius}, Нова пошта й Укрпошта.`,
    ` Самовивіз у Мужиловичах і доставка.`,
    '',
  ];
  for (const t of tails) if ((lede + t).length <= 160) return lede + t;
  return `${lede.slice(0, 157).replace(/\s+\S*$/, '')}…`;
}

export function productCrumbs(p: Plant): Crumb[] {
  return [
    { name: 'Головна', href: routes.home },
    { name: 'Магазин', href: routes.catalog },
    { name: p.categoryName, href: routes.catalogCategory(p.categorySlug) },
    { name: p.name, href: routes.plant(p.slug) },
  ];
}
