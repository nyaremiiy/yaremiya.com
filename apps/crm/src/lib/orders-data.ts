/**
 * Замовлення: читання для списку, картки, меню й дашборду. Лише на сервері.
 * Працівник отримує урізані дані вже тут (без сум і контактів, крім імені) —
 * у браузер вони навіть не потрапляють.
 */

import { cache } from "react";
import { and, asc, desc, eq, gte, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import {
  getDb,
  orderEvents,
  orderItems,
  orders,
  plantSizes,
  plants,
  users,
  type ContactVia,
  type DeliveryMethod,
  type OrderSource,
  type OrderStatus,
  type PaymentMethod,
} from "@yaremiya/shared/db";
import { mediaUrl } from "@yaremiya/shared/media";
import { tracksStock } from "@yaremiya/shared/plant-format";
import { DELIVERY_LABELS, formatPhone } from "@yaremiya/shared/order-format";
import type { Role } from "./permissions";

const TIME_ZONE = "Europe/Kyiv";
export const PAGE_SIZE = 30;

export type OrdersTab = "new" | "work" | "done" | "cancelled" | "all";
export const ORDER_TABS: { id: OrdersTab; label: string }[] = [
  { id: "new", label: "Нові" },
  { id: "work", label: "В роботі" },
  { id: "done", label: "Виконані" },
  { id: "cancelled", label: "Скасовані" },
  { id: "all", label: "Усі" },
];
const TAB_STATUSES: Record<OrdersTab, OrderStatus[] | null> = {
  new: ["new"],
  work: ["confirmed", "packed", "shipped"],
  done: ["done"],
  cancelled: ["cancelled"],
  all: null,
};
/** Працівник бачить лише підтверджені й зібрані («Видача»). */
export const WORKER_STATUSES: OrderStatus[] = ["confirmed", "packed"];

export const SOURCE_LABELS: Record<OrderSource, string> = { site: "Сайт", phone: "Телефон", manual: "Вручну" };

export const isTab = (v: unknown): v is OrdersTab => ORDER_TABS.some((t) => t.id === v);

/* ───── Час ───── */

const kyivDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(d);
const kyivTime = (d: Date) =>
  new Intl.DateTimeFormat("uk-UA", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE }).format(d);

/** «Сьогодні, 20:14» · «Вчора, 18:40» · «2 грудня». */
export function orderWhen(d: Date, now = new Date()): string {
  if (kyivDay(d) === kyivDay(now)) return `Сьогодні, ${kyivTime(d)}`;
  if (kyivDay(d) === kyivDay(new Date(now.getTime() - 864e5))) return `Вчора, ${kyivTime(d)}`;
  return new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", timeZone: TIME_ZONE }).format(d);
}

/** Для стрічки історії: «20:14» сьогодні, інакше «2 груд., 20:14». */
export function eventWhen(d: Date, now = new Date()): string {
  if (kyivDay(d) === kyivDay(now)) return kyivTime(d);
  const day = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", timeZone: TIME_ZONE }).format(d);
  return `${day}, ${kyivTime(d)}`;
}

/* ───── Отримання коротко ───── */

/** «№12» з «Відділення №12 (до 30 кг): вул. …»; інакше — сам текст. */
function branchShort(branch: string | null): string {
  if (!branch) return "";
  const m = branch.match(/№\s?\d+/);
  return m ? m[0].replace(/\s/, "") : branch;
}

export function deliveryShort(o: { deliveryMethod: DeliveryMethod; deliveryCity: string | null; deliveryBranch: string | null }): string {
  switch (o.deliveryMethod) {
    case "pickup":
      return "Самовивіз";
    case "local":
      return ["Доставка", o.deliveryCity].filter(Boolean).join(" · ");
    default:
      return [DELIVERY_LABELS[o.deliveryMethod], [o.deliveryCity, branchShort(o.deliveryBranch)].filter(Boolean).join(", ")]
        .filter(Boolean)
        .join(" · ");
  }
}

/* ───── Лічильники ───── */

export async function getOrderCounts(): Promise<Record<OrdersTab, number> & { issue: number }> {
  const rows = await getDb()
    .select({ status: orders.status, n: sql<number>`count(*)::int` })
    .from(orders)
    .groupBy(orders.status);
  const by = (s: OrderStatus[]) => rows.filter((r) => s.includes(r.status)).reduce((a, r) => a + r.n, 0);
  return {
    new: by(["new"]),
    work: by(["confirmed", "packed", "shipped"]),
    done: by(["done"]),
    cancelled: by(["cancelled"]),
    all: rows.reduce((a, r) => a + r.n, 0),
    issue: by(WORKER_STATUSES),
  };
}

