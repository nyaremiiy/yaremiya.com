/**
 * Замовлення: спільні правила для сайту (форма оформлення) і CRM (прийом, картка).
 * Без звернень до бази й без залежностей — працює і в браузері, і на сервері.
 *
 * Перевірка форми (`validateOrderInput`) — ОДНА для сайту й сервера: сайт показує ті самі
 * помилки під полями, а сервер нічого не бере на віру й перевіряє ще раз.
 * (Замість zod — власна невелика функція: на сайті кожен кілобайт JavaScript важить
 * для старих телефонів; див. apps/site/docs/decisions.md, 2026-12-04.)
 */

import type { ContactVia, DeliveryMethod, OrderStatus, PaymentMethod } from "./db/schema";
export type { ContactVia, DeliveryMethod, OrderStatus, PaymentMethod };

/* ───── Підписи ───── */

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: "Нове",
  confirmed: "Підтверджене",
  packed: "Зібране",
  shipped: "В дорозі",
  done: "Виконане",
  cancelled: "Скасоване",
};

export const DELIVERY_LABELS: Record<DeliveryMethod, string> = {
  pickup: "Самовивіз",
  local: "Доставка до 10 км",
  nova_poshta: "Нова пошта",
  ukrposhta: "Укрпошта",
};

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cod: "Під час отримання",
  iban: "Переказ на рахунок",
};

export const CONTACT_LABELS: Record<ContactVia, string> = {
  call: "Дзвінок",
  viber: "Viber",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
};

export const CONTACT_VIA: ContactVia[] = ["call", "viber", "telegram", "whatsapp"];
export const DELIVERY_METHODS: DeliveryMethod[] = ["pickup", "local", "nova_poshta", "ukrposhta"];
export const PAYMENT_METHODS: PaymentMethod[] = ["cod", "iban"];

/** Пошта (НП, Укрпошта): потрібні прізвище, місто, відділення; доставка — за тарифом перевізника. */
export const isPostDelivery = (m: DeliveryMethod) => m === "nova_poshta" || m === "ukrposhta";

/** Причини скасування (чипи в картці замовлення). */
export const CANCEL_REASONS = ["Клієнт передумав", "Немає в наявності", "Не вдалося зв’язатися", "Дубль замовлення"] as const;

/* ───── Межі ───── */

export const ORDER_LIMITS = {
  items: 50,
  qty: 999,
  name: 60,
  lastName: 60,
  email: 120,
  city: 120,
  branch: 200,
  address: 200,
  comment: 1000,
} as const;

/* ───── Телефон ───── */

/**
 * Український номер у вигляді `380XXXXXXXXX` (12 цифр) або null.
 * Розуміє «+380 93…», «093…», «8093…», «93…» (9 цифр).
 */
export function normalizePhone(value: string): string | null {
  let d = String(value ?? "").replace(/\D/g, "");
  if (d.length === 9) d = `380${d}`;
  else if (d.length === 10 && d.startsWith("0")) d = `38${d}`;
  else if (d.length === 11 && d.startsWith("80")) d = `3${d}`;
  return /^380\d{9}$/.test(d) ? d : null;
}

/** `380938308314` → `+380 93 830 83 14`. Неповний номер — як вийде (для маски під час набору). */
export function formatPhone(digits: string): string {
  const d = digits.replace(/\D/g, "").slice(0, 12);
  if (!d) return "";
  const parts = [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10), d.slice(10, 12)].filter(Boolean);
  return `+${parts.join(" ")}`;
}

/* ───── Дані форми ───── */

export type OrderInputItem = { slug: string; sizeId: number | null; qty: number };

export type OrderInput = {
  items: OrderInputItem[];
  name: string;
  lastName: string;
  phone: string;
  email: string;
  contactVia: ContactVia;
  delivery: {
    method: DeliveryMethod;
    city: string;
    cityRef: string;
    branch: string;
    branchRef: string;
    address: string;
  };
  payment: PaymentMethod;
  comment: string;
};

