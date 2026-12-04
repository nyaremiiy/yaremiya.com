import { isForeignOrigin, json, preflight } from "@/lib/public-form";
import { novaPoshtaEnabled, searchWarehouses } from "@/lib/nova-poshta";

/** Відділення й поштомати в місті: `?cityRef=…&q=12`. Без ключа — 404. */
export async function GET(req: Request) {
  if (isForeignOrigin(req)) return json(req, { error: "origin" }, 403);
  if (!novaPoshtaEnabled()) return json(req, { error: "disabled" }, 404);
  const params = new URL(req.url).searchParams;
  try {
    const items = await searchWarehouses(params.get("cityRef") ?? "", params.get("q") ?? "");
    return json(req, { items }, 200, { "Cache-Control": "public, max-age=3600" });
  } catch (err) {
    console.error((err as Error).message);
    return json(req, { error: "upstream" }, 502);
  }
}

export const OPTIONS = preflight;