/** Лічильники в меню (кожна сторінка CRM). Без бази — без лічильників, сторінка не падає. */
export const getNavBadges = cache(async () => {
  try {
    const c = await getOrderCounts();
    return { orders: c.new, issue: c.issue };
  } catch {
    return { orders: 0, issue: 0 };
  }
});

/* ───── Список ───── */

export type OrderRow = {
  id: number;
  number: number;
  when: string;
  source: string;
  status: OrderStatus;
  unseen: boolean;
  customerName: string;
  /** null — Працівнику не показуємо. */
  phone: string | null;
  photos: (string | null)[];
  itemsText: string;
  preorderText: string | null;
  deliveryMethod: DeliveryMethod;
  deliveryText: string;
  total: number | null;
  isPaid: boolean | null;
};

function searchCondition(q: string): SQL | undefined {
  const query = q.trim().slice(0, 80);
  if (!query) return undefined;
  const conds: SQL[] = [];
  const digits = query.replace(/\D/g, "");
  if (/^\s*№?\s*\d{1,7}\s*$/.test(query)) conds.push(eq(orders.number, Number(digits)));
  if (digits.length >= 3) {
    // «093 830…» → без нуля спереду теж знайде «380 93 830…».
    conds.push(sql`${orders.phoneNormalized} LIKE ${`%${digits.replace(/^0/, "")}%`}`);
  }
  if (/\p{L}/u.test(query)) {
    const like = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    conds.push(ilike(orders.customerName, like), ilike(orders.customerLastName, like));
    conds.push(
      sql`EXISTS (SELECT 1 FROM ${orderItems} WHERE ${orderItems.orderId} = ${orders.id} AND ${orderItems.name} ILIKE ${like})`,
    );
  }
  return conds.length ? or(...conds) : sql`false`;
}

