"use server";

/**
 * Дії із замовленнями. Права перевіряються ТУТ, на сервері, для кожної дії:
 * - Адмін і Менеджер — усе;
 * - Працівник — лише «Позначити зібраним» і «Видано» (самовивіз), нотатки; без сум, товарів і скасування.
 * Кожна зміна — у «Нотатки й історія» (`order_events`) і в журнал дій (`audit_log`).
 * Склад: при підтвердженні списуємо, при скасуванні повертаємо — у тій самій транзакції.
 */

import { revalidatePath } from "next/cache";
import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import {
  auditLog,
  categories,
  getDb,
  orderEvents,
  orderItems,
  orders,
  plantPhotos,
  plantSizes,
  plants,
  type OrderEventType,
  type OrderStatus,
} from "@yaremiya/shared/db";
import { mediaUrl } from "@yaremiya/shared/media";
import { tracksStock } from "@yaremiya/shared/plant-format";
import {
  CANCEL_REASONS,
  DELIVERY_LABELS,
  ORDER_LIMITS,
  PLANT_CATEGORY_SLUGS,
  formatUah,
  isPostDelivery,
  orderSizeLabel,
  validateOrderInput,
  type OrderErrors,
} from "@yaremiya/shared/order-format";
import type { CurrentUser } from "./current-user";
import { insertOrder, resolveItems } from "./order-create";
import type { ProductOption } from "./orders-data";
import { can } from "./permissions";
import { authorizeAction, clientInfo } from "./session";
import { requestSiteRebuild } from "./site-rebuild";

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type ActionResult = { ok: true } | { ok: false; error: string };
export type Shortage = { name: string; sizeLabel: string; need: number; available: number };
export type AdvanceResult = ActionResult | { ok: false; shortage: Shortage[] };

/** Статуси, у яких товари вже взяті зі складу. */
const STOCK_HELD: OrderStatus[] = ["confirmed", "packed", "shipped", "done"];
/** Товари можна змінювати лише до збирання. */
const EDITABLE: OrderStatus[] = ["new", "confirmed"];

class UserError extends Error {}

async function authorizeOrders() {
  return authorizeAction("orders");
}
async function authorizeManage() {
  const user = await authorizeAction("orders");
  if (!can(user.role, "createOrders")) throw new UserError("Немає доступу.");
  return user;
}

/** Помилки для людей — текстом у відповіді; інші — кидаємо далі (буде «Не вдалося зберегти»). */
async function guard<T extends { ok: boolean }>(fn: () => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof UserError) return { ok: false, error: err.message };
    throw err;
  }
}

function refresh(number?: number) {
  revalidatePath("/orders");
  if (number) revalidatePath(`/orders/${number}`);
  revalidatePath("/dashboard");
}

async function audit(db: Db | Tx, userId: number, action: string, target: string, details: Record<string, unknown>) {
  const { ip } = await clientInfo();
  await db.insert(auditLog).values({ userId, action, target, details, ip });
}

async function event(db: Db | Tx, orderId: number, user: CurrentUser | null, type: OrderEventType, text: string) {
  await db.insert(orderEvents).values({ orderId, userId: user?.id ?? null, type, text });
}

async function loadOrder(db: Db | Tx, id: number) {
  const [o] = await db.select().from(orders).where(eq(orders.id, id)).limit(1).for("update");
  if (!o) throw new UserError("Замовлення не знайдено.");
  return o;
}

/** Перерахувати суми після зміни товарів чи доставки. */
async function recalc(tx: Tx, orderId: number) {
  const [o] = await tx.select({ deliveryPrice: orders.deliveryPrice }).from(orders).where(eq(orders.id, orderId));
  const [r] = await tx
    .select({ sum: sql<number>`coalesce(sum(${orderItems.unitPrice} * ${orderItems.qty}), 0)::int` })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  await tx
    .update(orders)
    .set({ itemsTotal: r.sum, total: r.sum + (o.deliveryPrice ?? 0), updatedAt: new Date() })
    .where(eq(orders.id, orderId));
}

