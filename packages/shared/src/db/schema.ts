/**
 * Структура бази даних ЯРЕМІЇ — ЄДИНЕ місце, де її описано.
 *
 * Змінюємо лише так: правка цього файлу → `pnpm db:generate` → новий файл
 * міграції в `packages/shared/drizzle/` → коміт. Базу вручну не чіпаємо.
 */

import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("user_role", ["admin", "manager", "worker"]);

/** Люди, які працюють у CRM. Реєстрації немає — додає лише адміністратор. */
export const users = pgTable(
  "users",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** Завжди малими літерами; латиниця, цифри, `_` `.` `-`, 3–32 символи. */
    login: text("login").notNull(),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    role: roleEnum("role").notNull(),
    /** Лише хеш (argon2id). Сам пароль ніде не зберігається. */
    passwordHash: text("password_hash").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    /** Хто додав; порожнє — створено командою на сервері. */
    createdBy: integer("created_by").references((): AnyPgColumn => users.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    uniqueIndex("users_login_lower_idx").on(sql`lower(${t.login})`),
    check("users_login_format", sql`${t.login} ~ '^[a-z0-9_.-]{3,32}$'`),
  ],
);

/** Відкриті входи. `id` — хеш (SHA-256) випадкового токена з cookie, не сам токен. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    userAgent: text("user_agent"),
    ip: text("ip"),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId), index("sessions_expires_at_idx").on(t.expiresAt)],
);

/**
 * Журнал дій: входи, невдалі спроби, виходи, зміни користувачів.
 * Паролів і токенів тут ніколи немає. Невдалі спроби входу звідси ж
 * рахує захист від підбору пароля (працює й після перезапуску).
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    /** Порожнє — для невдалого входу або дії з командного рядка. */
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    /** login, login_failed, logout, user_created, role_changed, password_set, user_disabled, user_enabled… */
    action: text("action").notNull(),
    /** Що саме змінили; для входу — логін (малими літерами). */
    target: text("target"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    ip: text("ip"),
  },
  (t) => [
    index("audit_log_at_idx").on(t.at),
    index("audit_log_action_at_idx").on(t.action, t.at),
    index("audit_log_user_id_idx").on(t.userId),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type AuditEntry = typeof auditLog.$inferInsert;
export type Role = (typeof roleEnum.enumValues)[number];

/* ───── Рослини (товари магазину; спільні для CRM і сайту) ───── */

export const plantStatusEnum = pgEnum("plant_status", ["in_stock", "low", "preorder"]);

export const categories = pgTable("categories", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
});

/** Умови вирощування (позначки в CRM). */
export type PlantConditions = {
  sun?: boolean;
  partShade?: boolean;
  hardy?: boolean;
};

/** Характеристика товару (блок 2×2 на сторінці товару): «Світло» — «повне сонце». До 4 штук. */
export type PlantSpec = { label: string; value: string };

/**
 * Рослини не видаляються — лише архівуються (`archived_at`).
 * На сайті показуються лише `is_visible = true` і без `archived_at`.
 */
export const plants = pgTable(
  "plants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** Для адреси на сайті: з назви транслітом, унікальний. */
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    latinName: text("latin_name"),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    /** Для картки каталогу. */
    shortDescription: text("short_description"),
    description: text("description"),
    care: text("care"),
    status: plantStatusEnum("status").notNull().default("in_stock"),
    isVisible: boolean("is_visible").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Місяці продажу, 0 = січень. */
    seasonMonths: integer("season_months").array().notNull().default(sql`'{}'::integer[]`),
    conditions: jsonb("conditions").$type<PlantConditions>().notNull().default({}),
    /** Характеристики для сторінки товару (до 4). Порожньо — сайт збирає їх з `conditions` і `season_months`. */
    specs: jsonb("specs").$type<PlantSpec[]>().notNull().default([]),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    index("plants_category_idx").on(t.categoryId),
    check("plants_slug_format", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
  ],
);

