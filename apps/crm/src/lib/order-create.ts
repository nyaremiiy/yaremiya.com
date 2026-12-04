/**
 * Створення замовлення — спільне для сайту (`POST /api/public/orders`) і CRM (`/orders/new`).
 * Сервер нічого не бере на віру: назви, ціни, передзамовлення й залишки — з бази.
 * Лише на сервері.
 */

import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import {
  categories,
  getDb,
  orderEvents,
  orderItems,
  orders,
  plantPhotos,
  plantSizes,
  plants,
  type OrderSource,
} from "@yaremiya/shared/db";
import { tracksStock } from "@yaremiya/shared/plant-format";
import {
  DELIVERY_LABELS,
  PLANT_CATEGORY_SLUGS,
  formatUah,
  orderSizeLabel,
  orderTotals,
  type CleanOrderInput,
  type OrderCreated,
} from "@yaremiya/shared/order-format";
import { crmPublicUrl, sendTelegram } from "./telegram";

export type ResolvedItem = {
  plantId: number;
  sizeId: number;
  slug: string;
  name: string;
  sizeLabel: string;
  photoKey: string | null;
  unitPrice: number | null;
  qty: number;
  isPreorder: boolean;
  /** Залишки ведуть — `stock` має значення. */
  tracked: boolean;
  stock: number;
};

export type ResolveResult =
  | { ok: true; items: ResolvedItem[] }
  | { ok: false; unavailable: { slug: string; sizeId: number | null }[] }
  | { ok: false; stock: { slug: string; sizeId: number | null; available: number }[] };

/**
 * Рядки з кошика → рядки замовлення з даними з бази.
 * `site`: лише показані на сайті товари й перевірка залишків (409); CRM — будь-які не в архіві, без перевірки.
 */
export async function resolveItems(
  input: { slug: string; sizeId: number | null; qty: number }[],
  mode: "site" | "crm",
): Promise<ResolveResult> {
  const db = getDb();
  // Однакові рядки (той самий товар і розмір) — разом.
  const merged: typeof input = [];
  for (const it of input) {
    const same = merged.find((m) => m.slug === it.slug && m.sizeId === it.sizeId);
    if (same) same.qty += it.qty;
    else merged.push({ ...it });
  }

  const slugs = [...new Set(merged.map((i) => i.slug))];
  const rows = await db
    .select({ id: plants.id, slug: plants.slug, name: plants.name, status: plants.status, categorySlug: categories.slug })
    .from(plants)
    .innerJoin(categories, eq(categories.id, plants.categoryId))
    .where(
      and(
        inArray(plants.slug, slugs),
        isNull(plants.archivedAt),
        ...(mode === "site" ? [eq(plants.isVisible, true)] : []),
      ),
    );
  const ids = rows.map((r) => r.id);
  const [sizes, photos] = ids.length
    ? await Promise.all([
        db.select().from(plantSizes).where(inArray(plantSizes.plantId, ids)).orderBy(asc(plantSizes.sort), asc(plantSizes.id)),
        db
          .select({ plantId: plantPhotos.plantId, fileKey: plantPhotos.fileKey })
          .from(plantPhotos)
          .where(inArray(plantPhotos.plantId, ids))
          .orderBy(asc(plantPhotos.sort), asc(plantPhotos.id)),
      ])
    : [[], []];

  const unavailable: { slug: string; sizeId: number | null }[] = [];
  const short: { slug: string; sizeId: number | null; available: number }[] = [];
  const items: ResolvedItem[] = [];

  for (const it of merged) {
    const plant = rows.find((r) => r.slug === it.slug);
    const own = plant ? sizes.filter((s) => s.plantId === plant.id) : [];
    // Старий кошик без розміру — найменший доступний (як кнопка в магазині).
    const size =
      it.sizeId === null ? (own.find((s) => s.stock > 0) ?? own[0]) : own.find((s) => s.id === it.sizeId);
    if (!plant || !size) {
      unavailable.push({ slug: it.slug, sizeId: it.sizeId });
      continue;
    }
    const tracked = tracksStock(plant.status, own);
    if (mode === "site" && tracked && it.qty > size.stock) {
      short.push({ slug: it.slug, sizeId: it.sizeId, available: Math.max(0, size.stock) });
      continue;
    }
    items.push({
      plantId: plant.id,
      sizeId: size.id,
      slug: plant.slug,
      name: plant.name,
      sizeLabel: orderSizeLabel(size.pot, PLANT_CATEGORY_SLUGS.includes(plant.categorySlug)),
      photoKey: photos.find((p) => p.plantId === plant.id)?.fileKey ?? null,
      unitPrice: size.price,
      qty: it.qty,
      isPreorder: plant.status === "preorder",
      tracked,
      stock: size.stock,
    });
  }

  if (unavailable.length) return { ok: false, unavailable };
  if (short.length) return { ok: false, stock: short };
  return { ok: true, items };
}

