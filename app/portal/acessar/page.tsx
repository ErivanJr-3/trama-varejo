import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { Brand } from "@/components/brand";
import { RedeemForm } from "./redeem-form";
import styles from "../portal.module.css";

export const metadata: Metadata = {
  title: "Acesso ao portal",
  robots: { index: false, follow: false },
};

export default function PortalAccessPage() {
  return (
    <main id="conteudo" className={styles.gate}>
      <section className={`card ${styles.gateCard}`}>
        <Brand />
        <div className={styles.icon}><ShieldCheck size={25} aria-hidden /></div>
        <h1>Portal do cliente</h1>
        <p>Consulte suas compras e parcelas com o link de acesso que sua loja enviou.</p>
        <RedeemForm />
      </section>
    </main>
  );
}
