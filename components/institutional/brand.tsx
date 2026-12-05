import { Layers2 } from "lucide-react";
import Link from "next/link";
import styles from "./institutional.module.css";

export function Brand() {
  return (
    <Link className={styles.brand} href="/" aria-label="Trama, início">
      <span className={styles.brandMark} aria-hidden="true"><Layers2 size={18} strokeWidth={2.6} /></span>
      <span>trama<span className={styles.brandDot}>.</span></span>
    </Link>
  );
}
