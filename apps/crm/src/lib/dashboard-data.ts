/**
 * Дані дашборду: замовлення, залишки й «Команда» — з бази; заявки, продажі й активність — поки демо (`demo-data.ts`).
 * Кожен блок має свою функцію, тож блоки вантажаться незалежно (`<Suspense>`).
 * `cache` — щоб версії для комп'ютера й телефона не просили те саме двічі.
 *
 * DEMO_DELAY_MS (див. `demo-delay.ts`) — штучна затримка, щоб побачити
 * скелетони. Блоки чекають трохи по-різному (×0,5…×1,4) — видно,
 * що вони з'являються незалежно.
 */

import { cache } from "react";
import { formatUah } from "@yaremiya/shared/order-format";
import { activity, newLeads, salesByCategory, salesMonth, todayMetrics, type RecentOrder } from "./demo-data";
import { getOrderMetrics, getRecentOrdersFromDb, getWorkerQueue } from "./orders-data";
import { demoDelay } from "./demo-delay";
import { getLowStockSizes, getStockSummary } from "./plants-data";
import { getTeam } from "./team";

/** Показники: замовлення, суми й «Рослин у наявності» — з бази; заявки поки демо. */
export const getTodayMetrics = cache(async () => {
  await demoDelay(0.5);
  const [stock, o] = await Promise.all([getStockSummary(), getOrderMetrics()]);
  const num = (n: number) => new Intl.NumberFormat("uk-UA").format(n).replace(/\s/g, "\u00a0");
  return todayMetrics.map((m) =>
    m.key === "orders"
      ? {
          ...m,
          value: String(o.new),
          caption: `+${o.newToday} сьогодні · у роботі: ${o.work}`,
          mobile: { value: String(o.new), label: "Нові замовлення", caption: `у роботі: ${o.work}` },
        }
      : m.key === "revenue"
        ? {
            ...m,
            title: "Замовлення за тиждень",
            value: formatUah(o.sumWeek),
            caption: `сьогодні: ${formatUah(o.sumToday)}`,
            mobile: { value: num(o.sumWeek), label: "За тиждень", caption: `грн · сьогодні ${num(o.sumToday)}` },
          }
        : m.key === "stock"
      ? {
          ...m,
          value: `${stock.inStock} з ${stock.total}`,
          caption: `${stock.preorder} — передзамовлення`,
          mobile: { ...m.mobile, value: `${stock.inStock}/${stock.total}` },
        }
      : m,
  );
});

/** «Закінчуються» — розміри із залишком ≤ 5 (з бази). */
export const getLowStock = cache(async () => {
  await demoDelay(0.7);
  return getLowStockSizes(3);
});

export const getNewLeads = cache(async () => {
  await demoDelay(0.8);
  return newLeads;
});

export const getRecentOrders = cache(async (): Promise<RecentOrder[]> => {
  await demoDelay(1);
  const rows = await getRecentOrdersFromDb(5);
  return rows.map((o) => ({
    id: String(o.id),
    number: `№${o.number}`,
    href: `/orders/${o.number}`,
    client: o.client,
    date: o.date,
    plants: o.plants,
    total: formatUah(o.total),
    status: o.status,
    pickup: o.pickup,
  }));
});

export const getSales = cache(async () => {
  await demoDelay(1.2);
  return { month: salesMonth, categories: salesByCategory };
});

export const getActivity = cache(async () => {
  await demoDelay(1.4);
  return activity;
});

export const getTeamMembers = cache(async () => {
  await demoDelay(1.4);
  return getTeam();
});

export const getWorkerToday = cache(async () => {
  await demoDelay(1);
  const [queue, stock] = await Promise.all([getWorkerQueue(5), getLowStockSizes(3)]);
  return {
    orders: queue.orders.map((o) => ({
      id: String(o.id),
      orderId: o.id,
      number: `№${o.number}`,
      href: `/orders/${o.number}`,
      client: o.client,
      items: o.items,
      delivery: o.delivery,
      ready: o.status === "packed",
    })),
    stock,
    pickupsToday: queue.pickupsReady,
  };
});
