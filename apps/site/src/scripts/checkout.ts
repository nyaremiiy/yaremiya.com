// Оформлення замовлення (/oformlennia). Специфікація — docs/cart-checkout.md.
// Перевірка полів — спільна з сервером (validateOrderInput), тож тексти помилок однакові.
import {
  formatPhone,
  isPostDelivery,
  validateOrderInput,
  type DeliveryMethod,
  type OrderCreated,
  type OrderErrors,
  type StockConflict,
  type UnavailableItems,
} from '@yaremiya/shared/order-format';
import { clearCart, getCart } from './cart';
import { loadCatalog, plural, removeLine, resolveLines, setLineQty, stockNote, totals, uah, type Line } from './cart-model';
import type { CartCatalog } from '../pages/data/cart-catalog.json';

const DRAFT_KEY = 'yaremiya:checkout';
/** Ключ у sessionStorage — той самий у order-done.ts. */
export const ORDER_KEY = 'yaremiya:order';

/** Що кладемо в sessionStorage для сторінки «Дякуємо» (без телефону й інших особистих даних). */
export interface DoneOrder extends OrderCreated {
  units: number;
  itemsTotal: number;
  /** «Петунія ампельна × 2» — порожньо, якщо передзамовлень немає. */
  preorders: string;
  /** «Нова пошта, Львів, відділення №12». */
  delivery: string;
  payment: string;
}

type Draft = Record<string, string>;
const DRAFT_FIELDS = ['name', 'phone', 'email', 'contactVia', 'delivery', 'lastName', 'city', 'cityRef', 'branch', 'branchRef', 'localCity', 'address', 'payment', 'comment'];

const $ = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T>(sel)!;