/** Чи ведуть залишки для розміру (за правилом `tracksStock`); розмір блокуємо до кінця транзакції. */
async function sizeStock(tx: Tx, sizeId: number | null) {
  if (sizeId === null) return null;
  const [size] = await tx
    .select({ id: plantSizes.id, plantId: plantSizes.plantId, stock: plantSizes.stock })
    .from(plantSizes)
    .where(eq(plantSizes.id, sizeId))
    .for("update");
  if (!size) return null;
  const [plant] = await tx.select({ status: plants.status }).from(plants).where(eq(plants.id, size.plantId));
  const own = await tx.select({ stock: plantSizes.stock, pot: plantSizes.pot, price: plantSizes.price }).from(plantSizes).where(eq(plantSizes.plantId, size.plantId));
  return { ...size, tracked: plant ? tracksStock(plant.status, own) : false };
}

/**
 * Привести «взято зі складу» рядка до потрібної кількості (у статусах, де склад уже списано).
 * Повертає, скільки не вистачило.
 */
async function syncItemStock(tx: Tx, item: { id: number; sizeId: number | null; stockTaken: number; isPreorder: boolean }, wantQty: number) {
  if (item.isPreorder) return 0;
  const size = await sizeStock(tx, item.sizeId);
  // Залишки не ведуть (або розмір видалили) — повертаємо взяте раніше, якщо було, і нічого не беремо.
  const target = size && (size.tracked || item.stockTaken > 0) ? Math.min(wantQty, item.stockTaken + size.stock) : 0;
  const delta = target - item.stockTaken;
  if (delta !== 0 && size) {
    await tx.update(plantSizes).set({ stock: sql`${plantSizes.stock} - ${delta}` }).where(eq(plantSizes.id, size.id));
  }
  if (delta !== 0) await tx.update(orderItems).set({ stockTaken: target }).where(eq(orderItems.id, item.id));
  return size?.tracked ? Math.max(0, wantQty - target) : 0;
}

const itemTitle = (i: { name: string; sizeLabel: string }) => [i.name, i.sizeLabel].filter(Boolean).join(" ");

/* ───── Статуси ───── */

/**
 * Наступний крок: Нове → Підтверджене → Зібране → В дорозі (пошта) → Виконане.
 * Самовивіз і доставка до 10 км: Зібране → Виконане («Видано» / «Доставлено»).
 * Підтвердження списує склад; якщо не вистачає — повертає перелік (`force` — підтвердити все одно).
 */
export async function advanceOrder(orderId: number, opts: { force?: boolean } = {}): Promise<AdvanceResult> {
  return guard(async () => {
    const user = await authorizeOrders();
    const manage = can(user.role, "createOrders");
    const db = getDb();
    let stockChanged = false;
    const result = await db.transaction(async (tx): Promise<AdvanceResult & { number?: number }> => {
      const o = await loadOrder(tx, orderId);
      const now = new Date();
      let next: OrderStatus;
      let text: string;
      const set: Partial<typeof orders.$inferInsert> = {};

      if (o.status === "new") {
        if (!manage) throw new UserError("Підтверджує замовлення менеджер.");
        const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, o.id)).orderBy(asc(orderItems.sort));
        // Спершу перевіряємо, чи всього вистачає.
        const shortage: Shortage[] = [];
        for (const i of items) {
          if (i.isPreorder) continue;
          const size = await sizeStock(tx, i.sizeId);
          if (size?.tracked && size.stock < i.qty) {
            shortage.push({ name: i.name, sizeLabel: i.sizeLabel, need: i.qty, available: size.stock });
          }
        }
        if (shortage.length && !opts.force) return { ok: false, shortage };
        for (const i of items) {
          await syncItemStock(tx, i, i.qty);
          if (i.sizeId !== null && !i.isPreorder) stockChanged = true;
        }
        next = "confirmed";
        set.confirmedAt = now;
        text = shortage.length
          ? `Замовлення підтверджено, хоч на складі бракувало: ${shortage.map((s) => `${itemTitle(s)} (є ${s.available} з ${s.need})`).join(", ")}`
          : "Замовлення підтверджено";
      } else if (o.status === "confirmed") {
        next = "packed";
        set.packedAt = now;
        text = o.deliveryMethod === "pickup" ? "Замовлення зібрано — готове до видачі" : "Замовлення зібрано";
      } else if (o.status === "packed") {
        if (o.deliveryMethod === "pickup") {
          next = "done";
          set.doneAt = now;
          text = "Замовлення видано";
        } else {
          if (!manage) throw new UserError("Відправляє замовлення менеджер.");
          if (o.deliveryMethod === "local") {
            next = "done";
            set.doneAt = now;
            text = "Замовлення доставлено";
          } else {
            if (!o.ttn) throw new UserError("Спершу збережіть номер ТТН.");
            next = "shipped";
            set.shippedAt = now;
            text = `Відправлено: ${DELIVERY_LABELS[o.deliveryMethod]}, ТТН ${o.ttn}`;
          }
        }
      } else if (o.status === "shipped") {
        if (!manage) throw new UserError("Немає доступу.");
        next = "done";
        set.doneAt = now;
        text = "Замовлення виконано";
      } else {
        throw new UserError("Замовлення вже завершене.");
      }

      await tx.update(orders).set({ ...set, status: next, updatedAt: now }).where(eq(orders.id, o.id));
      await event(tx, o.id, user, "status", text);
      await audit(tx, user.id, "order_status", `№${o.number}`, { orderId: o.id, from: o.status, to: next, force: Boolean(opts.force) });
      return { ok: true, number: o.number };
    });
    if (result.ok) {
      refresh(result.number);
      if (stockChanged) {
        revalidatePath("/plants");
        requestSiteRebuild("залишки після підтвердження замовлення");
      }
      return { ok: true } as const;
    }
    return result;
  });
}

