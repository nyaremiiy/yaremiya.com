/**
 * Підказки Нової пошти для форми оформлення на сайті (необов'язково).
 * Ключ NOVA_POSHTA_API_KEY — лише тут, на сервері CRM; у браузер не потрапляє.
 * Відповіді кешуються в пам'яті на 24 год. Без ключа — сайт показує звичайні текстові поля.
 */

const API = "https://api.novaposhta.ua/v2.0/json/";
const TTL = 24 * 60 * 60 * 1000;
const MAX_CACHE = 2000;

export function novaPoshtaEnabled(): boolean {
  return Boolean(process.env.NOVA_POSHTA_API_KEY?.trim());
}

type CacheEntry = { at: number; data: unknown };
const g = globalThis as unknown as { __npCache?: Map<string, CacheEntry> };
const cache = (g.__npCache ??= new Map());

async function call<T>(calledMethod: string, methodProperties: Record<string, unknown>): Promise<T[]> {
  const apiKey = process.env.NOVA_POSHTA_API_KEY?.trim();
  if (!apiKey) return [];
  const key = `${calledMethod}:${JSON.stringify(methodProperties)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data as T[];

  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey, modelName: "AddressGeneral", calledMethod, methodProperties }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Нова пошта: HTTP ${res.status}`);
  const body = (await res.json()) as { success?: boolean; data?: T[] };
  if (!body.success) throw new Error("Нова пошта: запит не вдався");
  const data = body.data ?? [];
  if (cache.size > MAX_CACHE) cache.clear();
  cache.set(key, { at: Date.now(), data });
  return data;
}

export type NpCity = { ref: string; name: string; area: string };
export type NpWarehouse = { ref: string; name: string };

export async function searchCities(q: string): Promise<NpCity[]> {
  const query = q.trim().slice(0, 60);
  if (query.length < 2) return [];
  const rows = await call<{ Ref: string; Description: string; AreaDescription?: string; SettlementTypeDescription?: string }>(
    "getCities",
    { FindByString: query, Limit: "20", Page: "1" },
  );
  return rows.slice(0, 20).map((r) => ({
    ref: r.Ref,
    name: r.Description,
    area: [r.SettlementTypeDescription, r.AreaDescription ? `${r.AreaDescription} обл.` : ""].filter(Boolean).join(", "),
  }));
}

export async function searchWarehouses(cityRef: string, q: string): Promise<NpWarehouse[]> {
  if (!/^[0-9a-f-]{36}$/i.test(cityRef)) return [];
  const query = q.trim().slice(0, 60);
  const rows = await call<{ Ref: string; Description: string }>("getWarehouses", {
    CityRef: cityRef,
    ...(query ? { FindByString: query } : {}),
    Limit: "50",
    Page: "1",
  });
  return rows.slice(0, 50).map((r) => ({ ref: r.Ref, name: r.Description }));
}
