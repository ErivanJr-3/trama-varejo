import type { ReactNode } from "react";
import Link from "next/link";
import { Brand } from "./brand";
import styles from "./institutional.module.css";

export function PageFrame({ children }: { children: ReactNode }) {
  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Brand />
          <Link className={styles.login} href="/entrar">Entrar</Link>
        </div>
      </header>
      {children}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <Brand />
          <nav aria-label="Informações institucionais">
            <Link href="/demonstracao">Contato</Link>
            <Link href="/privacidade">Privacidade</Link>
            <Link href="/termos">Termos de uso</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