export async function initCheckout() {
  const page = document.querySelector<HTMLElement>('[data-checkout-page]');
  if (!page) return;
  const crm = page.dataset.crm!.replace(/\/$/, '');
  const form = $<HTMLFormElement>(page, '#co-form');
  const loading = $(page, '[data-cart-loading]');
  const empty = $(page, '[data-cart-empty]');
  const notes = $(page, '[data-cart-notes]');
  const formError = $(page, '[data-form-error]');
  const netError = $(page, '[data-net-error]');
  const sticky = $(page, '[data-sticky]');
  const tplItem = $<HTMLTemplateElement>(page, '#tpl-item');
  const el = <T extends HTMLElement = HTMLInputElement>(name: string) => form.elements.namedItem(name) as unknown as T;

  let catalog: CartCatalog;
  try {
    catalog = await loadCatalog();
  } catch {
    loading.hidden = true;
    form.hidden = false;
    notes.textContent = 'Не вдалося завантажити ціни. Перевірте інтернет і оновіть сторінку.';
    notes.classList.add('is-error');
    return;
  }
  loading.hidden = true;

  /* ───── Підсумок праворуч ───── */

  let lines: Line[] = [];
  let pageNotes: string[] = [];

  function delivery(): DeliveryMethod {
    return (form.querySelector<HTMLInputElement>('input[name="delivery"]:checked')?.value ?? 'nova_poshta') as DeliveryMethod;
  }
  const freeDelivery = () => delivery() === 'pickup' || delivery() === 'local';

  function renderSummary() {
    const resolved = resolveLines(catalog, getCart());
    lines = resolved.lines;
    const ok = lines.filter((l) => !l.unavailable);
    const t = totals(lines);
    const msgs = [...pageNotes, ...resolved.adjusted];
    const skipped = lines.filter((l) => l.unavailable);
    if (skipped.length) {
      msgs.push(`${skipped.map((l) => l.item?.name ?? 'Товар').join(', ')} — зараз недоступн${skipped.length > 1 ? 'і' : 'ий'}, у замовлення не ввійде`);
    }
    notes.textContent = msgs.join('. ');

    empty.hidden = ok.length > 0;
    form.hidden = ok.length === 0;
    if (!ok.length) return;

    $(page!, '[data-items]').replaceChildren(
      ...ok.map((l) => {
        const node = tplItem.content.firstElementChild!.cloneNode(true) as HTMLElement;
        $(node, '[data-name]').textContent = l.item!.name;
        $(node, '[data-meta]').textContent = `${l.size!.label} × ${l.qty}`;
        const sum = $(node, '[data-sum]');
        if (l.preorder && l.sum === null) {
          sum.textContent = 'Бронь';
          sum.classList.add('co-item__tag');
        } else sum.textContent = uah(l.sum ?? 0);
        const img = $<HTMLImageElement>(node, '[data-img]');
        if (l.item!.photo) {
          img.src = l.item!.photo;
          $(node, '[data-ph]').hidden = true;
        } else img.remove();
        return node;
      }),
    );
    $(page!, '[data-units-label]').textContent = `Товари · ${t.units} шт.`;
    $(page!, '[data-items-total]').textContent = uah(t.itemsTotal);
    $(page!, '[data-pre-row]').hidden = t.preorderLines === 0;
    $(page!, '[data-pre-text]').textContent = `${t.preorderLines} ${plural(t.preorderLines, 'позиція', 'позиції', 'позицій')} · без оплати`;
    $(page!, '[data-delivery-text]').textContent = freeDelivery() ? 'Безкоштовно' : 'За тарифом перевізника';
    page!.querySelectorAll('[data-total]').forEach((e) => (e.textContent = uah(t.itemsTotal)));
  }

  /* ───── Отримання: які поля показати ───── */

  function showPanels() {
    const m = delivery();
    const post = isPostDelivery(m);
    page!.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) => {
      const key = p.dataset.panel;
      p.hidden = !(key === m || (key === 'post' && post));
    });
    $(page!, '[data-branch-label]').textContent = m === 'ukrposhta' ? 'Відділення або індекс' : 'Відділення або поштомат';
    el('branch').placeholder = m === 'ukrposhta' ? 'Номер відділення або поштовий індекс' : 'Почніть вводити номер чи адресу';
    npCombo.enabled = m === 'nova_poshta' && npEnabled;
    $(page!, '[data-delivery-text]').textContent = freeDelivery() ? 'Безкоштовно' : 'За тарифом перевізника';
  }

  /* ───── Чернетка (localStorage) ───── */

  function readDraft(): Draft {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}');
      return d && typeof d === 'object' ? d : {};
    } catch {
      return {};
    }
  }
  function collect(): Draft {
    const d: Draft = {};
    for (const f of DRAFT_FIELDS) {
      if (f === 'cityRef' || f === 'branchRef') continue;
      const field = form.elements.namedItem(f);
      if (field instanceof RadioNodeList) d[f] = field.value;
      else if (field) d[f] = (field as HTMLInputElement).value;
    }
    d.cityRef = refs.city;
    d.branchRef = refs.branch;
    return d;
  }
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(collect()));
    } catch {
      /* приватний режим — без чернетки */
    }
  }
  function applyDraft(d: Draft) {
    for (const f of DRAFT_FIELDS) {
      if (f === 'cityRef' || f === 'branchRef' || typeof d[f] !== 'string') continue;
      const field = form.elements.namedItem(f);
      if (field instanceof RadioNodeList) {
        const r = [...field].find((x) => (x as HTMLInputElement).value === d[f]) as HTMLInputElement | undefined;
        if (r) r.checked = true;
      } else if (field) (field as HTMLInputElement).value = d[f];
    }
    refs.city = d.cityRef ?? '';
    refs.branch = d.branchRef ?? '';
  }

  /** Ref-и Нової пошти для вибраних зі списку міста й відділення. */
  const refs = { city: '', branch: '' };

  /* ───── Помилки полів ───── */

  /** Поле форми → обгортка data-field (місто для «доставки до 10 км» — окреме поле). */
  function fieldFor(key: keyof OrderErrors): string {
    if (key === 'city' && delivery() === 'local') return 'localCity';
    return key;
  }
  let showErrors = false;
  function paintErrors(errors: OrderErrors) {
    page!.querySelectorAll<HTMLElement>('[data-field]').forEach((w) => {
      w.classList.remove('is-invalid');
      const err = w.querySelector<HTMLElement>('.co-err');
      if (err) err.hidden = true;
      w.querySelectorAll('input, textarea').forEach((i) => {
        i.removeAttribute('aria-invalid');
        i.removeAttribute('aria-describedby');
      });
    });
    let first: HTMLElement | null = null;
    for (const [key, msg] of Object.entries(errors) as [keyof OrderErrors, string][]) {
      if (key === 'items') continue;
      const w = page!.querySelector<HTMLElement>(`[data-field="${fieldFor(key)}"]`);
      if (!w || w.closest('[hidden]')) continue;
      w.classList.add('is-invalid');
      const err = w.querySelector<HTMLElement>('.co-err');
      const input = w.querySelector<HTMLElement>('input:not([type=radio]), textarea') ?? w.querySelector<HTMLElement>('input');
      if (err) {
        err.hidden = false;
        err.replaceChildren(icon(), document.createTextNode(msg));
        input?.setAttribute('aria-describedby', err.id);
      }
      input?.setAttribute('aria-invalid', 'true');
      first ??= input;
    }
    return first;
  }
  function icon() {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', '14');
    s.setAttribute('height', '14');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>';
    return s;
  }

  /* ───── Дані для сервера ───── */

  function payload() {
    const m = delivery();
    const d = collect();
    return {
      items: lines.filter((l) => !l.unavailable).map((l) => ({ slug: l.slug, sizeId: l.size!.id, qty: l.qty })),
      name: d.name,
      lastName: isPostDelivery(m) ? d.lastName : '',
      phone: d.phone,
      email: d.email,
      contactVia: d.contactVia,
      delivery: {
        method: m,
        city: m === 'local' ? d.localCity : isPostDelivery(m) ? d.city : '',
        cityRef: m === 'nova_poshta' ? refs.city : '',
        branch: isPostDelivery(m) ? d.branch : '',
        branchRef: m === 'nova_poshta' ? refs.branch : '',
        address: m === 'local' ? d.address : '',
      },
      payment: d.payment,
      comment: d.comment,
    };
  }

  /* ───── Токен форми й Нова пошта ───── */

  let token = '';
  let tokenAt = 0;
  let npEnabled = false;
  async function fetchToken() {
    const r = await fetch(`${crm}/api/public/form-token`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = (await r.json()) as { token: string; np: boolean };
    token = j.token;
    tokenAt = Date.now();
    npEnabled = j.np;
    showPanels();
  }

  const npCombo = { enabled: false };
  setupCombo({
    input: el('city'),
    list: $(page, '#co-city-list'),
    enabled: () => npCombo.enabled,
    search: async (q) => {
      if (q.length < 2) return [];
      const r = await fetch(`${crm}/api/public/np/cities?q=${encodeURIComponent(q)}`);
      if (!r.ok) throw new Error();
      const j = (await r.json()) as { items: { ref: string; name: string; area: string }[] };
      return j.items.map((c) => ({ value: c.ref, label: c.name, hint: c.area }));
    },
    pick: (o) => {
      refs.city = o.value;
      refs.branch = '';
      el('branch').value = '';
      saveDraft();
    },
    typed: () => {
      refs.city = '';
      refs.branch = '';
    },
  });
  setupCombo({
    input: el('branch'),
    list: $(page, '#co-branch-list'),
    enabled: () => npCombo.enabled && Boolean(refs.city),
    search: async (q) => {
      const r = await fetch(`${crm}/api/public/np/warehouses?cityRef=${encodeURIComponent(refs.city)}&q=${encodeURIComponent(q)}`);
      if (!r.ok) throw new Error();
      const j = (await r.json()) as { items: { ref: string; name: string }[] };
      return j.items.map((w) => ({ value: w.ref, label: w.name }));
    },
    pick: (o) => {
      refs.branch = o.value;
      saveDraft();
    },
    typed: () => {
      refs.branch = '';
    },
    minChars: 0,
  });

  /* ───── Події форми ───── */

  const phone = el('phone');
  phone.addEventListener('focus', () => {
    if (!phone.value) phone.value = '+380 ';
  });
  phone.addEventListener('blur', () => {
    if (phone.value.replace(/\D/g, '') === '380') phone.value = '';
  });
  phone.addEventListener('input', () => {
    let d = phone.value.replace(/\D/g, '');
    if (d.startsWith('0')) d = `38${d}`;
    else if (d && !d.startsWith('380')) d = `380${d.replace(/^3?8?0?/, '')}`;
    // Після «+380 » набрали звичне «093…» — зайвий 0 прибираємо, коли номер переповнюється.
    if (d.length > 12 && d.startsWith('3800')) d = `380${d.slice(4)}`;
    phone.value = formatPhone(d);
  });

  form.addEventListener('input', () => {
    saveDraft();
    if (showErrors) paintErrors(validate().errors);
  });
  form.addEventListener('change', (e) => {
    if ((e.target as HTMLInputElement).name === 'delivery') {
      showPanels();
      if (showErrors) paintErrors(validate().errors);
    }
    saveDraft();
  });

  $(page, '[data-clear-draft]').addEventListener('click', () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* немає доступу */
    }
    form.reset();
    refs.city = refs.branch = '';
    showErrors = false;
    paintErrors({});
    formError.textContent = '';
    showPanels();
    renderSummary();
    el('name').focus();
  });

  function validate() {
    const r = validateOrderInput(payload());
    return r.ok ? { ok: true, errors: {} as OrderErrors } : { ok: false, errors: r.errors };
  }

  /* ───── Надсилання ───── */

  let sending = false;
  let idemKey = '';
  let lastBody = '';
  const submitButtons = [...page.querySelectorAll<HTMLButtonElement>('[data-submit]')];
  function setSending(on: boolean) {
    sending = on;
    submitButtons.forEach((b) => {
      b.classList.toggle('is-loading', on);
      b.setAttribute('aria-disabled', String(on));
      const t = $(b, '[data-submit-text]');
      t.textContent = on ? 'Надсилаємо…' : b.closest('[data-sticky]') ? 'Підтвердити' : 'Підтвердити замовлення';
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    netError.hidden = true;
    renderSummary();
    const check = validate();
    showErrors = true;
    const first = paintErrors(check.errors);
    if (!check.ok) {
      formError.textContent = check.errors.items ?? 'Заповніть поля, позначені червоним';
      formError.classList.add('is-shown');
      first?.focus();
      return;
    }
    formError.textContent = '';
    formError.classList.remove('is-shown');
    await send();
  });

  async function send(retried = false) {
    setSending(true);
    try {
      if (!token || Date.now() - tokenAt > 20 * 60 * 60 * 1000) await fetchToken();
      // Сервер відкидає форму, надіслану швидше ніж за 2 с після мітки, — чекаємо.
      const wait = 2100 - (Date.now() - tokenAt);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));

      const data = { ...payload(), token, website: el('website').value };
      const body = JSON.stringify(data);
      if (body !== lastBody) {
        idemKey = uuid();
        lastBody = body;
      }
      const res = await fetch(`${crm}/api/public/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body,
      });
      const json = await res.json().catch(() => ({}));

      if (res.status === 201) return done(json as OrderCreated);
      if (res.status === 409) return conflict(json as StockConflict);
      if (res.status === 422) return unavailable(json as UnavailableItems);
      if (res.status === 429) {
        return fail(`Забагато замовлень з цієї мережі за годину. Зателефонуйте нам: ${phoneText()}`);
      }
      if (res.status === 400 && json.error === 'token' && !retried) {
        token = '';
        return send(true);
      }
      if (res.status === 400 && json.error === 'invalid') {
        const firstErr = paintErrors(json.errors ?? {});
        return fail(json.errors?.items ?? 'Заповніть поля, позначені червоним', firstErr);
      }
      throw new Error(`HTTP ${res.status}`);
    } catch {
      setSending(false);
      netError.hidden = false;
      formError.textContent = '';
    }
  }

  function fail(msg: string, focus: HTMLElement | null = null) {
    setSending(false);
    formError.textContent = msg;
    formError.classList.add('is-shown');
    focus?.focus();
  }

  /** 409: залишку менше, ніж у кошику, — оновлюємо кількості й пояснюємо. */
  function conflict(j: StockConflict) {
    pageNotes = [];
    for (const it of j.items ?? []) {
      const line = lines.find((l) => l.slug === it.slug && (l.size?.id ?? null) === it.sizeId);
      const name = line?.item?.name ?? 'Товар';
      const label = line?.size?.label ?? '';
      if (it.available > 0) setLineQty(it.slug, line?.sizeId ?? it.sizeId, it.available);
      else removeLine(it.slug, line?.sizeId ?? it.sizeId);
      pageNotes.push(stockNote(name, label, it.available));
    }
    renderSummary();
    fail('Ми оновили кількість за залишками — перевірте замовлення й підтвердьте ще раз');
    notes.scrollIntoView({ block: 'center' });
  }

  /** 422: товари вже недоступні — прибираємо з кошика й пояснюємо. */
  function unavailable(j: UnavailableItems) {
    const names: string[] = [];
    for (const it of j.items ?? []) {
      const line = lines.find((l) => l.slug === it.slug && (l.size?.id ?? null) === it.sizeId) ?? lines.find((l) => l.slug === it.slug);
      names.push(line?.item?.name ?? 'Товар');
      removeLine(it.slug, line?.sizeId ?? it.sizeId);
    }
    pageNotes = [`${names.join(', ')} — більше недоступн${names.length > 1 ? 'і' : 'ий'}, ми прибрали з кошика`];
    renderSummary();
    fail('Деяких товарів уже немає — перевірте замовлення й підтвердьте ще раз');
    notes.scrollIntoView({ block: 'center' });
  }

  function done(j: OrderCreated) {
    const t = totals(lines);
    const d = collect();
    const m = delivery();
    const title = (input: string) =>
      form.querySelector(`input[name="${input}"]:checked`)?.closest('label')?.querySelector('.co-option__title')?.textContent?.trim() ?? '';
    const where =
      m === 'pickup' ? [page!.querySelector('.co-place strong')?.textContent?.trim()]
      : m === 'local' ? [d.localCity, d.address]
      : [d.city, d.branch];
    const info: DoneOrder = {
      ...j,
      units: t.units,
      itemsTotal: t.itemsTotal,
      preorders: lines.filter((l) => l.preorder && !l.unavailable).map((l) => `${l.item!.name} × ${l.qty}`).join(', '),
      delivery: [title('delivery'), ...where].filter(Boolean).join(', '),
      payment: title('payment'),
    };
    try {
      sessionStorage.setItem(ORDER_KEY, JSON.stringify(info));
    } catch {
      /* без підсумку — сторінка покаже короткий текст */
    }
    // Чернетка лишається (контакти — наступного разу), коментар — лише для цього замовлення.
    el<HTMLTextAreaElement>('comment').value = '';
    saveDraft();
    clearCart();
    location.assign(page!.dataset.done!);
  }

  function phoneText() {
    return document.querySelector('a[href^="tel:"]')?.textContent?.trim() ?? '';
  }

  /* ───── Старт ───── */

  applyDraft(readDraft());
  showPanels();
  renderSummary();
  document.addEventListener('cart:change', () => {
    if (!sending) renderSummary();
  });
  fetchToken().catch(() => {
    /* спробуємо ще раз під час надсилання */
  });

  // Телефон: липка панель, коли кнопка в підсумку не видна.
  const mainBtn = $(page, '.ct-sum [data-submit]');
  if ('IntersectionObserver' in window) {
    const mq = matchMedia('(max-width: 899px)');
    let visible = false;
    const update = () => (sticky.hidden = !mq.matches || visible || form.hidden);
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      update();
    }).observe(mainBtn);
    mq.addEventListener('change', update);
  }
}

/* ───── Підказки зі списку (combobox, ARIA 1.2) ───── */

interface ComboOption {
  value: string;
  label: string;
  hint?: string;
}
function setupCombo(o: {
  input: HTMLInputElement;
  list: HTMLElement;
  enabled: () => boolean;
  search: (q: string) => Promise<ComboOption[]>;
  pick: (opt: ComboOption) => void;
  typed: () => void;
  minChars?: number;
}) {
  const { input, list } = o;
  let options: ComboOption[] = [];
  let active = -1;
  let timer = 0;
  let seq = 0;

  const setup = () => {
    if (o.enabled()) {
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-controls', list.id);
      input.setAttribute('aria-expanded', String(!list.hidden));
    } else {
      ['role', 'aria-autocomplete', 'aria-controls', 'aria-expanded', 'aria-activedescendant'].forEach((a) => input.removeAttribute(a));
      close();
    }
  };
  const close = () => {
    list.hidden = true;
    active = -1;
    input.removeAttribute('aria-activedescendant');
    if (input.hasAttribute('role')) input.setAttribute('aria-expanded', 'false');
  };
  const render = () => {
    list.replaceChildren(
      ...options.map((opt, i) => {
        const li = document.createElement('li');
        li.id = `${list.id}-${i}`;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(i === active));
        li.className = 'co-list__opt';
        li.textContent = opt.label;
        if (opt.hint) {
          const s = document.createElement('span');
          s.textContent = opt.hint;
          li.append(s);
        }
        li.addEventListener('mousedown', (e) => {
          e.preventDefault();
          choose(i);
        });
        return li;
      }),
    );
    list.hidden = options.length === 0;
    input.setAttribute('aria-expanded', String(!list.hidden));
    if (active >= 0) {
      input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
      list.children[active]?.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };
  const choose = (i: number) => {
    const opt = options[i];
    if (!opt) return;
    input.value = opt.label;
    o.pick(opt);
    close();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const run = () => {
    const q = input.value.trim();
    if (q.length < (o.minChars ?? 2)) {
      options = [];
      return close();
    }
    const my = ++seq;
    o.search(q)
      .then((res) => {
        if (my !== seq || document.activeElement !== input) return;
        options = res;
        active = -1;
        render();
      })
      .catch(() => {
        options = [];
        close();
      });
  };

  input.addEventListener('focus', () => {
    setup();
    if (o.enabled() && (o.minChars ?? 2) === 0) run();
  });
  input.addEventListener('input', (e) => {
    if (!e.isTrusted) return;
    if (!o.enabled()) return;
    o.typed();
    clearTimeout(timer);
    timer = window.setTimeout(run, 250);
  });
  input.addEventListener('keydown', (e) => {
    if (!o.enabled() || list.hidden) {
      if (e.key === 'ArrowDown' && o.enabled()) run();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      active = (active + 1) % options.length;
      render();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      active = active <= 0 ? options.length - 1 : active - 1;
      render();
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  input.addEventListener('blur', close);
}

function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

