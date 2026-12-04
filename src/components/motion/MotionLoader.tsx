import Image from "next/image";
import styles from "./MotionLoader.module.css";

export default function MotionLoader({ label = "Loading activity history…", compact = false }: { label?: string; compact?: boolean }) {
  return <div className={`${styles.loader} ${compact ? styles.compact : ""}`} role="status" aria-label={label}>
    <picture aria-hidden="true">
      <source media="(prefers-reduced-motion: reduce)" srcSet="/images/motion/runner-still.png" />
      <Image src="/images/motion/runner.gif" width={128} height={128} alt="" unoptimized />
    </picture>
  </div>;
}
