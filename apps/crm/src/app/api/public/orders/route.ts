import { revalidatePath } from "next/cache";
import { validateOrderInput } from "@yaremiya/shared/order-format";
import {
  findByIdempotencyKey,
  insertOrder,
  notifyNewOrder,
  recentOrdersFromIp,
  resolveItems,
} from "@/lib/order-create";
import {
  checkFormToken,
  ipHash,
  isForeignOrigin,
  isHoneypotFilled,
  json,
  preflight,
  readJson,
  requestIp,
} from "@/lib/public-form";

/** JSON до 32 КБ. */
const MAX_BYTES = 32 * 1024;
/** Не більше 5 замовлень на годину з однієї адреси. */
const HOURLY_LIMIT = 5;

/**
 * Прийом замовлення з сайту. Специфікація — apps/crm/docs/orders.md.
 * 201 { number, total, itemsCount, preorderCount }
 * 400 invalid (помилки полів) / token (мітка часу) · 409 stock · 422 unavailable · 429 ліміт
 */
export async function POST(req: Request) {
  if (isForeignOrigin(req)) return json(req, { error: "origin" }, 403);

  const body = await readJson(req, MAX_BYTES);
  if (!body) return json(req, { error: "bad_request" }, 400);

  // Пастка: бот отримує «успіх», але нічого не записуємо.
  if (isHoneypotFilled(body)) return json(req, { number: 0, total: 0, itemsCount: 0, preorderCount: 0 }, 201);

  const token = checkFormToken("order", body.token);
  if (token !== "ok") return json(req, { error: "token", reason: token }, 400);

  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  const idempotencyKey = /^[A-Za-z0-9-]{16,64}$/.test(key) ? key : null;
  if (idempotencyKey) {
    const existing = await findByIdempotencyKey(idempotencyKey);
    if (existing) return json(req, existing, 201);
  }

  const parsed = validateOrderInput(body);
  if (!parsed.ok) return json(req, { error: "invalid", errors: parsed.errors }, 400);

  const hash = ipHash(requestIp(req));
  if (hash && (await recentOrdersFromIp(hash)) >= HOURLY_LIMIT) {
    return json(req, { error: "rate_limit" }, 429, { "Retry-After": "3600" });
  }

  const resolved = await resolveItems(parsed.data.items, "site");
  if (!resolved.ok) {
    if ("unavailable" in resolved) return json(req, { error: "unavailable", items: resolved.unavailable }, 422);
    return json(req, { error: "stock", items: resolved.stock }, 409);
  }

  try {
    const created = await insertOrder({
      data: parsed.data,
      items: resolved.items,
      source: "site",
      ipHash: hash,
      idempotencyKey,
      eventText: "Замовлення з сайту",
    });
    notifyNewOrder(created, parsed.data);
    revalidatePath("/orders");
    revalidatePath("/dashboard");
    const { id: _id, ...answer } = created;
    return json(req, answer, 201);
  } catch (err) {
    // Два однакові запити одночасно: другий упирається в унікальний ключ — віддаємо перше замовлення.
    if (idempotencyKey) {
      const existing = await findByIdempotencyKey(idempotencyKey);
      if (existing) return json(req, existing, 201);
    }
    console.error("Замовлення не записано:", (err as Error).message);
    return json(req, { error: "server" }, 500);
  }
}

export const OPTIONS = preflight;
