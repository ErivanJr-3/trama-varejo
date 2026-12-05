import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { DemoForm } from "@/components/institutional/demo-form";
import { PageFrame } from "@/components/institutional/page-frame";
import styles from "@/components/institutional/institutional.module.css";

export const metadata: Metadata = { title: "Demonstração | Trama" };
export const dynamic = "force-dynamic";

export default function DemoRequestPage() {
  const enabled = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL
    && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
    && (process.env.DEMO_REQUEST_PEPPER?.length ?? 0) >= 32,
  );

  return (
    <PageFrame>
      <main className={styles.demoRequest} id="conteudo">
        <h1>Conheça a Trama.</h1>
        {enabled ? (
          <>
            <p>Informe os dados da loja para solicitar uma demonstração.</p>
            <DemoForm />
          </>
        ) : (
          <>
            <p>Veja a demonstração interativa ou crie uma conta para explorar a plataforma.</p>
            <div className={styles.heroActions}>
              <Link href="/#conteudo" className={styles.button}>Ver demonstração <ArrowRight size={16} aria-hidden="true" /></Link>
              <Link href="/cadastro" className={styles.ghostButton}>Criar conta</Link>
            </div>
          </>
        )}
      </main>
    </PageFrame>
  );
}
