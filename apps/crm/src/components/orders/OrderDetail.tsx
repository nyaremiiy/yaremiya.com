"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  Check,
  CircleAlert,
  Copy,
  History,
  MessageCircle,
  PackageCheck,
  Phone,
  Plus,
  Search,
  Send,
  Truck,
  X,
  Minus,
} from "lucide-react";
import type { DeliveryMethod, OrderStatus } from "@yaremiya/shared/db/schema";
import { CANCEL_REASONS, CONTACT_LABELS, DELIVERY_LABELS, PAYMENT_LABELS, isPostDelivery } from "@yaremiya/shared/order-format";
import Button from "@/components/loading/Button";
import ProgressBar from "@/components/loading/ProgressBar";
import SaveStatus from "@/components/loading/SaveStatus";
import type { OrderDetail as Detail, OrderDetailItem, ProductOption } from "@/lib/orders-data";
import {
  addItem,
  addNote,
  advanceOrder,
  cancelOrder,
  removeItem,
  searchProducts,
  setDeliveryPrice,
  setItemPrice,
  setItemQty,
  setPaid,
  setTtn,
  type Shortage,
} from "@/lib/order-actions";
import { useAsyncAction } from "@/lib/use-async-action";
import { DELIVERY_ICONS, StatusChip, Thumb, uah } from "./parts";
import styles from "./orders.module.css";

type Result = { ok: true } | { ok: false; error?: string; shortage?: Shortage[] };

/** Кроки. Самовивіз — без «В дорозі», «Зібране» = «Готове до видачі». */
function stepsFor(method: DeliveryMethod): { status: OrderStatus; label: string }[] {
  const pickup = method === "pickup";
  return [
    { status: "new", label: "Нове" },
    { status: "confirmed", label: "Підтверджене" },
    { status: "packed", label: pickup ? "Готове до видачі" : "Зібране" },
    ...(pickup ? [] : [{ status: "shipped" as const, label: "В дорозі" }]),
    { status: "done", label: "Виконане" },
  ];
}
const RANK: Record<OrderStatus, number> = { new: 0, confirmed: 1, packed: 2, shipped: 3, done: 4, cancelled: -1 };

