"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Info, SearchX } from "lucide-react";
import type { OrderRow, OrdersTab } from "@/lib/orders-data";
import { DELIVERY_ICONS, StatusChip, Thumb, uah } from "./parts";
import styles from "./orders.module.css";

/** Нові замовлення підтягуються самі, поки вкладка відкрита (без звуку). */
const POLL_MS = 30_000;

export function useOrdersPolling(newCount: number, title: string) {
  const router = useRouter();
  useEffect(() => {
    document.title = newCount > 0 ? `(${newCount}) ${title} — ЯРЕМІЯ CRM` : `${title} — ЯРЕМІЯ CRM`;
  }, [newCount, title]);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(tick, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);
}

type Tab = { id: OrdersTab; label: string; count: number };

export default function OrdersList({
  tabs,
  tab,
  q,
  rows,
  page,
  pages,
  total,
  worker,
  newCount,
}: {
  tabs: Tab[];
  tab: OrdersTab;
  q: string;
  rows: OrderRow[];
  page: number;
  pages: number;
  total: number;
  worker: boolean;
  newCount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useOrdersPolling(newCount, worker ? "Видача" : "Замовлення");

  const href = (next: Partial<{ tab: OrdersTab; page: number; q: string }>) => {
    const p = new URLSearchParams();
    const t = next.tab ?? tab;
    const query = next.q ?? q;
    if (t !== (query ? "all" : "new")) p.set("tab", t);
    if (query) p.set("q", query);
    if ((next.page ?? 1) > 1) p.set("page", String(next.page));
    const s = p.toString();
    return s ? `/orders?${s}` : "/orders";
  };
  const go = (url: string) => startTransition(() => router.push(url));

  return (
    <div className={styles.content}>
      {!worker && (
        <nav className={styles.tabs} aria-label="Статус замовлень">
          {tabs.map((t) => (
            <Link
              key={t.id}
              href={href({ tab: t.id, page: 1 })}
              className={styles.tab}
              aria-current={t.id === tab ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                go(href({ tab: t.id, page: 1 }));
              }}
            >
              {t.label}
              <span className={`${styles.tabCount} ${t.id === "new" && t.count > 0 ? styles.tabCountRed : ""}`}>{t.count}</span>
            </Link>
          ))}
        </nav>
      )}

      {q && (
        <p className={styles.searchNote} role="status">
          Пошук «{q}»: знайдено {total}.{" "}
          <Link href={href({ q: "", tab: "new", page: 1 })}>Скинути пошук</Link>
        </p>
      )}

      <div className={`${styles.listWrap} ${pending ? styles.dimmed : ""}`} aria-busy={pending || undefined}>
        {rows.length === 0 ? (
          <div className={styles.empty}>
            <SearchX strokeWidth={1.75} aria-hidden="true" />
            <p className={styles.emptyTitle}>{q ? "Нічого не знайдено" : worker ? "Зараз нічого збирати й видавати" : "Тут поки порожньо"}</p>
            <p className={styles.emptyText}>
              {q
                ? "Спробуйте номер замовлення, ім’я, частину телефону чи назву товару."
                : worker
                  ? "Щойно менеджер підтвердить замовлення, воно з’явиться тут."
                  : "Нові замовлення з’являться тут самі."}
            </p>
          </div>
        ) : (
          <>
            {/* Комп'ютер — таблиця */}
            <div className={styles.tableCard}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Замовлення</th>
                    <th scope="col">Клієнт</th>
                    <th scope="col">Товари</th>
                    <th scope="col">Отримання</th>
                    {!worker && (
                      <th scope="col" className={styles.right}>
                        Сума
                      </th>
                    )}
                    <th scope="col">Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const Icon = DELIVERY_ICONS[r.deliveryMethod];
                    const url = `/orders/${r.number}`;
                    return (
                      <tr key={r.id} className={styles.row} onClick={() => go(url)}>
                        <td>
                          <Link href={url} className={styles.numberLink} onClick={(e) => e.stopPropagation()}>
                            {r.unseen && (
                              <span className={styles.dot}>
                                <span className="visually-hidden">Ще не відкривали. </span>
                              </span>
                            )}
                            №{r.number}
                          </Link>
                          <span className={styles.sub}>
                            {r.when} · {r.source}
                          </span>
                        </td>
                        <td>
                          <span className={styles.strong}>{r.customerName}</span>
                          {r.phone && <span className={styles.subPhone}>{r.phone}</span>}
                        </td>
                        <td>
                          <span className={styles.itemsCell}>
                            <span className={styles.thumbs}>
                              {r.photos.map((p, i) => (
                                <Thumb key={i} src={p} size={36} />
                              ))}
                            </span>
                            <span className={styles.itemsText}>
                              <span className={styles.ellipsis}>{r.itemsText}</span>
                              {r.preorderText && <span className={`${styles.sub} ${styles.ellipsis}`}>+ передзамовлення: {r.preorderText}</span>}
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className={styles.delivery}>
                            <Icon strokeWidth={1.75} aria-hidden="true" />
                            {r.deliveryText}
                          </span>
                        </td>
                        {!worker && (
                          <td className={styles.right}>
                            <span className={styles.strong}>{uah(r.total ?? 0)}</span>
                            <span className={r.isPaid ? styles.paid : styles.sub}>{r.isPaid ? "Оплачено" : "Не оплачено"}</span>
                          </td>
                        )}
                        <td>
                          <StatusChip status={r.status} pickup={r.deliveryMethod === "pickup"} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Телефон — картки */}
            <ul className={styles.cards}>
              {rows.map((r) => {
                const Icon = DELIVERY_ICONS[r.deliveryMethod];
                return (
                  <li key={r.id}>
                    <Link href={`/orders/${r.number}`} className={styles.card}>
                      <span className={styles.cardTop}>
                        <span className={styles.numberLink}>
                          {r.unseen && (
                            <span className={styles.dot}>
                              <span className="visually-hidden">Ще не відкривали. </span>
                            </span>
                          )}
                          №{r.number}
                        </span>
                        <StatusChip status={r.status} pickup={r.deliveryMethod === "pickup"} />
                      </span>
                      <span className={styles.sub}>
                        {r.when} · {r.source}
                      </span>
                      <span className={styles.cardClient}>
                        <span className={styles.strong}>{r.customerName}</span>
                        {r.phone && <span className={styles.sub}> · {r.phone}</span>}
                      </span>
                      <span className={styles.ellipsis}>{r.itemsText}</span>
                      {r.preorderText && <span className={`${styles.sub} ${styles.ellipsis}`}>+ передзамовлення: {r.preorderText}</span>}
                      <span className={styles.cardBottom}>
                        <span className={styles.delivery}>
                          <Icon strokeWidth={1.75} aria-hidden="true" />
                          {r.deliveryText}
                        </span>
                        {!worker && (
                          <span className={styles.strong}>
                            {uah(r.total ?? 0)}
                            <span className={r.isPaid ? styles.paid : styles.sub}> · {r.isPaid ? "оплачено" : "не оплачено"}</span>
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {pages > 1 && (
        <nav className={styles.pager} aria-label="Сторінки">
          {page > 1 ? (
            <Link href={href({ page: page - 1 })} className={styles.pagerLink}>
              <ChevronLeft strokeWidth={1.75} aria-hidden="true" /> Попередні
            </Link>
          ) : (
            <span />
          )}
          <span className={styles.sub}>
            Сторінка {page} з {pages}
          </span>
          {page < pages ? (
            <Link href={href({ page: page + 1 })} className={styles.pagerLink}>
              Наступні <ChevronRight strokeWidth={1.75} aria-hidden="true" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}

      {!worker && (
        <p className={styles.hint}>
          <Info strokeWidth={1.75} aria-hidden="true" />
          Нові замовлення приходять із сайту одразу. Червона крапка — ще ніхто не відкривав.
        </p>
      )}
    </div>
  );
}