export async function cancelOrder(orderId: number, reason: string): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeManage();
    if (!(CANCEL_REASONS as readonly string[]).includes(reason)) throw new UserError("Оберіть причину скасування.");
    const db = getDb();
    let returned = false;
    const number = await db.transaction(async (tx) => {
      const o = await loadOrder(tx, orderId);
      if (o.status === "cancelled" || o.status === "done") throw new UserError("Це замовлення вже не можна скасувати.");
      if (STOCK_HELD.includes(o.status)) {
        const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, o.id));
        for (const i of items) {
          if (i.stockTaken > 0 && i.sizeId !== null) {
            await tx.update(plantSizes).set({ stock: sql`${plantSizes.stock} + ${i.stockTaken}` }).where(eq(plantSizes.id, i.sizeId));
            returned = true;
          }
          if (i.stockTaken > 0) await tx.update(orderItems).set({ stockTaken: 0 }).where(eq(orderItems.id, i.id));
        }
      }
      const now = new Date();
      await tx
        .update(orders)
        .set({ status: "cancelled", cancelReason: reason, cancelledAt: now, updatedAt: now })
        .where(eq(orders.id, o.id));
      await event(tx, o.id, user, "cancelled", `Замовлення скасовано: ${reason}${returned ? ". Товари повернуто на склад" : ""}`);
      await audit(tx, user.id, "order_cancelled", `№${o.number}`, { orderId: o.id, from: o.status, reason, stockReturned: returned });
      return o.number;
    });
    refresh(number);
    if (returned) {
      revalidatePath("/plants");
      requestSiteRebuild("залишки після скасування замовлення");
    }
    return { ok: true } as const;
  });
}

/* ───── Товари в замовленні ───── */

async function loadItem(tx: Tx, itemId: number) {
  const [i] = await tx.select().from(orderItems).where(eq(orderItems.id, itemId)).limit(1);
  if (!i) throw new UserError("Рядок не знайдено.");
  const o = await loadOrder(tx, i.orderId);
  return { item: i, order: o };
}

