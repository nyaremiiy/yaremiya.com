import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import OrderDetail from "@/components/orders/OrderDetail";
import { can } from "@/lib/permissions";
import { getOrderDetail, markOrderViewed } from "@/lib/orders-data";
import { requireSection } from "@/lib/session";
import { getDb, orders } from "@yaremiya/shared/db";
import { eq } from "drizzle-orm";

type Params = { params: Promise<{ number: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return { title: `Замовлення №${(await params).number}` };
}

export default async function OrderPage({ params }: Params) {
  const user = await requireSection("orders");
  const number = Number((await params).number);
  if (!Number.isInteger(number) || number < 1) notFound();

  const order = await getOrderDetail(number, user.role);
  if (!order) {
    // Працівник бачить лише «Видачу»: інше замовлення існує — «Немає доступу», інакше — 404.
    if (user.role === "worker") {
      const [exists] = await getDb().select({ id: orders.id }).from(orders).where(eq(orders.number, number)).limit(1);
      if (exists) forbidden();
    }
    notFound();
  }
  // Відкриття картки менеджером чи адміном — замовлення переглянуте (червона крапка зникає).
  if (user.role !== "worker") await markOrderViewed(order.id);

  return <OrderDetail order={order} manage={can(user.role, "createOrders")} />;
}
