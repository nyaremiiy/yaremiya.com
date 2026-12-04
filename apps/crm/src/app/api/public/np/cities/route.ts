import { isForeignOrigin, json, preflight } from "@/lib/public-form";
import { novaPoshtaEnabled, searchCities } from "@/lib/nova-poshta";

/** Підказки міст Нової пошти: `?q=Льв`. Без ключа — 404 (сайт показує звичайне поле). */
export async function GET(req: Request) {
  if (isForeignOrigin(req)) return json(req, { error: "origin" }, 403);
  if (!novaPoshtaEnabled()) return json(req, { error: "disabled" }, 404);
  const q = new URL(req.url).searchParams.get("q") ?? "";
  try {
    return json(req, { items: await searchCities(q) }, 200, { "Cache-Control": "public, max-age=3600" });
  } catch (err) {
    console.error((err as Error).message);
    return json(req, { error: "upstream" }, 502);
  }
}

export const OPTIONS = preflight;