export async function setItemQty(itemId: number, qty: number): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeManage();
    if (!Number.isInteger(qty) || qty < 1 || qty > ORDER_LIMITS.qty) throw new UserError(`Кількість — від 1 до ${ORDER_LIMITS.qty}.`);
    const db = getDb();
    const number = await db.transaction(async (tx) => {
      const { item, order } = await loadItem(tx, itemId);
      if (!EDITABLE.includes(order.status)) throw new UserError("Товари можна змінювати лише до збирання.");
      if (item.qty === qty) return order.number;
      if (STOCK_HELD.includes(order.status)) await syncItemStock(tx, item, qty);
      await tx.update(orderItems).set({ qty }).where(eq(orderItems.id, item.id));
      await recalc(tx, order.id);
      await event(tx, order.id, user, "items_changed", `Змінено: ${itemTitle(item)} × ${item.qty} → × ${qty}`);
      await audit(tx, user.id, "order_items", `№${order.number}`, { orderId: order.id, itemId, from: item.qty, to: qty });
      return order.number;
    });
    refresh(number);
    return { ok: true } as const;
  });
}

export async function removeItem(itemId: number): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeManage();
    const db = getDb();
    const number = await db.transaction(async (tx) => {
      const { item, order } = await loadItem(tx, itemId);
      if (!EDITABLE.includes(order.status)) throw new UserError("Товари можна змінювати лише до збирання.");
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(orderItems).where(eq(orderItems.orderId, order.id));
      if (n <= 1) throw new UserError("Це останній товар. Якщо замовлення не потрібне — скасуйте його.");
      if (item.stockTaken > 0 && item.sizeId !== null) {
        await tx.update(plantSizes).set({ stock: sql`${plantSizes.stock} + ${item.stockTaken}` }).where(eq(plantSizes.id, item.sizeId));
      }
      await tx.delete(orderItems).where(eq(orderItems.id, item.id));
      await recalc(tx, order.id);
      await event(tx, order.id, user, "items_changed", `Прибрано: ${itemTitle(item)} × ${item.qty}`);
      await audit(tx, user.id, "order_items", `№${order.number}`, { orderId: order.id, removed: itemTitle(item), qty: item.qty });
      return order.number;
    });
    refresh(number);
    return { ok: true } as const;
  });
}

export async function addItem(orderId: number, sizeId: number, qty: number): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeManage();
    if (!Number.isInteger(qty) || qty < 1 || qty > ORDER_LIMITS.qty) throw new UserError(`Кількість — від 1 до ${ORDER_LIMITS.qty}.`);
    const db = getDb();
    const number = await db.transaction(async (tx) => {
      const order = await loadOrder(tx, orderId);
      if (!EDITABLE.includes(order.status)) throw new UserError("Товари можна змінювати лише до збирання.");
      const [row] = await tx
        .select({ size: plantSizes, plantName: plants.name, status: plants.status, categorySlug: categories.slug })
        .from(plantSizes)
        .innerJoin(plants, eq(plants.id, plantSizes.plantId))
        .innerJoin(categories, eq(categories.id, plants.categoryId))
        .where(and(eq(plantSizes.id, sizeId), isNull(plants.archivedAt)))
        .limit(1);
      if (!row) throw new UserError("Товар не знайдено.");
      const label = orderSizeLabel(row.size.pot, PLANT_CATEGORY_SLUGS.includes(row.categorySlug));
      const [same] = await tx.select().from(orderItems).where(and(eq(orderItems.orderId, order.id), eq(orderItems.sizeId, sizeId))).limit(1);
      let item = same;
      if (same) {
        await tx.update(orderItems).set({ qty: same.qty + qty }).where(eq(orderItems.id, same.id));
      } else {
        const [photo] = await tx
          .select({ fileKey: plantPhotos.fileKey })
          .from(plantPhotos)
          .where(eq(plantPhotos.plantId, row.size.plantId))
          .orderBy(asc(plantPhotos.sort), asc(plantPhotos.id))
          .limit(1);
        const [{ max }] = await tx.select({ max: sql<number>`coalesce(max(${orderItems.sort}), -1)::int` }).from(orderItems).where(eq(orderItems.orderId, order.id));
        [item] = await tx
          .insert(orderItems)
          .values({
            orderId: order.id,
            plantId: row.size.plantId,
            sizeId,
            name: row.plantName,
            sizeLabel: label,
            photoKey: photo?.fileKey ?? null,
            unitPrice: row.size.price,
            qty,
            isPreorder: row.status === "preorder",
            sort: max + 1,
          })
          .returning();
      }
      if (STOCK_HELD.includes(order.status)) await syncItemStock(tx, item, (same?.qty ?? 0) + qty);
      await recalc(tx, order.id);
      await event(tx, order.id, user, "items_changed", `Додано: ${row.plantName} ${label} × ${qty}`);
      await audit(tx, user.id, "order_items", `№${order.number}`, { orderId: order.id, added: `${row.plantName} ${label}`, qty });
      return order.number;
    });
    refresh(number);
    return { ok: true } as const;
  });
}

