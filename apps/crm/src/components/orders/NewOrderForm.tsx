"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Minus, Plus, Search, X } from "lucide-react";
import type { ContactVia, DeliveryMethod, PaymentMethod } from "@yaremiya/shared/db/schema";
import {
  CONTACT_LABELS,
  CONTACT_VIA,
  DELIVERY_LABELS,
  DELIVERY_METHODS,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  formatPhone,
  isPostDelivery,
  validateOrderInput,
  type OrderErrors,
} from "@yaremiya/shared/order-format";
import Button from "@/components/loading/Button";
import type { ProductOption } from "@/lib/orders-data";
import { createManualOrder, searchProducts } from "@/lib/order-actions";
import { useAsyncAction } from "@/lib/use-async-action";
import { Thumb, uah } from "./parts";
import styles from "./orders.module.css";

type Line = { slug: string; sizeId: number; name: string; label: string; price: number | null; qty: number; photo: string | null };

/** Нове замовлення з телефону (`source = phone`): ті самі блоки й перевірки, що й на сайті. */
export default function NewOrderForm() {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>([]);
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("+380");
  const [email, setEmail] = useState("");
  const [contactVia, setContactVia] = useState<ContactVia>("call");
  const [method, setMethod] = useState<DeliveryMethod>("pickup");
  const [city, setCity] = useState("");
  const [branch, setBranch] = useState("");
  const [address, setAddress] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("cod");
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<OrderErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  const payload = () => ({
    items: lines.map((l) => ({ slug: l.slug, sizeId: l.sizeId, qty: l.qty })),
    name,
    lastName,
    phone,
    email,
    contactVia,
    delivery: { method, city, cityRef: "", branch, branchRef: "", address },
    payment,
    comment,
  });

  const submit = useAsyncAction(async () => {
    const r = await createManualOrder(payload());
    if (r.ok) router.push(`/orders/${r.number}`);
    else showErrors(r.errors);
  });

  function showErrors(e: OrderErrors) {
    setErrors(e);
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-error-focus]')?.focus());
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const check = validateOrderInput(payload());
    if (!check.ok) return showErrors(check.errors);
    setErrors({});
    void submit.run();
  }

  const total = lines.reduce((s, l) => s + (l.price ?? 0) * l.qty, 0);
  const post = isPostDelivery(method);

  return (
    <form ref={formRef} className={styles.newForm} onSubmit={onSubmit} noValidate>
      <section className={styles.panel} aria-labelledby="n-items">
        <h2 id="n-items" className={styles.panelTitle}>
          Товари
        </h2>
        {lines.length > 0 && (
          <ul className={styles.itemList}>
            {lines.map((l, idx) => (
              <li key={l.sizeId} className={styles.item}>
                <Thumb src={l.photo} size={44} />
                <span className={styles.itemText}>
                  <span className={styles.itemName}>{l.name}</span>
                  <span className={styles.sub}>
                    {l.label}
                    {l.price !== null ? ` · ${uah(l.price)}` : " · без ціни"}
                  </span>
                </span>
                <span className={styles.qty} role="group" aria-label={`Кількість: ${l.name}`}>
                  <button type="button" aria-label="Менше" disabled={l.qty <= 1} onClick={() => setLines(lines.map((x, i) => (i === idx ? { ...x, qty: x.qty - 1 } : x)))}>
                    <Minus strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  <span>{l.qty}</span>
                  <button type="button" aria-label="Більше" onClick={() => setLines(lines.map((x, i) => (i === idx ? { ...x, qty: Math.min(999, x.qty + 1) } : x)))}>
                    <Plus strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </span>
                <span className={styles.itemSum}>{l.price !== null ? uah(l.price * l.qty) : "—"}</span>
                <button type="button" className={styles.removeItem} aria-label={`Прибрати: ${l.name}`} onClick={() => setLines(lines.filter((_, i) => i !== idx))}>
                  <X strokeWidth={1.75} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <ProductPicker
          invalid={Boolean(errors.items)}
          onPick={(p, s) => {
            const same = lines.find((l) => l.sizeId === s.id);
            if (same) setLines(lines.map((l) => (l.sizeId === s.id ? { ...l, qty: l.qty + 1 } : l)));
            else setLines([...lines, { slug: p.slug, sizeId: s.id, name: p.name, label: s.label, price: s.price, qty: 1, photo: p.photo }]);
            setErrors((e) => ({ ...e, items: undefined }));
          }}
        />
        {errors.items && <FieldError id="err-items" text={errors.items} />}
        {lines.length > 0 && (
          <dl className={styles.totals}>
            <div className={styles.totalRow}>
              <dt>Товари</dt>
              <dd>{uah(total)}</dd>
            </div>
          </dl>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="n-contacts">
        <h2 id="n-contacts" className={styles.panelTitle}>
          Клієнт
        </h2>
        <div className={styles.formGrid}>
          <Field label="Ім’я *" error={errors.name}>
            {(p) => <input {...p} className={styles.input} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="off" />}
          </Field>
          <Field label="Телефон *" error={errors.phone}>
            {(p) => (
              <input
                {...p}
                className={styles.input}
                inputMode="tel"
                value={phone}
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, "");
                  setPhone(formatPhone(d.startsWith("380") ? d : `380${d.replace(/^0/, "")}`) || "+380");
                }}
              />
            )}
          </Field>
          <Field label="E-mail" error={errors.email}>
            {(p) => <input {...p} className={styles.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
        </div>
        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>Як підтвердити</legend>
          <div className={styles.reasonChips}>
            {CONTACT_VIA.map((c) => (
              <label key={c} className={styles.radioChip}>
                <input type="radio" name="contactVia" value={c} checked={contactVia === c} onChange={() => setContactVia(c)} />
                {CONTACT_LABELS[c]}
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section className={styles.panel} aria-labelledby="n-delivery">
        <h2 id="n-delivery" className={styles.panelTitle}>
          Отримання
        </h2>
        <div className={styles.reasonChips}>
          {DELIVERY_METHODS.map((m) => (
            <label key={m} className={styles.radioChip}>
              <input type="radio" name="delivery" value={m} checked={method === m} onChange={() => setMethod(m)} />
              {DELIVERY_LABELS[m]}
            </label>
          ))}
        </div>
        {(post || method === "local") && (
          <div className={styles.formGrid}>
            {post && (
              <Field label="Прізвище *" error={errors.lastName}>
                {(p) => <input {...p} className={styles.input} value={lastName} onChange={(e) => setLastName(e.target.value)} />}
              </Field>
            )}
            <Field label={method === "local" ? "Населений пункт *" : "Місто *"} error={errors.city}>
              {(p) => <input {...p} className={styles.input} value={city} onChange={(e) => setCity(e.target.value)} />}
            </Field>
            {post && (
              <Field label={method === "nova_poshta" ? "Відділення або поштомат *" : "Відділення або індекс *"} error={errors.branch}>
                {(p) => <input {...p} className={styles.input} value={branch} onChange={(e) => setBranch(e.target.value)} />}
              </Field>
            )}
            {method === "local" && (
              <Field label="Вулиця й будинок *" error={errors.address}>
                {(p) => <input {...p} className={styles.input} value={address} onChange={(e) => setAddress(e.target.value)} />}
              </Field>
            )}
          </div>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="n-pay">
        <h2 id="n-pay" className={styles.panelTitle}>
          Оплата
        </h2>
        <div className={styles.reasonChips}>
          {PAYMENT_METHODS.map((m) => (
            <label key={m} className={styles.radioChip}>
              <input type="radio" name="payment" value={m} checked={payment === m} onChange={() => setPayment(m)} />
              {PAYMENT_LABELS[m]}
            </label>
          ))}
        </div>
        <Field label="Коментар" error={errors.comment}>
          {(p) => <textarea {...p} className={styles.textarea} value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />}
        </Field>
      </section>

      <div className={styles.formActions}>
        {Object.values(errors).some(Boolean) && (
          <p className={styles.alert} role="alert">
            <CircleAlert strokeWidth={1.75} aria-hidden="true" />
            Заповніть поля, позначені червоним
          </p>
        )}
        {submit.status === "error" && (
          <p className={styles.alert} role="alert">
            <CircleAlert strokeWidth={1.75} aria-hidden="true" />
            Не вдалося зберегти. Спробуйте ще раз.
          </p>
        )}
        <Button type="submit" className={styles.mainAction} loading={submit.pending} loadingText="Створюємо…">
          Створити замовлення
        </Button>
      </div>
    </form>
  );
}

function FieldError({ id, text }: { id: string; text: string }) {
  return (
    <p id={id} className={styles.itemErr}>
      <CircleAlert strokeWidth={1.75} aria-hidden="true" />
      {text}
    </p>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {children({ id, ...(error ? { "aria-invalid": true, "aria-describedby": `${id}-err` } : {}) })}
      {error && <FieldError id={`${id}-err`} text={error} />}
    </div>
  );
}

function ProductPicker({ onPick, invalid }: { onPick: (p: ProductOption & { slug: string }, s: ProductOption["sizes"][number]) => void; invalid: boolean }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<(ProductOption & { slug: string })[]>([]);
  useEffect(() => {
    if (!q.trim()) {
      setResults([]);
      return;
    }
    let alive = true;
    const t = setTimeout(async () => {
      const list = await searchProducts(q);
      if (alive) setResults(list);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <div className={styles.addBox}>
      <label htmlFor={id} className={styles.label}>
        Додати товар
      </label>
      <span className={styles.searchField}>
        <Search strokeWidth={1.75} aria-hidden="true" />
        <input
          id={id}
          type="search"
          className={styles.input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Почніть вводити назву"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? "err-items" : undefined}
          data-error-focus={invalid || undefined}
        />
      </span>
      <ul className={styles.addResults} aria-live="polite">
        {q.trim() && results.length === 0 && <li className={styles.sub}>Нічого не знайдено</li>}
        {results.map((p) => (
          <li key={p.plantId} className={styles.addResult}>
            <Thumb src={p.photo} size={40} />
            <span className={styles.itemText}>
              <span className={styles.itemName}>{p.name}</span>
              <span className={styles.sizeButtons}>
                {p.sizes.map((s) => (
                  <button key={s.id} type="button" className={styles.sizeButton} onClick={() => onPick(p, s)}>
                    {s.label}
                    {s.price !== null ? ` · ${uah(s.price)}` : ""}
                    {s.stock !== null ? ` · ${s.stock} шт.` : ""}
                  </button>
                ))}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