/** Перевірені й очищені дані (телефон — `380…`, порожні рядки — null). */
export type CleanOrderInput = {
  items: OrderInputItem[];
  name: string;
  lastName: string | null;
  phone: string;
  email: string | null;
  contactVia: ContactVia;
  delivery: {
    method: DeliveryMethod;
    city: string | null;
    cityRef: string | null;
    branch: string | null;
    branchRef: string | null;
    address: string | null;
  };
  payment: PaymentMethod;
  comment: string | null;
};

/** Ключі помилок = назви полів форми на сайті. */
export type OrderErrors = Partial<
  Record<"items" | "name" | "lastName" | "phone" | "email" | "contactVia" | "delivery" | "city" | "branch" | "address" | "payment" | "comment", string>
>;

const str = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
/** Коментар — з переносами рядків. */
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").trim() : "");
const orNull = (v: string) => (v ? v : null);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Перевірка замовлення. `raw` — будь-що (JSON з браузера); повертає або чисті дані, або помилки
 * з текстами для людей. Те саме на сайті (перед надсиланням) і на сервері (при прийомі).
 */
export function validateOrderInput(
  raw: unknown,
): { ok: true; data: CleanOrderInput } | { ok: false; errors: OrderErrors } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = (r.delivery && typeof r.delivery === "object" ? r.delivery : {}) as Record<string, unknown>;
  const errors: OrderErrors = {};

  // Товари
  const rawItems = Array.isArray(r.items) ? r.items : [];
  const items: OrderInputItem[] = [];
  for (const it of rawItems) {
    const i = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
    const slug = str(i.slug);
    const sizeId = i.sizeId === null || i.sizeId === undefined ? null : Number(i.sizeId);
    const qty = Number(i.qty);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || (sizeId !== null && !Number.isInteger(sizeId)) || !Number.isInteger(qty) || qty < 1 || qty > ORDER_LIMITS.qty) {
      errors.items = "У кошику є помилка. Оновіть сторінку кошика.";
      break;
    }
    items.push({ slug, sizeId, qty });
  }
  if (!errors.items && (items.length < 1 || items.length > ORDER_LIMITS.items)) {
    errors.items = items.length ? `У замовленні може бути до ${ORDER_LIMITS.items} позицій.` : "Кошик порожній.";
  }

  // Контакти
  const name = str(r.name);
  if (!name) errors.name = "Вкажіть ім’я";
  else if (name.length > ORDER_LIMITS.name) errors.name = `Ім’я задовге (до ${ORDER_LIMITS.name} символів)`;

  const phoneRaw = str(r.phone);
  const phone = normalizePhone(phoneRaw);
  if (!phoneRaw || phoneRaw.replace(/\D/g, "") === "380") errors.phone = "Вкажіть номер телефону";
  else if (!phone) errors.phone = "Схоже, в номері помилка. Наприклад: +380 93 123 45 67";

  const email = str(r.email);
  if (email && (email.length > ORDER_LIMITS.email || !EMAIL.test(email))) errors.email = "Схоже, в адресі помилка";

  const contactVia = CONTACT_VIA.includes(r.contactVia as ContactVia) ? (r.contactVia as ContactVia) : null;
  if (!contactVia) errors.contactVia = "Оберіть, як зручніше підтвердити";

  // Отримання
  const method = DELIVERY_METHODS.includes(d.method as DeliveryMethod) ? (d.method as DeliveryMethod) : null;
  if (!method) errors.delivery = "Оберіть спосіб отримання";
  const lastName = str(r.lastName);
  const city = str(d.city);
  const branch = str(d.branch);
  const address = str(d.address);
  if (method && isPostDelivery(method)) {
    if (!lastName) errors.lastName = "Потрібне для отримання посилки";
    else if (lastName.length > ORDER_LIMITS.lastName) errors.lastName = "Прізвище задовге";
    if (!city) errors.city = "Вкажіть місто";
    else if (city.length > ORDER_LIMITS.city) errors.city = "Назва задовга";
    if (!branch) errors.branch = method === "nova_poshta" ? "Оберіть відділення" : "Вкажіть відділення або індекс";
    else if (branch.length > ORDER_LIMITS.branch) errors.branch = "Задовго";
  }
  if (method === "local") {
    if (!city) errors.city = "Вкажіть населений пункт";
    else if (city.length > ORDER_LIMITS.city) errors.city = "Назва задовга";
    if (!address) errors.address = "Вкажіть вулицю й будинок";
    else if (address.length > ORDER_LIMITS.address) errors.address = "Адреса задовга";
  }

  // Оплата й коментар
  const payment = PAYMENT_METHODS.includes(r.payment as PaymentMethod) ? (r.payment as PaymentMethod) : null;
  if (!payment) errors.payment = "Оберіть спосіб оплати";
  const comment = text(r.comment);
  if (comment.length > ORDER_LIMITS.comment) errors.comment = `Коментар задовгий (до ${ORDER_LIMITS.comment} символів)`;

  if (Object.keys(errors).length) return { ok: false, errors };

  const post = isPostDelivery(method!);
  const local = method === "local";
  return {
    ok: true,
    data: {
      items,
      name,
      lastName: post ? lastName : orNull(lastName),
      phone: phone!,
      email: orNull(email),
      contactVia: contactVia!,
      delivery: {
        method: method!,
        city: post || local ? city : null,
        cityRef: method === "nova_poshta" ? orNull(str(d.cityRef).slice(0, 64)) : null,
        branch: post ? branch : null,
        branchRef: method === "nova_poshta" ? orNull(str(d.branchRef).slice(0, 64)) : null,
        address: local ? address : null,
      },
      payment: payment!,
      comment: orNull(comment),
    },
  };
}