/** Ціна передзамовлення (менеджер вписує навесні). Порожньо — «ціни ще немає». */
export async function setItemPrice(itemId: number, price: number | null): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeManage();
    if (price !== null && (!Number.isInteger(price) || price < 0 || price > 1_000_000)) throw new UserError("Ціна — ціле число гривень.");
    const db = getDb();
    const number = await db.transaction(async (tx) => {
      const { item, order } = await loadItem(tx, itemId);
      if (order.status === "done" || order.status === "cancelled") throw new UserError("Замовлення вже завершене.");
      if (!item.isPreorder) throw new UserError("Ціну змінюють лише для передзамовлення.");
      if (item.unitPrice === price) return order.number;
      await tx.update(orderItems).set({ unitPrice: price }).where(eq(orderItems.id, item.id));
      await recalc(tx, order.id);
      await event(tx, order.id, user, "items_changed", `Ціна передзамовлення: ${itemTitle(item)} — ${price === null ? "без ціни" : formatUah(price)}`);
      await audit(tx, user.id, "order_items", `№${order.number}`, { orderId: order.id, itemId, priceFrom: item.unitPrice, priceTo: price });
      return order.number;
    });
    refresh(number);
    return { ok: true } as const;
  });
}

/* ───── Доставка, оплата, ТТН, нотатки ───── */

export async function setDeliveryPrice(orderId: number, price: number | null): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeManage();
    if (price !== null && (!Number.isInteger(price) || price < 0 || price > 100_000)) throw new UserError("Сума — ціле число гривень.");
    const db = getDb();
    const number = await db.transaction(async (tx) => {
      const o = await loadOrder(tx, orderId);
      if (o.deliveryMethod !== "local") throw new UserError("Ціну доставки задаємо лише для доставки до 10 км.");
      if (o.status === "cancelled") throw new UserError("Замовлення скасоване.");
      if (o.deliveryPrice === price) return o.number;
      await tx.update(orders).set({ deliveryPrice: price }).where(eq(orders.id, o.id));
      await recalc(tx, o.id);
      await event(tx, o.id, user, "items_changed", `Доставка: ${price ? formatUah(price) : "безкоштовно"}`);
      await audit(tx, user.id, "order_delivery_price", `№${o.number}`, { orderId: o.id, from: o.deliveryPrice, to: price });
      return o.number;
    });
    refresh(number);
    return { ok: true } as const;
  });
}

export async function setPaid(orderId: number, paid: boolean): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeManage();
    const db = getDb();
    const number = await db.transaction(async (tx) => {
      const o = await loadOrder(tx, orderId);
      if (o.isPaid === paid) return o.number;
      await tx.update(orders).set({ isPaid: paid, paidAt: paid ? new Date() : null, updatedAt: new Date() }).where(eq(orders.id, o.id));
      await event(tx, o.id, user, "paid", paid ? `Позначено: оплачено (${formatUah(o.total)})` : "Позначено: не оплачено");
      await audit(tx, user.id, "order_paid", `№${o.number}`, { orderId: o.id, paid, total: o.total });
      return o.number;
    });
    refresh(number);
    return { ok: true } as const;
  });
}

