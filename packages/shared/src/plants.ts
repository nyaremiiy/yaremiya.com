/**
 * Рослини: спільні правила й читання для CRM і сайту.
 */

import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "./db/client";
import { categories, plantPhotos, plantSizes, plants, type PlantConditions, type PlantStatus } from "./db/schema";
import { mediaUrl } from "./media";

export * from "./plant-format";
import { minPrice } from "./plant-format";

/* ───── Для сайту ───── */

export type SitePlant = {
  slug: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  shortDescription: string;
  status: PlantStatus;
  priceFrom: number | null;
  /** «шт», якщо в розміру з найменшою ціною задано одиницю. */
  unit: string | null;
  seasonMonths: number[];
  /** Умови вирощування (позначки в CRM): сонце, півтінь, зимує без укриття. */
  conditions: PlantConditions;
  /** Коли додано (ISO) — для «Спершу нові». */
  createdAt: string;
  /** Розміри в порядку з CRM. */
  sizes: { id: number; pot: string; price: number | null; unit: string | null; stock: number }[];
  /**
   * Розмір, який кладе в кошик кнопка в каталозі: найменший доступний
   * (перший за порядком з CRM, у якого є залишок; якщо залишку немає ніде — просто перший).
   */
  cartSizeId: number | null;
  photo: { src400: string; src800: string; src1600: string; width: number; height: number; alt: string } | null;
};

export type SiteCategory = { slug: string; name: string; sort: number };

/**
 * Каталог для сайту: лише показані (`is_visible`) і не в архіві.
 * Категорії — усі з бази, зокрема порожні. Читається під час збирання сайту.
 */
export async function getSiteCatalog(): Promise<{ categories: SiteCategory[]; plants: SitePlant[] }> {
  const db = getDb();
  const rows = await db
    .select({
      id: plants.id,
      slug: plants.slug,
      name: plants.name,
      shortDescription: plants.shortDescription,
      status: plants.status,
      seasonMonths: plants.seasonMonths,
      conditions: plants.conditions,
      createdAt: plants.createdAt,
      categorySlug: categories.slug,
      categoryName: categories.name,
      categorySort: categories.sort,
    })
    .from(plants)
    .innerJoin(categories, eq(categories.id, plants.categoryId))
    .where(and(eq(plants.isVisible, true), isNull(plants.archivedAt)))
    // Порядок: поле `sort` з CRM; за однакового — свіжіше оновлені вище.
    .orderBy(asc(plants.sort), desc(plants.updatedAt), asc(plants.id));

  const ids = rows.map((r) => r.id);
  const [sizes, photos, cats] = await Promise.all([
    ids.length
      ? db.select().from(plantSizes).where(inArray(plantSizes.plantId, ids)).orderBy(asc(plantSizes.sort), asc(plantSizes.id))
      : [],
    ids.length
      ? db.select().from(plantPhotos).where(inArray(plantPhotos.plantId, ids)).orderBy(asc(plantPhotos.sort), asc(plantPhotos.id))
      : [],
    db
      .select({ slug: categories.slug, name: categories.name, sort: categories.sort })
      .from(categories)
      .orderBy(asc(categories.sort), asc(categories.id)),
  ]);

  const result: SitePlant[] = rows.map((r) => {
    const own = sizes.filter((s) => s.plantId === r.id);
    const priceFrom = minPrice(own);
    const cheapest = own.find((s) => s.price === priceFrom);
    const photo = photos.find((p) => p.plantId === r.id);
    const cartSize = own.find((s) => s.stock > 0) ?? own[0];
    return {
      slug: r.slug,
      name: r.name,
      categorySlug: r.categorySlug,
      categoryName: r.categoryName,
      shortDescription: r.shortDescription ?? "",
      status: r.status,
      priceFrom,
      unit: cheapest?.unit === "шт" ? "шт" : null,
      seasonMonths: [...r.seasonMonths].sort((a, b) => a - b),
      conditions: r.conditions ?? {},
      createdAt: r.createdAt.toISOString(),
      sizes: own.map((s) => ({ id: s.id, pot: s.pot, price: s.price, unit: s.unit, stock: s.stock })),
      cartSizeId: cartSize?.id ?? null,
      photo: photo
        ? {
            src400: mediaUrl(photo.fileKey, 400),
            src800: mediaUrl(photo.fileKey, 800),
            src1600: mediaUrl(photo.fileKey, 1600),
            width: photo.width,
            height: photo.height,
            alt: photo.alt || r.name,
          }
        : null,
    };
  });

  // Усі категорії (і порожні): каталог показує для них «Скоро буде» з noindex.
  return { categories: cats, plants: result };
}
