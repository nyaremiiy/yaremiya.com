import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import NewOrderForm from "@/components/orders/NewOrderForm";
import styles from "@/components/orders/orders.module.css";
import TopBar from "@/components/shell/TopBar";
import { can } from "@/lib/permissions";
import { requireSection } from "@/lib/session";

export const metadata: Metadata = { title: "Нове замовлення" };

/** Нове замовлення вручну (з телефону): лише Адмін і Менеджер. */
export default async function NewOrderPage() {
  const user = await requireSection("orders");
  if (!can(user.role, "createOrders")) forbidden();
  return (
    <>
      <TopBar user={user} title="Нове замовлення" subtitle="Замовлення з телефону: ті самі дані, що й на сайті" actions={null} />
      <div className={styles.content}>
        <NewOrderForm />
      </div>
    </>
  );
}
