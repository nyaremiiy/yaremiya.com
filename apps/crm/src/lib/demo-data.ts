/**
 * Демонстраційні дані CRM — ЄДИНЕ місце. Потім їх замінить база PostgreSQL (користувачі й «Команда» — уже з бази).
 * Числа з пробілами пишемо з нерозривним пробілом ( ), щоб не переносились.
 */

export const seasonNote = "зараз сезон хризантем і самшиту";

/* ───── Лічильники в меню ───── */

/** Замовлення й «Видача» — з бази (`getNavBadges`); заявки — поки демо. */
export const navBadges = {
  leads: 2,
};

/* ───── Сьогодні: показники (менеджер / адмін) ───── */

export type MetricTone = "blue" | "green" | "amber" | "leaf";
export type MetricKey = "orders" | "revenue" | "leads" | "stock";

export type Metric = {
  key: MetricKey;
  tone: MetricTone;
  title: string;
  value: string;
  caption: string;
  /** Коротший варіант для телефона. */
  mobile: { value: string; label: string; caption: string };
};

export const todayMetrics: Metric[] = [
  {
    key: "orders",
    tone: "blue",
    title: "Нові замовлення",
    value: "3",
    caption: "+2 сьогодні",
    mobile: { value: "3", label: "Нові замовлення", caption: "+2 сьогодні" },
  },
  {
    key: "revenue",
    tone: "green",
    title: "Виручка за листопад",
    value: "18 450 грн",
    caption: "+12% до жовтня",
    mobile: { value: "18 450", label: "Виручка", caption: "грн за листопад" },
  },
  {
    key: "leads",
    tone: "amber",
    title: "Заявки без відповіді",
    value: "2",
    caption: "найстаріша — 3 год тому",
    mobile: { value: "2", label: "Заявки", caption: "без відповіді" },
  },
  {
    key: "stock",
    tone: "leaf",
    title: "Рослин у наявності",
    value: "14 з 20",
    caption: "6 — передзамовлення",
    mobile: { value: "14/20", label: "У наявності", caption: "рослин" },
  },
];

/* ───── Замовлення (з бази — lib/orders-data.ts; тут лише типи для дашборду) ───── */

export type { OrderStatus } from "@yaremiya/shared/db/schema";
import type { OrderStatus } from "@yaremiya/shared/db/schema";

export type RecentOrder = {
  id: string;
  number: string;
  href: string;
  client: string;
  date: string;
  plants: string;
  total: string;
  status: OrderStatus;
  pickup: boolean;
};

/** Скільки останніх замовлень показувати на телефоні. */
export const recentOrdersMobileCount = 4;

/* ───── Заявки ───── */

export type Lead = {
  id: string;
  name: string;
  /** Телефон частково прихований. */
  phoneMasked: string;
  ago: string;
  text: string;
  channel: string;
};

export const newLeads: Lead[] = [
  { id: "l-1", name: "Наталія", phoneMasked: "+380 67 *** ** 12", ago: "3 год тому", text: "Хоче 40 кущів самшиту на живопліт, питає про знижку", channel: "Viber" },
  { id: "l-2", name: "Віктор", phoneMasked: "+380 50 *** ** 48", ago: "5 год тому", text: "Коли буде розсада томатів черрі?", channel: "Дзвінок" },
];

/* ───── Закінчуються ───── */

export type LowStockItem = {
  id: string;
  name: string;
  pot: string;
  qty: number;
  image: string;
};


/* ───── Продажі ───── */

export const salesMonth = "листопад";

export const salesByCategory = [
  { name: "Хризантеми", sum: "9 590 грн", percent: 52 },
  { name: "Самшит", sum: "5 170 грн", percent: 28 },
  { name: "Лаванда", sum: "2 580 грн", percent: 14 },
  { name: "Саджанці", sum: "1 110 грн", percent: 6 },
];

/* ───── Активність у CRM (адмін) ───── */

export type ActivityKind = "order" | "stock" | "login" | "price" | "failedLogin" | "userAdded";

/** Текст події: звичайні рядки й жирні фрагменти { b: "…" }. */
export type RichText = (string | { b: string })[];

export type ActivityEvent = {
  id: string;
  kind: ActivityKind;
  text: RichText;
  time: string;
};

export const activity: ActivityEvent[] = [
  { id: "a-1", kind: "order", text: [{ b: "Менеджер" }, " змінив статус замовлення ", { b: "#1046" }, " на «Підтверджено»"], time: "10:42" },
  { id: "a-2", kind: "stock", text: [{ b: "Оксана" }, " оновила залишок: ", { b: "Лаванда 2 л" }, " → 4 шт."], time: "09:15" },
  { id: "a-3", kind: "login", text: [{ b: "Менеджер" }, " увійшов у CRM"], time: "09:12" },
  { id: "a-4", kind: "price", text: [{ b: "Менеджер" }, " змінив ціну: ", { b: "Самшит-куля 10 л" }, " 850 → 900 грн"], time: "вчора, 18:05" },
  { id: "a-5", kind: "failedLogin", text: [{ b: "ivan@example.com" }, " невдала спроба входу (доступ вимкнено)"], time: "вчора, 21:03" },
  { id: "a-6", kind: "userAdded", text: [{ b: "Власник" }, " додав користувача ", { b: "Оксана" }, " (Працівник)"], time: "23 листопада" },
];

/** Скільки подій показувати на телефоні. */
export const activityMobileCount = 4;

/* ───── Працівник: справи на сьогодні (з бази) ───── */

export type OrderToPrepare = {
  id: string;
  orderId: number;
  number: string;
  href: string;
  client: string;
  items: string;
  delivery: string;
  /** Уже зібране (статус «Зібране»). */
  ready: boolean;
};
