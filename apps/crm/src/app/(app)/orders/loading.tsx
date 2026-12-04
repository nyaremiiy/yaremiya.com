"use client";

import { Pending } from "@/components/loading/Pending";
import TableSkeleton from "@/components/loading/TableSkeleton";
import TopBar from "@/components/shell/TopBar";
import { useCurrentUser } from "@/components/shell/UserProvider";

/** Поки відкривається «Замовлення»: верхня панель одразу, таблиця — скелетон. */
export default function OrdersLoading() {
  const user = useCurrentUser();
  const worker = user.role === "worker";
  return (
    <>
      <TopBar user={user} title={worker ? "Видача" : "Замовлення"} actions={worker ? null : undefined} />
      <Pending id="page-orders" label="Завантажуємо замовлення…">
        <TableSkeleton rows={6} columns={["two-lines", "two-lines", "photo", "wide", "short", "pill"]} />
      </Pending>
    </>
  );
}