/* ───── Відповіді API (для сайту) ───── */

/** 201 — замовлення прийнято. */
export type OrderCreated = { number: number; total: number; itemsCount: number; preorderCount: number };
/** 409 — замало на складі: скільки доступно. */
export type StockConflict = { error: "stock"; items: { slug: string; sizeId: number | null; available: number }[] };
/** 422 — товар зник або розмір не від цього товару. */
export type UnavailableItems = { error: "unavailable"; items: { slug: string; sizeId: number | null }[] };
/** 400 — помилки в полях. */
export type InvalidOrder = { error: "invalid"; errors: OrderErrors };

/* ───── Рядки замовлення ───── */

/** Категорії-рослини (група «Рослини» в магазині) — для підпису розміру «Горщик 0,5 л». */
export const PLANT_CATEGORY_SLUGS = ["kvity", "dekoratyvni-kushchi", "sadzhantsi", "rozsada-kvitiv", "rozsada-ovochiv"];

/** Підпис розміру: у рослин «0,5 л» → «Горщик 0,5 л»; інше — як у CRM, з великої літери (як на сайті). */
export function orderSizeLabel(pot: string, isPlant: boolean): string {
  const p = pot.trim();
  if (isPlant && /^\d[\d.,\s–-]*\s*л$/i.test(p)) return `Горщик ${p}`;
  return p.charAt(0).toUpperCase() + p.slice(1);
}

/** «1 440 грн» (нерозривні пробіли). */
export function formatUah(n: number): string {
  return `${new Intl.NumberFormat("uk-UA").format(n).replace(/\s/g, " ")} грн`;
}

/** Підсумки: товари з ціною, кількість одиниць, передзамовлення. */
export function orderTotals(items: { unitPrice: number | null; qty: number; isPreorder: boolean }[], deliveryPrice: number | null = null) {
  let itemsTotal = 0;
  let units = 0;
  let preorderCount = 0;
  for (const i of items) {
    if (i.isPreorder) preorderCount++;
    if (i.unitPrice !== null) itemsTotal += i.unitPrice * i.qty;
    if (!i.isPreorder) units += i.qty;
  }
  return { itemsTotal, units, preorderCount, total: itemsTotal + (deliveryPrice ?? 0) };
}
