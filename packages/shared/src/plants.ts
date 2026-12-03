/**
 * Рослини: спільні правила й читання для CRM і сайту.
 */

import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "./db/client";
import {
  categories,
  plantPhotos,
  plantRelated,
  plantSizes,
  plants,
  type PlantConditions,
  type PlantSpec,
  type PlantStatus,
} from "./db/schema";
import { mediaUrl } from "./media";

export * from "./plant-format";
import { minPrice } from "./plant-format";

/* ───── Для сайту ───── */

export type SitePhoto = { src400: string; src800: string; src1600: string; width: number; height: number; alt: string };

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
  sizes: { id: number; pot: string; height: string | null; price: number | null; unit: string | null; stock: number }[];
  /**
   * Розмір, який кладе в кошик кнопка в каталозі: найменший доступний
   * (перший за порядком з CRM, у якого є залишок; якщо залишку немає ніде — просто перший).
   */
  cartSizeId: number | null;
  /** Головне фото (перше за порядком) або null. */
  photo: SitePhoto | null;
  /* ───── Для сторінки товару (/tovar/<slug>) ───── */
  latinName: string | null;
  description: string;
  care: string;
  specs: PlantSpec[];
  seoTitle: string | null;
  seoDescription: string | null;
  /** Усі фото в порядку з CRM (перше — головне). */
  photos: SitePhoto[];
  /** Рекомендації, вибрані вручну (`plant_related`), — slug-и в порядку `sort`. Порожньо — діють правила сайту. */
  related: string[];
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
      latinName: plants.latinName,
      shortDescription: plants.shortDescription,
      description: plants.description,
      care: plants.care,
      specs: plants.specs,
      seoTitle: plants.seoTitle,
      seoDescription: plants.seoDescription,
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
  const [sizes, photos, cats, related] = await Promise.all([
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
    ids.length
      ? db
          .select({ plantId: plantRelated.plantId, relatedId: plantRelated.relatedId })
          .from(plantRelated)
          .where(inArray(plantRelated.plantId, ids))
          .orderBy(asc(plantRelated.sort), asc(plantRelated.relatedId))
      : [],
  ]);
  const slugById = new Map(rows.map((r) => [r.id, r.slug]));
  const toPhoto = (p: (typeof photos)[number], name: string): SitePhoto => ({
    src400: mediaUrl(p.fileKey, 400),
    src800: mediaUrl(p.fileKey, 800),
    src1600: mediaUrl(p.fileKey, 1600),
    width: p.width,
    height: p.height,
    alt: p.alt || name,
  });

  const result: SitePlant[] = rows.map((r) => {
    const own = sizes.filter((s) => s.plantId === r.id);
    const priceFrom = minPrice(own);
    const cheapest = own.find((s) => s.price === priceFrom);
    const ownPhotos = photos.filter((p) => p.plantId === r.id).map((p) => toPhoto(p, r.name));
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
      sizes: own.map((s) => ({ id: s.id, pot: s.pot, height: s.height, price: s.price, unit: s.unit, stock: s.stock })),
      cartSizeId: cartSize?.id ?? null,
      photo: ownPhotos[0] ?? null,
      latinName: r.latinName,
      description: r.description ?? "",
      care: r.care ?? "",
      specs: Array.isArray(r.specs) ? r.specs.filter((x) => x?.label && x?.value).slice(0, 4) : [],
      seoTitle: r.seoTitle,
      seoDescription: r.seoDescription,
      photos: ownPhotos,
      // Лише показані на сайті (сховані й архівні відпадають).
      related: related
        .filter((x) => x.plantId === r.id)
        .map((x) => slugById.get(x.relatedId))
        .filter((x): x is string => Boolean(x)),
    };
  });

  // Усі категорії (і порожні): каталог показує для них «Скоро буде» з noindex.
  return { categories: cats, plants: result };
}