export async function getOrdersList(opts: { role: Role; tab: OrdersTab; q: string; page: number }) {
  const db = getDb();
  const worker = opts.role === "worker";
  const statuses = worker ? WORKER_STATUSES : TAB_STATUSES[opts.tab];
  const where = and(statuses ? inArray(orders.status, statuses) : undefined, worker ? undefined : searchCondition(opts.q));

  const [{ n: total }] = await db.select({ n: sql<number>`count(*)::int` }).from(orders).where(where);
  const page = Math.max(1, Math.min(opts.page, Math.max(1, Math.ceil(total / PAGE_SIZE))));
  const list = await db
    .select()
    .from(orders)
    .where(where)
    // Працівнику — найстаріші спершу (черга); іншим — свіжі зверху.
    .orderBy(worker ? asc(orders.createdAt) : desc(orders.createdAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const ids = list.map((o) => o.id);
  const items = ids.length
    ? await db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.sort), asc(orderItems.id))
    : [];

  const now = new Date();
  const rows: OrderRow[] = list.map((o) => {
    const own = items.filter((i) => i.orderId === o.id);
    const regular = own.filter((i) => !i.isPreorder);
    const pre = own.filter((i) => i.isPreorder);
    const line = (i: (typeof own)[number]) => (i.qty > 1 ? `${i.name} × ${i.qty}` : i.name);
    return {
      id: o.id,
      number: o.number,
      when: orderWhen(o.createdAt, now),
      source: SOURCE_LABELS[o.source],
      status: o.status,
      unseen: !worker && o.viewedAt === null,
      customerName: o.customerName,
      phone: worker ? null : formatPhone(o.phoneNormalized),
      photos: own.slice(0, 2).map((i) => (i.photoKey ? mediaUrl(i.photoKey, 400) : null)),
      itemsText: (regular.length ? regular : pre).map(line).join(", "),
      preorderText: regular.length && pre.length ? pre.map(line).join(", ") : null,
      deliveryMethod: o.deliveryMethod,
      deliveryText: deliveryShort(o),
      total: worker ? null : o.total,
      isPaid: worker ? null : o.isPaid,
    };
  });

  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/* ───── Картка ───── */

export type OrderDetailItem = {
  id: number;
  name: string;
  sizeLabel: string;
  photo: string | null;
  unitPrice: number | null;
  qty: number;
  isPreorder: boolean;
  /** Залишок на складі зараз, якщо залишки для товару ведуть; інакше null. */
  stock: number | null;
  stockTaken: number;
  plantId: number | null;
};

export type OrderDetail = {
  id: number;
  number: number;
  status: OrderStatus;
  source: OrderSource;
  sourceLabel: string;
  when: string;
  createdAt: string;
  customerName: string;
  customerLastName: string | null;
  /** Нижче — null для Працівника. */
  phone: string | null;
  phoneDigits: string | null;
  email: string | null;
  contactVia: ContactVia | null;
  deliveryMethod: DeliveryMethod;
  deliveryCity: string | null;
  deliveryBranch: string | null;
  deliveryAddress: string | null;
  ttn: string | null;
  deliveryPrice: number | null;
  paymentMethod: PaymentMethod | null;
  isPaid: boolean | null;
  itemsTotal: number | null;
  total: number | null;
  customerComment: string | null;
  cancelReason: string | null;
  items: OrderDetailItem[];
  events: { id: number; when: string; text: string; author: string | null; type: string }[];
  previous: { count: number; sum: number } | null;
};

const ROLE_SHORT: Record<string, string> = { admin: "адмін", manager: "менеджер", worker: "працівник" };

export async function getOrderDetail(number: number, role: Role): Promise<OrderDetail | null> {
  if (!Number.isInteger(number)) return null;
  const db = getDb();
  const [o] = await db.select().from(orders).where(eq(orders.number, number)).limit(1);
  if (!o) return null;
  const worker = role === "worker";
  if (worker && !WORKER_STATUSES.includes(o.status)) return null;

  const [items, events] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, o.id)).orderBy(asc(orderItems.sort), asc(orderItems.id)),
    db
      .select({
        id: orderEvents.id,
        type: orderEvents.type,
        text: orderEvents.text,
        createdAt: orderEvents.createdAt,
        userName: users.name,
        userRole: users.role,
      })
      .from(orderEvents)
      .leftJoin(users, eq(users.id, orderEvents.userId))
      .where(eq(orderEvents.orderId, o.id))
      .orderBy(desc(orderEvents.createdAt), desc(orderEvents.id)),
  ]);

  // Залишки зараз — для «на складі: N» (лише якщо для товару їх ведуть).
  const plantIds = [...new Set(items.map((i) => i.plantId).filter((v): v is number => v !== null))];
  const stockRows = plantIds.length
    ? await db
        .select({ id: plantSizes.id, plantId: plantSizes.plantId, stock: plantSizes.stock, price: plantSizes.price, pot: plantSizes.pot, status: plants.status })
        .from(plantSizes)
        .innerJoin(plants, eq(plants.id, plantSizes.plantId))
        .where(inArray(plantSizes.plantId, plantIds))
    : [];

  let previous: OrderDetail["previous"] = null;
  if (!worker) {
    const [p] = await db
      .select({ n: sql<number>`count(*)::int`, sum: sql<number>`coalesce(sum(${orders.total}), 0)::int` })
      .from(orders)
      .where(and(eq(orders.phoneNormalized, o.phoneNormalized), ne(orders.id, o.id), ne(orders.status, "cancelled")));
    previous = { count: p.n, sum: p.sum };
  }

  const now = new Date();
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    source: o.source,
    sourceLabel: o.source === "site" ? "з сайту" : o.source === "phone" ? "з телефону" : "вручну",
    when: orderWhen(o.createdAt, now),
    createdAt: o.createdAt.toISOString(),
    customerName: o.customerName,
    customerLastName: worker ? null : o.customerLastName,
    phone: worker ? null : formatPhone(o.phoneNormalized),
    phoneDigits: worker ? null : o.phoneNormalized,
    email: worker ? null : o.email,
    contactVia: worker ? null : o.contactVia,
    deliveryMethod: o.deliveryMethod,
    deliveryCity: o.deliveryCity,
    deliveryBranch: worker ? null : o.deliveryBranch,
    deliveryAddress: worker ? null : o.deliveryAddress,
    ttn: worker ? null : o.ttn,
    deliveryPrice: worker ? null : o.deliveryPrice,
    paymentMethod: worker ? null : o.paymentMethod,
    isPaid: worker ? null : o.isPaid,
    itemsTotal: worker ? null : o.itemsTotal,
    total: worker ? null : o.total,
    customerComment: worker ? null : o.customerComment,
    cancelReason: o.cancelReason,
    items: items.map((i) => {
      const own = stockRows.filter((s) => s.plantId === i.plantId);
      const size = own.find((s) => s.id === i.sizeId);
      const tracked = size ? tracksStock(size.status, own) : false;
      return {
        id: i.id,
        name: i.name,
        sizeLabel: i.sizeLabel,
        photo: i.photoKey ? mediaUrl(i.photoKey, 400) : null,
        unitPrice: worker ? null : i.unitPrice,
        qty: i.qty,
        isPreorder: i.isPreorder,
        stock: tracked && size ? size.stock : null,
        stockTaken: i.stockTaken,
        plantId: i.plantId,
      };
    }),
    events: events.map((e) => ({
        id: e.id,
        when: eventWhen(e.createdAt, now),
        text: worker ? e.text.replace(/\d[\d\s]*\s?грн/g, "…") : e.text,
        author: e.userName ? `${e.userName} (${ROLE_SHORT[e.userRole ?? ""] ?? ""})` : null,
        type: e.type,
    })),
    previous,
  };
}