/** Розміри: горщик, висота, ціна, залишок. */
export const plantSizes = pgTable(
  "plant_sizes",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    plantId: integer("plant_id")
      .notNull()
      .references(() => plants.id, { onDelete: "cascade" }),
    /** «0,5 л», «касета». */
    pot: text("pot").notNull(),
    /** «10–15 см». */
    height: text("height"),
    /** Гривні, ціле; порожнє — «ціна навесні». */
    price: integer("price"),
    /** Порожнє або «шт» — для «/шт» на сайті. */
    unit: text("unit"),
    stock: integer("stock").notNull().default(0),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [
    index("plant_sizes_plant_idx").on(t.plantId),
    check("plant_sizes_stock_nonnegative", sql`${t.stock} >= 0`),
    check("plant_sizes_price_nonnegative", sql`${t.price} IS NULL OR ${t.price} >= 0`),
  ],
);

/** Фото: файли лежать у UPLOADS_DIR (поза репозиторієм), тут — лише шлях. */
export const plantPhotos = pgTable(
  "plant_photos",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    plantId: integer("plant_id")
      .notNull()
      .references(() => plants.id, { onDelete: "cascade" }),
    /** Основа шляху без розміру: `plants/12/ab12cd` → файли `…-1600.webp`, `…-800.webp`, `…-400.webp`. */
    fileKey: text("file_key").notNull(),
    alt: text("alt"),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    /** 0 — головне. */
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("plant_photos_plant_idx").on(t.plantId)],
);

/**
 * Рекомендації на сторінці товару («Знадобиться для догляду» / «Для яких рослин»), вибрані вручну.
 * Поки таблиця порожня для товару — діють правила з `apps/site/src/config/site.ts` (`relatedRules`).
 */
export const plantRelated = pgTable(
  "plant_related",
  {
    plantId: integer("plant_id")
      .notNull()
      .references(() => plants.id, { onDelete: "cascade" }),
    relatedId: integer("related_id")
      .notNull()
      .references(() => plants.id, { onDelete: "cascade" }),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.plantId, t.relatedId] }),
    index("plant_related_related_idx").on(t.relatedId),
    check("plant_related_not_self", sql`${t.plantId} <> ${t.relatedId}`),
  ],
);

export type Category = typeof categories.$inferSelect;
export type Plant = typeof plants.$inferSelect;
export type PlantSize = typeof plantSizes.$inferSelect;
export type PlantPhoto = typeof plantPhotos.$inferSelect;
export type PlantStatus = (typeof plantStatusEnum.enumValues)[number];

/* ───── Замовлення (з кошика сайту й додані вручну в CRM) ───── */

export const orderStatusEnum = pgEnum("order_status", ["new", "confirmed", "packed", "shipped", "done", "cancelled"]);
export const orderSourceEnum = pgEnum("order_source", ["site", "phone", "manual"]);
export const contactViaEnum = pgEnum("order_contact_via", ["call", "viber", "telegram", "whatsapp"]);
export const deliveryMethodEnum = pgEnum("order_delivery_method", ["pickup", "local", "nova_poshta", "ukrposhta"]);
export const paymentMethodEnum = pgEnum("order_payment_method", ["cod", "iban"]);
export const orderEventTypeEnum = pgEnum("order_event_type", [
  "created",
  "status",
  "items_changed",
  "paid",
  "note",
  "ttn",
  "cancelled",
]);

/** Номери замовлень для людей («№1043») — окрема послідовність, від 1001. */
export const orderNumberSeq = pgSequence("order_number_seq", { startWith: 1001, minValue: 1001 });

/**
 * Замовлення. Суми — цілі гривні, як і ціни (`plant_sizes.price`).
 * Контакти покупців — лише тут (у CRM); на сайт і в збірку вони не потрапляють.
 */