export async function setTtn(orderId: number, ttnRaw: string): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeManage();
    const ttn = ttnRaw.replace(/\s/g, "").toUpperCase();
    if (ttn && !/^[0-9A-Z]{8,25}$/.test(ttn)) throw new UserError("Схоже, в номері ТТН помилка.");
    const db = getDb();
    const number = await db.transaction(async (tx) => {
      const o = await loadOrder(tx, orderId);
      if (!isPostDelivery(o.deliveryMethod)) throw new UserError("ТТН — лише для доставки поштою.");
      if ((o.ttn ?? "") === ttn) return o.number;
      await tx.update(orders).set({ ttn: ttn || null, updatedAt: new Date() }).where(eq(orders.id, o.id));
      await event(tx, o.id, user, "ttn", ttn ? `ТТН: ${ttn}` : "ТТН прибрано");
      await audit(tx, user.id, "order_ttn", `№${o.number}`, { orderId: o.id, from: o.ttn, to: ttn || null });
      return o.number;
    });
    refresh(number);
    return { ok: true } as const;
  });
}

export async function addNote(orderId: number, textRaw: string): Promise<ActionResult> {
  return guard(async () => {
    const user = await authorizeOrders();
    const text = textRaw.trim().slice(0, 1000);
    if (!text) throw new UserError("Напишіть нотатку.");
    const db = getDb();
    const [o] = await db.select({ id: orders.id, number: orders.number, status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!o) throw new UserError("Замовлення не знайдено.");
    if (user.role === "worker" && !["confirmed", "packed"].includes(o.status)) throw new UserError("Немає доступу.");
    await event(db, o.id, user, "note", text);
    refresh(o.number);
    return { ok: true } as const;
  });
}

/* ───── Пошук товарів і нове замовлення вручну ───── */

export async function searchProducts(q: string): Promise<(ProductOption & { slug: string })[]> {
  await authorizeManage();
  const query = q.trim().slice(0, 60);
  const db = getDb();
  const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const rows = await db
    .select({ id: plants.id, slug: plants.slug, name: plants.name, status: plants.status, categorySlug: categories.slug })
    .from(plants)
    .innerJoin(categories, eq(categories.id, plants.categoryId))
    .where(and(isNull(plants.archivedAt), query ? or(ilike(plants.name, like), ilike(plants.latinName, like)) : undefined))
    .orderBy(asc(plants.sort), asc(plants.name))
    .limit(12);
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const [sizes, photos] = await Promise.all([
    db.select().from(plantSizes).where(inArray(plantSizes.plantId, ids)).orderBy(asc(plantSizes.sort), asc(plantSizes.id)),
    db.select({ plantId: plantPhotos.plantId, fileKey: plantPhotos.fileKey }).from(plantPhotos).where(inArray(plantPhotos.plantId, ids)).orderBy(asc(plantPhotos.sort)),
  ]);
  return rows.map((r) => {
    const own = sizes.filter((s) => s.plantId === r.id);
    const tracked = tracksStock(r.status, own);
    const photo = photos.find((p) => p.plantId === r.id);
    return {
      plantId: r.id,
      slug: r.slug,
      name: r.name,
      status: r.status,
      photo: photo ? mediaUrl(photo.fileKey, 400) : null,
      sizes: own.map((s) => ({
        id: s.id,
        label: orderSizeLabel(s.pot, PLANT_CATEGORY_SLUGS.includes(r.categorySlug)),
        price: s.price,
        stock: tracked ? s.stock : null,
      })),
    };
  });
}

export type ManualOrderResult = { ok: true; number: number } | { ok: false; errors: OrderErrors; error?: string };

/** Нове замовлення з телефону (`source = phone`). Ті самі перевірки, що й на сайті; залишки перевіряються при підтвердженні. */
export async function createManualOrder(input: unknown): Promise<ManualOrderResult> {
  const user = await authorizeManage();
  const parsed = validateOrderInput(input);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const resolved = await resolveItems(parsed.data.items, "crm");
  if (!resolved.ok) return { ok: false, errors: { items: "Деяких товарів уже немає (в архіві). Оновіть список." } };
  const created = await insertOrder({
    data: parsed.data,
    items: resolved.items,
    source: "phone",
    userId: user.id,
    eventText: "Замовлення додано вручну (з телефону)",
  });
  await audit(getDb(), user.id, "order_created", `№${created.number}`, { orderId: created.id, source: "phone", total: created.total });
  refresh(created.number);
  return { ok: true, number: created.number };
}

