// «Дякуємо! Замовлення №… прийнято» (/zamovlennia-pryiniato). Дані — з sessionStorage,
// куди їх поклало оформлення (checkout.ts). Без даних сторінка лишає короткий текст без номера.
import type { DoneOrder } from './checkout';

const ORDER_KEY = 'yaremiya:order';
const uah = (n: number) => `${new Intl.NumberFormat('uk-UA').format(n).replace(/\s/g, ' ')} грн`;

export function initOrderDone() {
  const page = document.querySelector<HTMLElement>('[data-done-page]');
  if (!page) return;
  let o: DoneOrder | null = null;
  try {
    o = JSON.parse(sessionStorage.getItem(ORDER_KEY) || 'null');
  } catch {
    o = null;
  }
  if (!o || !Number.isInteger(o.number) || o.number < 1) return;

  const set = (sel: string, text: string) => page.querySelectorAll(sel).forEach((e) => (e.textContent = text));
  set('[data-number]', `№${o.number}`);
  page.querySelectorAll<HTMLElement>('[data-with-number]').forEach((e) => (e.hidden = false));
  page.querySelectorAll<HTMLElement>('[data-without-number]').forEach((e) => (e.hidden = true));
  set('[data-units]', `Товари · ${o.units} шт.`);
  set('[data-items-total]', uah(o.itemsTotal));
  set('[data-total]', uah(o.total));
  set('[data-delivery]', o.delivery);
  set('[data-payment]', o.payment);
  set('[data-preorders]', o.preorders);
  page.querySelector<HTMLElement>('[data-pre-row]')!.hidden = !o.preorders;
  page.querySelector<HTMLElement>('[data-summary]')!.hidden = false;
  document.title = `Замовлення №${o.number} прийнято | ЯРЕМІЯ`;
}
