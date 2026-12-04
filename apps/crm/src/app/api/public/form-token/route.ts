import { issueFormToken, isForeignOrigin, json, preflight } from "@/lib/public-form";
import { novaPoshtaEnabled } from "@/lib/nova-poshta";

/**
 * Підписана мітка часу для форми оформлення на сайті + що вміє сервер (підказки Нової пошти).
 * Сайт бере її при відкритті сторінки й повертає разом із замовленням.
 */
export async function GET(req: Request) {
  if (isForeignOrigin(req)) return json(req, { error: "origin" }, 403);
  const token = issueFormToken("order");
  if (!token) return json(req, { error: "unavailable" }, 503);
  return json(req, { token, np: novaPoshtaEnabled() });
}

export const OPTIONS = preflight;
