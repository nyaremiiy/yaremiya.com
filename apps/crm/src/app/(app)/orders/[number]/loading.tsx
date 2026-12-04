import { Pending } from "@/components/loading/Pending";
import { Skeleton, SkeletonLine } from "@/components/loading/Skeleton";
import styles from "@/components/orders/orders.module.css";

/** Скелетон картки замовлення: шапка, кроки, товари зліва, клієнт і отримання справа. */
export default function OrderLoading() {
  return (
    <Pending id="page-order" label="Завантажуємо замовлення…">
      <div className={styles.detailHead} aria-hidden="true">
        <Skeleton w={44} h={44} r={12} />
        <div className={styles.detailTitleWrap}>
          <SkeletonLine w={260} h={24} lh={32} />
          <SkeletonLine w={200} h={12} lh={20} />
        </div>
      </div>
      <div className={styles.detailBody} aria-hidden="true">
        <div className={styles.panel}>
          <Skeleton w="100%" h={44} r={12} />
        </div>
        <div className={styles.cols}>
          <div className={styles.colMain}>
            <div className={styles.panel}>
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className={styles.item}>
                  <Skeleton w={48} h={48} r={10} />
                  <span className={styles.itemText}>
                    <SkeletonLine w="60%" h={13} lh={20} />
                    <SkeletonLine w="40%" h={10} lh={16} />
                  </span>
                  <Skeleton w={90} h={36} r={999} />
                </div>
              ))}
            </div>
          </div>
          <div className={styles.colSide}>
            <div className={styles.panel}>
              <SkeletonLine w="50%" h={14} lh={24} />
              <SkeletonLine w="80%" h={12} lh={20} />
              <Skeleton w="100%" h={88} r={10} />
            </div>
            <div className={styles.panel}>
              <SkeletonLine w="50%" h={14} lh={24} />
              <SkeletonLine w="90%" h={12} lh={20} />
            </div>
          </div>
        </div>
      </div>
    </Pending>
  );
}
