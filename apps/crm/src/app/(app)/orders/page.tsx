import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import Loadable from "@/components/loading/Loadable";
import TableSkeleton from "@/components/loading/TableSkeleton";
import OrdersList from "@/components/orders/OrdersList";
import shell from "@/components/shell/shell.module.css";
import TopBar from "@/components/shell/TopBar";
import { can } from "@/lib/permissions";
import { ORDER_TABS, getOrderCounts, getOrdersList, isTab } from "@/lib/orders-data";
import { requireSection } from "@/lib/session";
import type { CurrentUser } from "@/lib/current-user";

export const metadata: Metadata = { title: "Замовлення" };

type Search = { searchParams: Promise<{ tab?: string; q?: string; page?: string }> };

export default async function OrdersPage({ searchParams }: Search) {
  const user = await requireSection("orders");
  const worker = user.role === "worker";
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  // Пошук без вкладки — серед усіх замовлень.
  const tab = isTab(sp.tab) ? sp.tab : q ? "all" : "new";
  const page = Math.max(1, Number(sp.page) || 1);

  return (
    <>
      <TopBar
        user={user}
        title={worker ? "Видача" : "Замовлення"}
        subtitle={worker ? "Підтверджені замовлення: зберіть і видайте" : "Замовлення з кошика сайту й ті, що ви додали вручну"}
        actions={
          can(user.role, "createOrders") ? (
            <Link href="/orders/new" className={shell.primaryButton}>
              <Plus strokeWidth={1.75} aria-hidden="true" />
              Нове замовлення
            </Link>
          ) : null
        }
        mobileAction={
          can(user.role, "createOrders") ? (
            <Link href="/orders/new" className={shell.primaryButton}>
              <Plus strokeWidth={1.75} aria-hidden="true" />
              Нове
            </Link>
          ) : undefined
        }
      />
      <Loadable
        id="orders-list"
        label="Завантажуємо замовлення…"
        skeleton={<TableSkeleton rows={6} columns={["two-lines", "two-lines", "photo", "wide", "short", "pill"]} />}
      >
        <ListBlock user={user} tab={tab} q={q} page={page} />
      </Loadable>
    </>
  );
}

async function ListBlock({ user, tab, q, page }: { user: CurrentUser; tab: (typeof ORDER_TABS)[number]["id"]; q: string; page: number }) {
  const [list, counts] = await Promise.all([getOrdersList({ role: user.role, tab, q, page }), getOrderCounts()]);
  return (
    <OrdersList
      tabs={ORDER_TABS.map((t) => ({ ...t, count: counts[t.id] }))}
      tab={tab}
      q={q}
      rows={list.rows}
      page={list.page}
      pages={list.pages}
      total={list.total}
      worker={user.role === "worker"}
      newCount={user.role === "worker" ? counts.issue : counts.new}
    />
  );
}