/** Записати замовлення (одна транзакція: замовлення + рядки + подія «створено»). */
export async function insertOrder(opts: {
  data: CleanOrderInput;
  items: ResolvedItem[];
  source: OrderSource;
  ipHash?: string | null;
  idempotencyKey?: string | null;
  userId?: number | null;
  eventText: string;
}): Promise<OrderCreated & { id: number }> {
  const { data, items } = opts;
  const totals = orderTotals(items);
  const db = getDb();
  return db.transaction(async (tx) => {
    const [order] = await tx
      .insert(orders)
      .values({
        source: opts.source,
        customerName: data.name,
        customerLastName: data.lastName,
        phone: data.phone,
        phoneNormalized: data.phone,
        email: data.email,
        contactVia: data.contactVia,
        deliveryMethod: data.delivery.method,
        deliveryCity: data.delivery.city,
        deliveryCityRef: data.delivery.cityRef,
        deliveryBranch: data.delivery.branch,
        deliveryBranchRef: data.delivery.branchRef,
        deliveryAddress: data.delivery.address,
        paymentMethod: data.payment,
        itemsTotal: totals.itemsTotal,
        total: totals.total,
        customerComment: data.comment,
        ipHash: opts.ipHash ?? null,
        idempotencyKey: opts.idempotencyKey ?? null,
        createdBy: opts.userId ?? null,
        // Замовлення, створене менеджером, уже «переглянуте».
        viewedAt: opts.source === "site" ? null : new Date(),
      })
      .returning({ id: orders.id, number: orders.number });
    await tx.insert(orderItems).values(
      items.map((i, sort) => ({
        orderId: order.id,
        plantId: i.plantId,
        sizeId: i.sizeId,
        name: i.name,
        sizeLabel: i.sizeLabel,
        photoKey: i.photoKey,
        unitPrice: i.unitPrice,
        qty: i.qty,
        isPreorder: i.isPreorder,
        sort,
      })),
    );
    await tx.insert(orderEvents).values({ orderId: order.id, userId: opts.userId ?? null, type: "created", text: opts.eventText });
    return {
      id: order.id,
      number: order.number,
      total: totals.total,
      itemsCount: items.length,
      preorderCount: totals.preorderCount,
    };
  });
}

/** Те саме замовлення вже прийняли (подвійний клік) — повернути його, а не створювати друге. Ключ живе 24 год. */
export async function findByIdempotencyKey(key: string): Promise<OrderCreated | null> {
  const db = getDb();
  const [o] = await db
    .select({ id: orders.id, number: orders.number, total: orders.total })
    .from(orders)
    .where(and(eq(orders.idempotencyKey, key), gt(orders.createdAt, sql`now() - interval '24 hours'`)))
    .limit(1);
  if (!o) return null;
  const items = await db
    .select({ isPreorder: orderItems.isPreorder })
    .from(orderItems)
    .where(eq(orderItems.orderId, o.id));
  return { number: o.number, total: o.total, itemsCount: items.length, preorderCount: items.filter((i) => i.isPreorder).length };
}

/** Скільки замовлень з цієї адреси за останню годину (ліміт — 5). */
export async function recentOrdersFromIp(hash: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.ipHash, hash), gt(orders.createdAt, sql`now() - interval '1 hour'`)));
  return row?.n ?? 0;
}

/** «🌱 Нове замовлення №1043 · Оксана · +380… · 1440 грн · Нова пошта, Львів» + посилання. Без очікування. */
export function notifyNewOrder(o: { number: number; total: number }, data: CleanOrderInput): void {
  const where = [DELIVERY_LABELS[data.delivery.method], data.delivery.city].filter(Boolean).join(", ");
  const text = [
    `🌱 Нове замовлення №${o.number} · ${data.name} · +${data.phone} · ${formatUah(o.total).replace(/ /g, " ")} · ${where}`,
    `${crmPublicUrl()}/orders/${o.number}`,
  ].join("\n");
  void sendTelegram(text);
}
