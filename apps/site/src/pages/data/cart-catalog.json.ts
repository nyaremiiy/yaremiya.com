// /data/cart-catalog.json — назви, ціни й наявність для кошика й оформлення (docs/cart-checkout.md).
// Сайт статичний: файл збирається разом із сайтом (після змін у CRM сайт перезбирається).
// Кошик у браузері зберігає лише { slug, sizeId, qty, preorder } і бере решту звідси.
// Лише видимі товари (як і весь сайт). Контактів покупців тут немає й бути не може.
// Кешування — `no-cache` (див. deploy/Caddyfile, deploy/nginx.conf): після перезбирання — одразу свіжі ціни.
import type { APIRoute } from 'astro';
import { tracksStock } from '@yaremiya/shared/plant-format';
import { plants } from '../../lib/data';
import { isPlantCategory } from '../../lib/catalog';
import { relatedFor, sizeName } from '../../lib/product';
import { routes } from '../../config/site';

export type CartCatalog = Record<
  string,
  {
    name: string;
    category: string;
    photo: string | null;
    status: 'in_stock' | 'low' | 'preorder';
    url: string;
    plant: boolean;
    /** Залишки ведуть — кількість не більша за `stock`. */
    tracked: boolean;
    sizes: { id: number; label: string; height: string | null; price: number | null; stock: number; unit: string | null }[];
    /** «Не забудьте для догляду»: товари для саду до цієї рослини (slug-и). */
    care?: string[];
  }
>;

export const GET: APIRoute = () => {
  const out: CartCatalog = {};
  for (const p of plants) {
    const plant = isPlantCategory(p.categorySlug);
    out[p.slug] = {
      name: p.name,
      category: p.categoryName,
      photo: p.photo?.src400 ?? null,
      status: p.status,
      url: routes.plant(p.slug),
      plant,
      tracked: tracksStock(p.status, p.sizes),
      sizes: p.sizes.map((s) => ({ id: s.id, label: sizeName(s.pot, plant), height: s.height, price: s.price, stock: s.stock, unit: s.unit })),
      ...(plant ? { care: relatedFor(p).filter((x) => !isPlantCategory(x.categorySlug) && x.status !== 'preorder').map((x) => x.slug) } : {}),
    };
  }
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
