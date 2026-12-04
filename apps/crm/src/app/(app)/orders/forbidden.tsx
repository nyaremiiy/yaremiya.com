import type { Metadata } from "next";
import TopBar from "@/components/shell/TopBar";
import { NoAccess } from "@/components/shell/NoAccess";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Немає доступу",
};

/** Працівник відкрив нове замовлення чи замовлення не з «Видачі» — «Немає доступу» (403). */
export default async function OrdersForbidden() {
  const user = await requireUser();
  return (
    <>
      <TopBar user={user} title={user.role === "worker" ? "Видача" : "Замовлення"} actions={null} />
      <NoAccess message="Працівнику доступні лише підтверджені й зібрані замовлення — у розділі «Видача». Решту веде менеджер." />
    </>
  );
}