export const orders = pgTable(
  "orders",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    number: integer("number")
      .notNull()
      .unique()
      .default(sql`nextval('order_number_seq')`),
    status: orderStatusEnum("status").notNull().default("new"),
    source: orderSourceEnum("source").notNull().default("site"),
    customerName: text("customer_name").notNull(),
    /** Прізвище — для отримання на пошті. */
    customerLastName: text("customer_last_name"),
    phone: text("phone").notNull(),
    /** `380XXXXXXXXX` — для пошуку й «Раніше: N замовлень». */
    phoneNormalized: text("phone_normalized").notNull(),
    email: text("email"),
    contactVia: contactViaEnum("contact_via").notNull().default("call"),
    deliveryMethod: deliveryMethodEnum("delivery_method").notNull(),
    deliveryCity: text("delivery_city"),
    /** Ref міста в Новій пошті (якщо вибрали з підказок). */
    deliveryCityRef: text("delivery_city_ref"),
    deliveryBranch: text("delivery_branch"),
    deliveryBranchRef: text("delivery_branch_ref"),
    deliveryAddress: text("delivery_address"),
    ttn: text("ttn"),
    /** Гривні; порожнє — «за тарифом перевізника» (пошта) або безкоштовно (самовивіз, до 10 км). */
    deliveryPrice: integer("delivery_price"),
    paymentMethod: paymentMethodEnum("payment_method").notNull().default("cod"),
    isPaid: boolean("is_paid").notNull().default(false),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** Сума товарів з ціною (без передзамовлень без ціни). */
    itemsTotal: integer("items_total").notNull().default(0),
    /** До оплати: товари + доставка (якщо задана). */
    total: integer("total").notNull().default(0),
    customerComment: text("customer_comment"),
    cancelReason: text("cancel_reason"),
    /** Коли вперше відкрили в CRM; порожнє — червона крапка «ще ніхто не відкривав». */
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    /** HMAC-SHA256 від IP (з секретом) — для ліміту замовлень; сам IP не зберігаємо. */
    ipHash: text("ip_hash"),
    /** Ключ із форми сайту: повторне надсилання (подвійний клік) не створює другого замовлення. */
    idempotencyKey: text("idempotency_key").unique(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    packedAt: timestamp("packed_at", { withTimezone: true }),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("orders_status_created_idx").on(t.status, t.createdAt),
    index("orders_phone_normalized_idx").on(t.phoneNormalized),
    index("orders_ip_hash_created_idx").on(t.ipHash, t.createdAt),
    check("orders_totals_nonnegative", sql`${t.itemsTotal} >= 0 AND ${t.total} >= 0`),
    check("orders_delivery_price_nonnegative", sql`${t.deliveryPrice} IS NULL OR ${t.deliveryPrice} >= 0`),
  ],
);

/** Рядки замовлення: назва, розмір і фото — знімок на момент замовлення (товар потім можуть змінити). */
export const orderItems = pgTable(
  "order_items",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    plantId: integer("plant_id").references(() => plants.id, { onDelete: "set null" }),
    sizeId: integer("size_id").references(() => plantSizes.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    sizeLabel: text("size_label").notNull().default(""),
    photoKey: text("photo_key"),
    /** Гривні за одиницю; порожнє — передзамовлення без ціни (менеджер впише навесні). */
    unitPrice: integer("unit_price"),
    qty: integer("qty").notNull(),
    isPreorder: boolean("is_preorder").notNull().default(false),
    /** Скільки списано зі складу (`plant_sizes.stock`) при підтвердженні — стільки ж повертаємо при скасуванні. */
    stockTaken: integer("stock_taken").notNull().default(0),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    check("order_items_qty_positive", sql`${t.qty} > 0`),
    check("order_items_price_nonnegative", sql`${t.unitPrice} IS NULL OR ${t.unitPrice} >= 0`),
    check("order_items_stock_taken_nonnegative", sql`${t.stockTaken} >= 0`),
  ],
);

/** «Нотатки й історія» в картці замовлення. `user_id` порожнє — система або клієнт. */
export const orderEvents = pgTable(
  "order_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    type: orderEventTypeEnum("type").notNull(),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.createdAt)],
);

export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderEvent = typeof orderEvents.$inferSelect;
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
export type OrderSource = (typeof orderSourceEnum.enumValues)[number];
export type ContactVia = (typeof contactViaEnum.enumValues)[number];
export type DeliveryMethod = (typeof deliveryMethodEnum.enumValues)[number];
export type PaymentMethod = (typeof paymentMethodEnum.enumValues)[number];
export type OrderEventType = (typeof orderEventTypeEnum.enumValues)[number];
