/**
 * Публічні форми сайту (замовлення; пізніше — відгуки, заявки): спільні помічники.
 *
 * - CORS: відповідаємо лише сайту (`SITE_ORIGIN`, можна кілька через кому).
 * - Підписана мітка часу: сайт бере її з `GET /api/public/form-token` і повертає з формою.
 *   Без неї, з підробленою, надто швидкою (< 2 с) чи старою (> 24 год) — відмова.
 * - Пастка (honeypot): приховане поле `website`; людина його не бачить, бот заповнює.
 * - `ip_hash`: HMAC-SHA256 від IP із секретом — для лімітів; сам IP не зберігаємо.
 *
 * Секрет — `PUBLIC_FORM_SECRET` (або `REVIEWS_FORM_SECRET`) у `.env`. Без нього в режимі
 * розробки — тимчасовий випадковий (до перезапуску), на сервері (production) форми не працюють.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const MIN_FORM_AGE_MS = 2000;
export const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000;

const globalSecret = globalThis as unknown as { __yaremiyaFormSecret?: string };

export function formSecret(): string | null {
  const s = (process.env.PUBLIC_FORM_SECRET || process.env.REVIEWS_FORM_SECRET || "").trim();
  if (s) return s;
  if (process.env.NODE_ENV === "production") return null;
  globalSecret.__yaremiyaFormSecret ??= randomBytes(32).toString("hex");
  return globalSecret.__yaremiyaFormSecret;
}

const sign = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest("base64url");

/** Мітка для форми: `<час>.<підпис>`. */
export function issueFormToken(kind: string, now = Date.now()): string | null {
  const secret = formSecret();
  if (!secret) return null;
  return `${now}.${sign(secret, `${kind}:${now}`)}`;
}

export type TokenCheck = "ok" | "missing" | "bad" | "too_fast" | "expired";

export function checkFormToken(kind: string, token: unknown, now = Date.now()): TokenCheck {
  const secret = formSecret();
  if (!secret || typeof token !== "string" || !token) return "missing";
  const [tsText, sig] = token.split(".");
  const ts = Number(tsText);
  if (!Number.isFinite(ts) || !sig) return "bad";
  const expected = Buffer.from(sign(secret, `${kind}:${ts}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "bad";
  if (now - ts < MIN_FORM_AGE_MS) return "too_fast";
  if (now - ts > MAX_FORM_AGE_MS) return "expired";
  return "ok";
}

/** Пастка заповнена — це бот. */
export const isHoneypotFilled = (body: Record<string, unknown>) =>
  typeof body.website === "string" && body.website.trim() !== "";

/* ───── IP ───── */

export function requestIp(req: Request): string | null {
  // За Caddy/nginx справжня адреса — перша в X-Forwarded-For.
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip")?.trim() || null;
}

export function ipHash(ip: string | null): string | null {
  const secret = formSecret();
  if (!ip || !secret) return null;
  return createHmac("sha256", secret).update(`ip:${ip}`).digest("hex").slice(0, 32);
}

/* ───── CORS ───── */

/** Дозволені адреси сайту: SITE_ORIGIN, інакше з SITE_PUBLIC_URL, інакше https://yaremiya.com. */
export function allowedOrigins(): string[] {
  const raw = process.env.SITE_ORIGIN?.trim() || process.env.SITE_PUBLIC_URL?.trim() || "https://yaremiya.com";
  return raw
    .split(",")
    .map((s) => {
      try {
        return new URL(s.trim()).origin;
      } catch {
        return "";
      }
    })
    .filter(Boolean);
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const headers: Record<string, string> = { Vary: "Origin", "Cache-Control": "no-store" };
  if (origin && allowedOrigins().includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Idempotency-Key";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

/** Запит з браузера з чужого сайту — відмова (запити без Origin, напр. curl, не блокуємо: їх стримують мітка й ліміт). */
export function isForeignOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  return Boolean(origin) && !allowedOrigins().includes(origin!);
}

export function json(req: Request, body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(req), ...extra },
  });
}

export function preflight(req: Request): Response {
  return new Response(null, { status: isForeignOrigin(req) ? 403 : 204, headers: corsHeaders(req) });
}

/** JSON-тіло до `maxBytes`; більше або не JSON — null. */
export async function readJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > maxBytes) return null;
  const text = await req.text();
  if (Buffer.byteLength(text) > maxBytes) return null;
  try {
    const data = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}
