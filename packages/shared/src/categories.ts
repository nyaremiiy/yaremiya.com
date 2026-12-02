/**
 * Товарні категорії магазину — у порядку каталогу (спершу «Рослини», потім «Для саду»).
 *
 * `pnpm db:ensure-categories` лише ДОДАЄ відсутні категорії за `slug`:
 * нічого не видаляє й не перейменовує (назви в базі змінюються лише вручну в CRM/міграціях).
 * Нова категорія → допишіть її сюди й у групу каталогу сайту (`apps/site/src/config/site.ts`).
 */

import { getDb } from "./db/client";
import { categories } from "./db/schema";

export const CATALOG_CATEGORIES: { slug: string; name: string }[] = [
  // Рослини
  { slug: "kvity", name: "Квіти" },
  { slug: "dekoratyvni-kushchi", name: "Декоративні кущі" },
  { slug: "sadzhantsi", name: "Саджанці" },
  { slug: "rozsada-kvitiv", name: "Розсада квітів" },
  { slug: "rozsada-ovochiv", name: "Розсада овочів" },
  // Для саду
  { slug: "nasinnia", name: "Насіння" },
  { slug: "dobryva", name: "Добрива й ґрунти" },
  { slug: "horshchyky", name: "Горщики й кашпо" },
  { slug: "sitky", name: "Сітки й опори" },
  { slug: "instrumenty", name: "Інструменти" },
];

/** Додає відсутні категорії (за `slug`). Повертає slug-и доданих. */
export async function ensureCategories(): Promise<string[]> {
  const db = getDb();
  const existing = new Set((await db.select({ slug: categories.slug }).from(categories)).map((c) => c.slug));
  const missing = CATALOG_CATEGORIES.map((c, i) => ({ ...c, sort: i + 1 })).filter((c) => !existing.has(c.slug));
  if (!missing.length) return [];
  await db.insert(categories).values(missing).onConflictDoNothing({ target: categories.slug });
  return missing.map((c) => c.slug);
}
