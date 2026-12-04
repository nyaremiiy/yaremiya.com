import { Package, Store, Truck, Mail, type LucideIcon } from "lucide-react";
import type { DeliveryMethod, OrderStatus } from "@yaremiya/shared/db/schema";
import { ORDER_STATUS_LABELS, formatUah } from "@yaremiya/shared/order-format";
import styles from "./orders.module.css";

export const DELIVERY_ICONS: Record<DeliveryMethod, LucideIcon> = {
  pickup: Store,
  local: Truck,
  nova_poshta: Package,
  ukrposhta: Mail,
};

/** Кольоровий чип статусу. Самовивіз: «Зібране» → «Готове до видачі». */
export function StatusChip({ status, pickup = false, className }: { status: OrderStatus; pickup?: boolean; className?: string }) {
  const label = pickup && status === "packed" ? "Готове до видачі" : ORDER_STATUS_LABELS[status];
  return <span className={`${styles.chip} ${styles[`chip_${status}`]} ${className ?? ""}`}>{label}</span>;
}

/** «1 440 грн» */
export const uah = (n: number) => formatUah(n);

/** Мініатюра товару або коробка, якщо фото немає. */
export function Thumb({ src, size = 44, className }: { src: string | null; size?: number; className?: string }) {
  return src ? (
    <img src={src} alt="" width={size} height={size} loading="lazy" className={`${styles.thumb} ${className ?? ""}`} />
  ) : (
    <span className={`${styles.thumb} ${styles.thumbEmpty} ${className ?? ""}`} style={{ width: size, height: size }} aria-hidden="true">
      <Package strokeWidth={1.75} />
    </span>
  );
}
