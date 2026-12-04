"use server";

/**
 * Дії Працівника. Права перевіряються тут, на сервері, а не лише в меню.
 * Залишки й замовлення — з бази.
 */

import { advanceOrder } from "./order-actions";
import { updateStocks } from "./plant-actions";
import { authorizeAction } from "./session";

/** «Позначити зібраним» з дашборду Працівника: Підтверджене → Зібране (права — в advanceOrder). */
export async function markOrderReady(orderId: number): Promise<{ ok: true }> {
  const r = await advanceOrder(orderId);
  if (!r.ok) throw new Error("error" in r ? r.error : "Не вдалося.");
  return { ok: true };
}

export async function updateStock(
  items: { id: string; qty: number }[],
): Promise<{ ok: true }> {
  // Залишки — з бази: id має вигляд «s-<id розміру>» (див. getLowStockSizes).
  await authorizeAction("plants");
  const changes = items
    .map((item) => ({ sizeId: Number(item.id.replace(/^s-/, "")), stock: item.qty }))
    .filter((c) => Number.isInteger(c.sizeId));
  return updateStocks(changes);
}