/* ───── Пошук товарів (додати в замовлення) ───── */

export type ProductOption = {
  plantId: number;
  name: string;
  status: string;
  photo: string | null;
  sizes: { id: number; label: string; price: number | null; stock: number | null }[];
};

/* ───── Дашборд ───── */

/** Початок сьогодні й тижня (понеділок) за київським часом. */
function kyivStarts(now = new Date()) {
  const day = kyivDay(now); // YYYY-MM-DD
  // Київ: UTC+2 / UTC+3 — зсув беремо з Intl (не залежить від часового поясу сервера).
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "shortOffset" }).formatToParts(now);
  const off = parts.find((p) => p.type === "timeZoneName")?.value.match(/GMT([+-]\d+)/)?.[1] ?? "+2";
  const today = new Date(`${day}T00:00:00${off.startsWith("-") ? "-" : "+"}${String(Math.abs(Number(off))).padStart(2, "0")}:00`);
  const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = понеділок
  const week = new Date(today.getTime() - weekday * 864e5);
  return { today, week };
}

export async function getOrderMetrics() {
  const db = getDb();
  const { today, week } = kyivStarts();
  // У сирих sql`` дата йде в базу як є — драйвер не вміє Date, тому передаємо рядок ISO.
  const todayIso = sql`${today.toISOString()}::timestamptz`;
  const weekIso = sql`${week.toISOString()}::timestamptz`;
  const counts = await getOrderCounts();
  const [r] = await db
    .select({
      newToday: sql<number>`count(*) FILTER (WHERE ${orders.createdAt} >= ${todayIso})::int`,
      sumToday: sql<number>`coalesce(sum(${orders.total}) FILTER (WHERE ${orders.createdAt} >= ${todayIso}), 0)::int`,
      sumWeek: sql<number>`coalesce(sum(${orders.total}) FILTER (WHERE ${orders.createdAt} >= ${weekIso}), 0)::int`,
      countWeek: sql<number>`count(*) FILTER (WHERE ${orders.createdAt} >= ${weekIso})::int`,
    })
    .from(orders)
    .where(and(ne(orders.status, "cancelled"), gte(orders.createdAt, week < today ? week : today)));
  return { ...counts, newToday: r.newToday, sumToday: r.sumToday, sumWeek: r.sumWeek, countWeek: r.countWeek };
}

/** Останні замовлення для дашборду. */
export async function getRecentOrdersFromDb(limit = 5) {
  const db = getDb();
  const list = await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(limit);
  const ids = list.map((o) => o.id);
  const items = ids.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.sort)) : [];
  const now = new Date();
  return list.map((o) => ({
    id: o.id,
    number: o.number,
    client: o.customerName,
    date: orderWhen(o.createdAt, now),
    plants: items
      .filter((i) => i.orderId === o.id)
      .map((i) => `${i.name}${i.sizeLabel ? ` ${i.sizeLabel}` : ""} ×${i.qty}`)
      .join(", "),
    total: o.total,
    status: o.status,
    pickup: o.deliveryMethod === "pickup",
  }));
}

/** Працівник: що зібрати й видати (підтверджені й зібрані), найстаріші спершу. */
export async function getWorkerQueue(limit = 5) {
  const db = getDb();
  const list = await db
    .select()
    .from(orders)
    .where(inArray(orders.status, WORKER_STATUSES))
    .orderBy(asc(orders.createdAt))
    .limit(limit);
  const ids = list.map((o) => o.id);
  const items = ids.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.sort)) : [];
  const [{ n: pickupsReady }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(eq(orders.status, "packed"), eq(orders.deliveryMethod, "pickup")));
  return {
    orders: list.map((o) => ({
      id: o.id,
      number: o.number,
      status: o.status,
      client: o.customerName,
      items: items
        .filter((i) => i.orderId === o.id)
        .map((i) => `${i.name}${i.sizeLabel ? ` ${i.sizeLabel}` : ""} × ${i.qty}`)
        .join(", "),
      delivery: deliveryShort(o),
      deliveryMethod: o.deliveryMethod,
    })),
    pickupsReady,
  };
}

/** Відкрили картку — більше не «нове непереглянуте» (червона крапка зникає). Працівник не рахується. */
export async function markOrderViewed(id: number): Promise<void> {
  await getDb()
    .update(orders)
    .set({ viewedAt: new Date() })
    .where(and(eq(orders.id, id), sql`${orders.viewedAt} IS NULL`));
}
