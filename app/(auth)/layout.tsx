import type { Metadata } from "next";
import { ArrowUpRight, Layers3, PackageCheck, ReceiptText, Shirt } from "lucide-react";
import Link from "next/link";
import "./auth.css";

export const metadata: Metadata = {
  title: { default: "Acesso", template: "%s | Trama" },
  robots: { index: false, follow: false },
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="access-layout">
      <section className="access-side" aria-label="Trama">
        <div className="access-side-inner">
          <Link href="/" className="access-brand"><span><Layers3 size={20} aria-hidden="true" /></span> Trama</Link>
          <div>
            <div className="access-drawing" aria-hidden="true">
              <span className="access-shape access-shape-catalog"><Shirt size={26} strokeWidth={1.4} /></span>
              <span className="access-shape access-shape-stock"><PackageCheck size={24} strokeWidth={1.4} /></span>
              <span className="access-shape access-shape-finance"><ReceiptText size={24} strokeWidth={1.4} /></span>
            </div>
            <p className="access-side-title">Sua loja, do estoque ao caixa.</p>
            <p className="access-side-text">Acompanhe vendas, estoque e recebimentos em um só painel.</p>
          </div>
          <Link className="access-learn" href="/">Conheça a Trama <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </div>
      </section>
      <div className="access-main">
        <Link href="/" className="access-brand access-brand-mobile"><span><Layers3 size={20} aria-hidden="true" /></span> Trama</Link>
        <div className="access-panel">{children}</div>
      </div>
    </main>
  );
}