/** Головна кнопка — наступний крок (для ролі). null — кнопки немає. */
function nextStep(o: Detail, manage: boolean): { label: string; icon: ReactNode } | null {
  switch (o.status) {
    case "new":
      return manage ? { label: "Підтвердити замовлення", icon: <Check strokeWidth={1.75} aria-hidden="true" /> } : null;
    case "confirmed":
      return { label: "Позначити зібраним", icon: <PackageCheck strokeWidth={1.75} aria-hidden="true" /> };
    case "packed":
      if (o.deliveryMethod === "pickup") return { label: "Видано", icon: <Check strokeWidth={1.75} aria-hidden="true" /> };
      if (!manage) return null;
      if (o.deliveryMethod === "local") return { label: "Доставлено", icon: <Check strokeWidth={1.75} aria-hidden="true" /> };
      return { label: "Відправлено", icon: <Truck strokeWidth={1.75} aria-hidden="true" /> };
    case "shipped":
      return manage ? { label: "Виконано", icon: <Check strokeWidth={1.75} aria-hidden="true" /> } : null;
    default:
      return null;
  }
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/** Посилання на месенджер за номером. */
function messengerLinks(digits: string) {
  return {
    tel: `tel:+${digits}`,
    viber: `viber://chat?number=%2B${digits}`,
    telegram: `https://t.me/+${digits}`,
    whatsapp: `https://wa.me/${digits}`,
  };
}

export default function OrderDetail({ order: o, manage }: { order: Detail; manage: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [shortage, setShortage] = useState<Shortage[] | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);

  const advance = useAsyncAction(async (force: boolean) => {
    const r: Result = await advanceOrder(o.id, { force });
    handle(r);
  });
  const cancel = useAsyncAction(async (why: string) => {
    const r: Result = await cancelOrder(o.id, why);
    if (handle(r)) setCancelOpen(false);
  });

  function handle(r: Result): boolean {
    if (r.ok) {
      setError(null);
      setShortage(null);
      router.refresh();
      return true;
    }
    if (r.shortage) setShortage(r.shortage);
    else setError(r.error ?? "Не вдалося зберегти.");
    return false;
  }

  const step = nextStep(o, manage);
  const done = o.status === "done" || o.status === "cancelled";
  const editable = manage && (o.status === "new" || o.status === "confirmed");
  const pickup = o.deliveryMethod === "pickup";

  const mainButton = step && (
    <Button
      className={styles.mainAction}
      loading={advance.pending}
      loadingText="Зберігаємо…"
      icon={step.icon}
      onClick={() => void advance.run(false)}
    >
      {step.label}
    </Button>
  );
  const cancelButton = manage && !done && (
    <button type="button" className={styles.cancelButton} onClick={() => setCancelOpen(true)} aria-expanded={cancelOpen}>
      <Ban strokeWidth={1.75} aria-hidden="true" />
      <span className={styles.cancelText}>Скасувати</span>
    </button>
  );

  return (
    <>
      <header className={styles.detailHead}>
        <Link href="/orders" className={styles.back} aria-label="До списку замовлень">
          <ArrowLeft strokeWidth={1.75} aria-hidden="true" />
        </Link>
        <div className={styles.detailTitleWrap}>
          <div className={styles.detailTitleRow}>
            <h1 className={styles.detailTitle}>Замовлення №{o.number}</h1>
            <StatusChip status={o.status} pickup={pickup} />
          </div>
          <p className={styles.detailSub}>
            {o.when} · {o.sourceLabel}
            {o.total !== null && <> · {uah(o.total)}</>}
          </p>
        </div>
        <div className={styles.detailActions}>
          {cancelButton}
          {mainButton}
        </div>
        <ProgressBar placement="topBar" />
      </header>

      <div className={styles.detailBody}>
        <div role="alert">
          {error && (
            <p className={styles.alert}>
              <CircleAlert strokeWidth={1.75} aria-hidden="true" />
              {error}
            </p>
          )}
          {advance.status === "error" && (
            <p className={styles.alert}>
              <CircleAlert strokeWidth={1.75} aria-hidden="true" />
              Не вдалося зберегти. Перевірте зв’язок і спробуйте ще.
            </p>
          )}
        </div>

        {o.status === "cancelled" && (
          <p className={styles.cancelledNote}>
            <Ban strokeWidth={1.75} aria-hidden="true" />
            Замовлення скасоване{o.cancelReason ? `: ${o.cancelReason}` : ""}.
          </p>
        )}

        {o.status !== "cancelled" && <Stepper status={o.status} method={o.deliveryMethod} />}

        {shortage && (
          <section className={styles.warnBlock} aria-labelledby="shortage-title">
            <h2 id="shortage-title" className={styles.warnTitle}>
              На складі не вистачає
            </h2>
            <ul className={styles.warnList}>
              {shortage.map((s, i) => (
                <li key={i}>
                  {s.name} {s.sizeLabel}: потрібно {s.need}, є {s.available}
                </li>
              ))}
            </ul>
            <p className={styles.sub}>Змініть кількість у товарах нижче або підтвердіть усе одно — спишемо стільки, скільки є.</p>
            <div className={styles.warnActions}>
              <Button className={styles.mainAction} loading={advance.pending} loadingText="Зберігаємо…" onClick={() => void advance.run(true)}>
                Усе одно підтвердити
              </Button>
              <button type="button" className={styles.textButton} onClick={() => setShortage(null)}>
                Змінити кількість
              </button>
            </div>
          </section>
        )}

        {cancelOpen && (
          <section className={styles.cancelBlock} aria-labelledby="cancel-title">
            <h2 id="cancel-title" className={styles.cancelTitle}>
              Причина скасування
            </h2>
            <div className={styles.reasonChips} role="radiogroup" aria-labelledby="cancel-title">
              {CANCEL_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={reason === r}
                  className={styles.reasonChip}
                  onClick={() => setReason(r)}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className={styles.warnActions}>
              <Button
                className={styles.dangerButton}
                disabled={!reason}
                loading={cancel.pending}
                loadingText="Скасовуємо…"
                onClick={() => reason && void cancel.run(reason)}
              >
                Скасувати замовлення
              </Button>
              <button type="button" className={styles.textButton} onClick={() => setCancelOpen(false)}>
                Не скасовувати
              </button>
            </div>
            <p className={styles.sub}>
              {o.status === "new" ? "Склад не змінюється — товари ще не списували." : "Товари повернуться на склад."}
            </p>
            <SaveStatus status={cancel.status === "error" ? "error" : "idle"} onRetry={cancel.retry} />
          </section>
        )}

        <div className={styles.cols}>
          <div className={styles.colMain}>
            <ItemsCard order={o} editable={editable} manage={manage} />
            {o.customerComment && (
              <section className={`${styles.panel} ${styles.orderComment}`} aria-labelledby="comment-title">
                <h2 id="comment-title" className={styles.panelTitle}>
                  Коментар клієнта
                </h2>
                <p className={styles.comment}>{o.customerComment}</p>
              </section>
            )}
            <NotesCard order={o} />
          </div>
          <div className={styles.colSide}>
            <ClientCard order={o} />
            <DeliveryCard order={o} manage={manage} />
            {o.paymentMethod && <PaymentCard order={o} manage={manage} />}
          </div>
        </div>
      </div>

      {/* Телефон: липка нижня панель — «⊘» + наступний крок */}
      {(step || (manage && !done)) && (
        <div className={styles.stickyBar}>
          {manage && !done && (
            <button type="button" className={styles.stickyCancel} aria-label="Скасувати замовлення" onClick={() => setCancelOpen(true)}>
              <Ban strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          {mainButton}
        </div>
      )}
    </>
  );
}

function Stepper({ status, method }: { status: OrderStatus; method: DeliveryMethod }) {
  const steps = stepsFor(method);
  const current = RANK[status];
  return (
    <ol className={styles.steps} aria-label="Етапи замовлення">
      {steps.map((s, i) => {
        const rank = RANK[s.status];
        const state = rank < current || status === "done" ? "done" : rank === current ? "current" : "todo";
        return (
          <li key={s.status} className={`${styles.step} ${styles[`step_${state}`]}`} aria-current={state === "current" ? "step" : undefined}>
            <span className={styles.stepDot}>{state === "done" ? <Check strokeWidth={2.25} aria-hidden="true" /> : i + 1}</span>
            <span className={styles.stepLabel}>
              {s.label}
              {state === "done" && <span className="visually-hidden"> — пройдено</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* ───── Товари ───── */

function ItemsCard({ order: o, editable, manage }: { order: Detail; editable: boolean; manage: boolean }) {
  const regular = o.items.filter((i) => !i.isPreorder);
  const pre = o.items.filter((i) => i.isPreorder);
  const [adding, setAdding] = useState(false);
  const canPrice = manage && o.status !== "done" && o.status !== "cancelled";

  return (
    <section className={`${styles.panel} ${styles.orderItems}`} aria-labelledby="items-title">
      <h2 id="items-title" className={styles.panelTitle}>
        Товари
      </h2>
      <ul className={styles.itemList}>
        {regular.map((i) => (
          <ItemRow key={i.id} item={i} editable={editable} worker={!manage} />
        ))}
      </ul>
      {pre.length > 0 && (
        <>
          <h3 className={styles.groupTitle}>Передзамовлення на весну</h3>
          <ul className={styles.itemList}>
            {pre.map((i) => (
              <ItemRow key={i.id} item={i} editable={editable} worker={!manage} pricing={canPrice} />
            ))}
          </ul>
          {pre.some((i) => i.unitPrice === null) && manage && (
            <p className={styles.sub}>Ціни немає — повідомте клієнту, коли розсада буде готова, і впишіть ціну.</p>
          )}
        </>
      )}
      {editable &&
        (adding ? (
          <AddItem orderId={o.id} onClose={() => setAdding(false)} />
        ) : (
          <button type="button" className={styles.addItem} onClick={() => setAdding(true)}>
            <Plus strokeWidth={1.75} aria-hidden="true" />
            Додати товар
          </button>
        ))}
      {o.itemsTotal !== null && <Totals order={o} manage={manage} />}
    </section>
  );
}

function ItemRow({ item: i, editable, worker, pricing = false }: { item: OrderDetailItem; editable: boolean; worker: boolean; pricing?: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const act = useAsyncAction(async (fn: () => Promise<Result>) => {
    const r = await fn();
    if (r.ok) {
      setErr(null);
      router.refresh();
    } else setErr(r.error ?? "Не вдалося зберегти.");
  });
  const title = [i.name, i.sizeLabel].filter(Boolean).join(" ");
  const meta = [
    i.sizeLabel,
    i.unitPrice !== null && !i.isPreorder ? `${uah(i.unitPrice)}` : null,
    i.isPreorder ? "передзамовлення" : null,
    i.stock !== null ? `на складі: ${i.stock}` : null,
  ].filter(Boolean);
  const sum = i.unitPrice !== null ? uah(i.unitPrice * i.qty) : "—";

  return (
    <li className={`${styles.item} ${act.pending ? styles.dimmed : ""}`}>
      <Thumb src={i.photo} size={48} />
      <span className={styles.itemText}>
        <span className={styles.itemName}>{i.name}</span>
        <span className={styles.sub}>{meta.join(" · ")}</span>
        {err && (
          <span className={styles.itemErr} role="alert">
            {err}
          </span>
        )}
      </span>
      {editable ? (
        <span className={styles.qty} role="group" aria-label={`Кількість: ${title}`}>
          <button
            type="button"
            aria-label="Менше"
            disabled={i.qty <= 1 || act.pending}
            onClick={() => void act.run(() => setItemQty(i.id, i.qty - 1))}
          >
            <Minus strokeWidth={1.75} aria-hidden="true" />
          </button>
          <span aria-live="polite">{i.qty}</span>
          <button type="button" aria-label="Більше" disabled={act.pending} onClick={() => void act.run(() => setItemQty(i.id, i.qty + 1))}>
            <Plus strokeWidth={1.75} aria-hidden="true" />
          </button>
        </span>
      ) : (
        <span className={styles.qtyStatic}>× {i.qty}</span>
      )}
      {pricing ? (
        <PriceInput item={i} onSave={(p) => void act.run(() => setItemPrice(i.id, p))} />
      ) : (
        !worker && <span className={styles.itemSum}>{sum}</span>
      )}
      {editable && (
        <button
          type="button"
          className={styles.removeItem}
          aria-label={`Прибрати: ${title}`}
          disabled={act.pending}
          onClick={() => void act.run(() => removeItem(i.id))}
        >
          <X strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

function PriceInput({ item, onSave }: { item: OrderDetailItem; onSave: (price: number | null) => void }) {
  const id = useId();
  const [value, setValue] = useState(item.unitPrice?.toString() ?? "");
  useEffect(() => setValue(item.unitPrice?.toString() ?? ""), [item.unitPrice]);
  const commit = () => {
    const t = value.trim();
    const price = t ? Number(t) : null;
    if (price !== null && (!Number.isInteger(price) || price < 0)) return;
    if (price !== item.unitPrice) onSave(price);
  };
  return (
    <span className={styles.priceInput}>
      <label htmlFor={id} className="visually-hidden">
        Ціна за шт., грн: {item.name}
      </label>
      <input
        id={id}
        inputMode="numeric"
        placeholder="ціна"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      <span aria-hidden="true">грн/шт</span>
    </span>
  );
}

function AddItem({ orderId, onClose }: { orderId: number; onClose: () => void }) {
  const router = useRouter();
  const inputId = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ProductOption[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const add = useAsyncAction(async (sizeId: number) => {
    const r = await addItem(orderId, sizeId, 1);
    if (r.ok) {
      router.refresh();
      onClose();
    } else setErr(r.error);
  });

  useEffect(() => {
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
      <div className={styles.addHead}>
        <label htmlFor={inputId} className={styles.label}>
          Додати товар
        </label>
        <button type="button" className={styles.textButton} onClick={onClose}>
          Закрити
        </button>
      </div>
      <span className={styles.searchField}>
        <Search strokeWidth={1.75} aria-hidden="true" />
        <input id={inputId} type="search" className={styles.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Назва товару" autoFocus />
      </span>
      {err && (
        <p className={styles.itemErr} role="alert">
          {err}
        </p>
      )}
      <ul className={styles.addResults} aria-live="polite">
        {results?.length === 0 && <li className={styles.sub}>Нічого не знайдено</li>}
        {results?.map((p) => (
          <li key={p.plantId} className={styles.addResult}>
            <Thumb src={p.photo} size={40} />
            <span className={styles.itemText}>
              <span className={styles.itemName}>{p.name}</span>
              <span className={styles.sizeButtons}>
                {p.sizes.map((s) => (
                  <button key={s.id} type="button" className={styles.sizeButton} disabled={add.pending} onClick={() => void add.run(s.id)}>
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

function Totals({ order: o, manage }: { order: Detail; manage: boolean }) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(o.deliveryPrice?.toString() ?? "");
  useEffect(() => setValue(o.deliveryPrice?.toString() ?? ""), [o.deliveryPrice]);
  const save = useAsyncAction(async (price: number | null) => {
    const r = await setDeliveryPrice(o.id, price);
    if (r.ok) router.refresh();
    else throw new Error(r.error);
  });
  const delivery =
    o.deliveryMethod === "pickup"
      ? "безкоштовно (самовивіз)"
      : o.deliveryMethod === "nova_poshta"
        ? "оплачує отримувач (НП)"
        : o.deliveryMethod === "ukrposhta"
          ? "оплачує отримувач (Укрпошта)"
          : o.deliveryPrice
            ? uah(o.deliveryPrice)
            : "безкоштовно";
  const editDelivery = manage && o.deliveryMethod === "local" && o.status !== "cancelled" && o.status !== "done";
  const commit = () => {
    const price = value.trim() ? Number(value) : null;
    if (price !== o.deliveryPrice) void save.run(price || null);
  };

  return (
    <>
    <dl className={styles.totals}>
      <div>
        <dt>Товари</dt>
        <dd>{uah(o.itemsTotal ?? 0)}</dd>
      </div>
      <div>
        <dt>{editDelivery ? <label htmlFor={id}>Доставка</label> : "Доставка"}</dt>
        <dd>
          {editDelivery ? (
            <span className={styles.priceInput}>
              <input
                id={id}
                inputMode="numeric"
                placeholder="0"
                value={value}
                onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
                onBlur={commit}
                onKeyDown={(e) => e.key === "Enter" && commit()}
                aria-describedby={`${id}-hint`}
              />
              <span aria-hidden="true">грн</span>
              <span id={`${id}-hint`} className="visually-hidden">
                Порожньо — безкоштовно
              </span>
            </span>
          ) : (
            delivery
          )}
        </dd>
      </div>
      <div className={styles.totalRow}>
        <dt>До оплати</dt>
        <dd>{uah(o.total ?? 0)}</dd>
      </div>
    </dl>
    <SaveStatus status={save.status === "error" ? "error" : "idle"} onRetry={save.retry} />
    </>
  );
}

/* ───── Права колонка ───── */

function ClientCard({ order: o }: { order: Detail }) {
  const full = [o.customerName, o.customerLastName].filter(Boolean).join(" ");
  const links = o.phoneDigits ? messengerLinks(o.phoneDigits) : null;
  return (
    <section className={`${styles.panel} ${styles.orderClient}`} aria-labelledby="client-title">
      <h2 id="client-title" className={styles.panelTitle}>
        Клієнт
      </h2>
      <div className={styles.client}>
        <span className={styles.initials} aria-hidden="true">
          {initials(full)}
        </span>
        <span className={styles.itemText}>
          <span className={styles.itemName}>{full}</span>
          {o.phone && (
            <span className={styles.sub}>
              {o.phone}
              {o.email && <> · {o.email}</>}
            </span>
          )}
        </span>
      </div>
      {o.contactVia && (
        <p className={styles.viaChip}>
          <MessageCircle strokeWidth={1.75} aria-hidden="true" />
          {o.contactVia === "call" ? "Просить подзвонити" : `Просить підтвердити у ${CONTACT_LABELS[o.contactVia]}`}
        </p>
      )}
      {links && (
        <div className={styles.contactGrid}>
          <a href={links.tel} className={styles.contactPrimary}>
            <Phone strokeWidth={1.75} aria-hidden="true" /> Подзвонити
          </a>
          <a href={links.viber} className={styles.contactButton}>
            <MessageCircle strokeWidth={1.75} aria-hidden="true" /> Viber
          </a>
          <a href={links.telegram} className={styles.contactButton} target="_blank" rel="noopener noreferrer">
            <Send strokeWidth={1.75} aria-hidden="true" /> Telegram
          </a>
          <a href={links.whatsapp} className={styles.contactButton} target="_blank" rel="noopener noreferrer">
            <MessageCircle strokeWidth={1.75} aria-hidden="true" /> WhatsApp
          </a>
        </div>
      )}
      {o.previous && o.phoneDigits && (
        <p className={styles.previous}>
          <History strokeWidth={1.75} aria-hidden="true" />
          {o.previous.count ? (
            <Link href={`/orders?q=${o.phoneDigits}`}>
              Раніше: {o.previous.count} {plural(o.previous.count, "замовлення", "замовлення", "замовлень")} на {uah(o.previous.sum)}
            </Link>
          ) : (
            "Перше замовлення"
          )}
        </p>
      )}
    </section>
  );
}

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

function DeliveryCard({ order: o, manage }: { order: Detail; manage: boolean }) {
  const Icon = DELIVERY_ICONS[o.deliveryMethod];
  const post = isPostDelivery(o.deliveryMethod);
  const recipient = [o.customerLastName, o.customerName].filter(Boolean).join(" ");
  const showTtn = manage && post && (o.status === "packed" || o.status === "shipped" || o.status === "done");
  return (
    <section className={`${styles.panel} ${styles.orderDelivery}`} aria-labelledby="delivery-title">
      <h2 id="delivery-title" className={styles.panelTitle}>
        Отримання
      </h2>
      <div className={styles.deliveryInfo}>
        <Icon strokeWidth={1.75} aria-hidden="true" />
        <div>
          <p className={styles.deliveryLine}>
            <strong>{DELIVERY_LABELS[o.deliveryMethod]}</strong>
            {post && " — відділення"}
          </p>
          {o.deliveryMethod === "pickup" && <p className={styles.deliveryLine}>с. Мужиловичі, вул. Івана Франка, 3</p>}
          {o.deliveryCity && (
            <p className={styles.deliveryLine}>
              {[o.deliveryCity, o.deliveryBranch, o.deliveryAddress].filter(Boolean).join(", ")}
            </p>
          )}
          {post && recipient && manage && <p className={styles.deliveryLine}>Отримувач: {recipient}</p>}
        </div>
      </div>
      {showTtn && <TtnBlock order={o} />}
    </section>
  );
}

function TtnBlock({ order: o }: { order: Detail }) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(o.ttn ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => setValue(o.ttn ?? ""), [o.ttn]);
  const save = useAsyncAction(async () => {
    const r = await setTtn(o.id, value);
    if (r.ok) {
      setErr(null);
      router.refresh();
    } else setErr(r.error);
  });
  const carrier = o.deliveryMethod === "nova_poshta" ? "Новою поштою" : "Укрпоштою";
  const message = `Ваше замовлення №${o.number} відправлено ${carrier}, ТТН ${o.ttn}. ЯРЕМІЯ — простір рослин`;

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote(done);
    } catch {
      setNote("Не вдалося скопіювати — виділіть і скопіюйте вручну.");
    }
  }

  function sendToClient() {
    if (!o.phoneDigits) return;
    const links = messengerLinks(o.phoneDigits);
    const via = o.contactVia ?? "call";
    // WhatsApp і SMS приймають готовий текст; у Viber і Telegram — копіюємо текст і відкриваємо чат.
    if (via === "whatsapp") window.open(`${links.whatsapp}?text=${encodeURIComponent(message)}`, "_blank", "noopener");
    else if (via === "call") window.location.href = `sms:+${o.phoneDigits}?body=${encodeURIComponent(message)}`;
    else {
      void copy(message, "Текст скопійовано — вставте його в чат.");
      window.location.href = via === "viber" ? links.viber : links.telegram;
    }
  }

  const dirty = value.replace(/\s/g, "") !== (o.ttn ?? "");
  return (
    <div className={styles.ttn}>
      <label htmlFor={id} className={styles.label}>
        Номер ТТН
      </label>
      <div className={styles.ttnRow}>
        <input
          id={id}
          className={styles.input}
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-err` : `${id}-hint`}
          placeholder="20450000000000"
        />
        <button type="button" className={styles.iconButton} aria-label="Скопіювати ТТН" disabled={!value} onClick={() => void copy(value, "ТТН скопійовано.")}>
          <Copy strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {err ? (
        <p id={`${id}-err`} className={styles.itemErr} role="alert">
          {err}
        </p>
      ) : (
        <p id={`${id}-hint`} className={styles.hintSmall}>
          Після збереження — кнопка «Надіслати клієнту» відкриває месенджер з готовим текстом і ТТН.
        </p>
      )}
      <div className={styles.ttnActions}>
        {dirty && (
          <Button className={styles.secondary} loading={save.pending} loadingText="Зберігаємо…" onClick={() => void save.run()}>
            Зберегти ТТН
          </Button>
        )}
        {o.ttn && !dirty && (
          <button type="button" className={styles.secondary} onClick={sendToClient}>
            <Send strokeWidth={1.75} aria-hidden="true" /> Надіслати клієнту
          </button>
        )}
      </div>
      <p role="status" className={styles.hintSmall}>
        {note}
      </p>
    </div>
  );
}

function PaymentCard({ order: o, manage }: { order: Detail; manage: boolean }) {
  const router = useRouter();
  const toggle = useAsyncAction(async (paid: boolean) => {
    const r = await setPaid(o.id, paid);
    if (r.ok) router.refresh();
    else throw new Error(r.error);
  });
  const post = isPostDelivery(o.deliveryMethod);
  const method = o.paymentMethod!;
  const label = method === "cod" ? `${PAYMENT_LABELS.cod}${post ? " — накладений платіж" : ""}` : `${PAYMENT_LABELS.iban} — реквізити надсилає менеджер`;
  return (
    <section className={`${styles.panel} ${styles.orderPayment}`} aria-labelledby="pay-title">
      <h2 id="pay-title" className={styles.panelTitle}>
        Оплата
      </h2>
      <p className={styles.sub}>{label}</p>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(o.isPaid)}
        className={styles.switch}
        disabled={!manage || toggle.pending || o.status === "cancelled"}
        onClick={() => void toggle.run(!o.isPaid)}
      >
        <span className={styles.switchTrack} aria-hidden="true">
          <span className={styles.switchThumb} />
        </span>
        {o.isPaid ? "Оплачено" : "Не оплачено"}
      </button>
      <SaveStatus status={toggle.status === "error" ? "error" : "idle"} onRetry={toggle.retry} />
    </section>
  );
}

function NotesCard({ order: o }: { order: Detail }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const save = useAsyncAction(async () => {
    const r = await addNote(o.id, text);
    if (!r.ok) throw new Error(r.error);
    setText("");
    router.refresh();
  });
  return (
    <section className={`${styles.panel} ${styles.orderNotes}`} aria-labelledby="notes-title">
      <h2 id="notes-title" className={styles.panelTitle}>
        Нотатки й історія
      </h2>
      <label htmlFor={id} className="visually-hidden">
        Нотатка для команди
      </label>
      <textarea
        id={id}
        className={styles.textarea}
        placeholder="Нотатка для команди — клієнт її не бачить"
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
      />
      {text.trim() && (
        <Button className={styles.secondary} loading={save.pending} loadingText="Додаємо…" onClick={() => void save.run()}>
          Додати нотатку
        </Button>
      )}
      <SaveStatus status={save.status} onRetry={save.retry} savedText="Нотатку додано" />
      <ol className={styles.events}>
        {o.events.map((e) => (
          <li key={e.id} className={e.type === "note" ? styles.eventNote : undefined}>
            <span className={styles.eventTime}>{e.when}</span>
            <span className={styles.eventDot} aria-hidden="true" />
            <span>
              {e.type === "note" && <strong>Нотатка: </strong>}
              {e.text}
              {e.author && <span className={styles.sub}> — {e.author}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
