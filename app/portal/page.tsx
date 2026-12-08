import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ExternalLink, LockKeyhole, ReceiptText, ShoppingBag } from "lucide-react";
import { Brand } from "@/components/brand";
import { CopyValue } from "@/components/portal/copy-value";
import { dateLabel, money, paymentLabel, paymentStatus, statusLabels } from "@/lib/commerce/format";
import { officialBoletoUrl, portalCookie, portalTokenHash } from "@/lib/portal/session";
import { createAdminDataClient } from "@/lib/db/client";
import { endPortalSession } from "./actions";
import styles from "./portal.module.css";

export const metadata: Metadata = {
  title: "Minhas compras",
  robots: { index: false, follow: false },
};

type Statement = {
  store_name: string;
  customer_name: string;
  sales: {
    number: number;
    created_at: string;
    total_cents: number;
    status: string;
  }[];
  receivables: {
    number: number;
    installment_number: number;
    amount_cents: number;
    due_date: string;
    status: string;
    payment_method: string;
    paid_at: string | null;
    invoice_url: string | null;
    pdf_url: string | null;
    identification_field: string | null;
  }[];
};

async function readStatement(hash: string) {
  const { data, error } = await createAdminDataClient().rpc("customer_portal_statement", { p_session_hash: hash });
  if (error) throw new Error("Extrato do cliente indisponível.");
  return data as Statement | null;
}

function StatementStatus({ status }: { status: string }) {
  const tone = status === "overdue" ? "negative"
    : ["pending", "confirmed"].includes(status) ? "warning"
      : ["received", "completed"].includes(status) ? "positive" : "neutral";
  return <span className={`badge badge-${tone}`}>{statusLabels[status] ?? status}</span>;
}

function BoletoLinks({ invoice, pdf, line }: { invoice: string | null; pdf: string | null; line: string | null }) {
  const invoiceUrl = officialBoletoUrl(invoice);
  const pdfUrl = officialBoletoUrl(pdf);
  const copyLine = line && /^[0-9 .-]{44,70}$/.test(line);
  if (!invoiceUrl && !pdfUrl && !copyLine) return <span aria-label="Boleto indisponível">—</span>;

  return (
    <span className={styles.links}>
      {invoiceUrl && <a className={styles.copy} href={invoiceUrl} target="_blank" rel="noreferrer">
        Boleto <ExternalLink size={13} aria-hidden />
      </a>}
      {pdfUrl && <a className={styles.copy} href={pdfUrl} target="_blank" rel="noreferrer">
        PDF <ExternalLink size={13} aria-hidden />
      </a>}
      {copyLine && <CopyValue label="Copiar linha digitável" value={line} />}
    </span>
  );
}

export default async function PortalPage() {
  const hash = portalTokenHash((await cookies()).get(portalCookie)?.value);
  if (!hash) redirect("/portal/acessar");
  const statement = await readStatement(hash);
  if (!statement) redirect("/portal/acessar");

  return (
    <main id="conteudo" className={styles.portal}>
      <header className={styles.topbar}>
        <Brand />
        <form action={endPortalSession}>
          <button className="button" type="submit">Encerrar sessão</button>
        </form>
      </header>
      <section className={styles.masthead}>
        <div className={styles.icon}><LockKeyhole size={23} aria-hidden /></div>
        <div>
          <h1>Olá, {statement.customer_name}</h1>
          <p>Seu extrato na {statement.store_name}</p>
        </div>
      </section>
      <section className={`card ${styles.statement}`}>
        <header className={styles.sectionHeader}>
          <ReceiptText aria-hidden />
          <div><h2>Parcelas</h2><p>Vencimentos, pagamentos e boletos disponíveis</p></div>
        </header>
        {statement.receivables.length === 0 ? <p className="empty-state">Nenhuma parcela cadastrada.</p> : (
          <div className="table-scroll">
            <table aria-label="Parcelas do cliente">
              <caption className={styles.caption}>Até 100 parcelas, priorizando cobranças em aberto.</caption>
              <thead><tr><th scope="col">Venda</th><th scope="col">Parcela</th><th scope="col">Vencimento</th>
                <th scope="col">Valor</th><th scope="col">Forma</th><th scope="col">Situação</th>
                <th scope="col">Pagamento</th><th scope="col">Boleto</th></tr></thead>
              <tbody>{statement.receivables.map(row => (
                <tr key={row.number + "-" + row.installment_number}>
                  <td>#{row.number}</td><td>{row.installment_number}</td><td>{dateLabel(row.due_date)}</td>
                  <td>{money(row.amount_cents)}</td><td>{paymentLabel(row.payment_method)}</td>
                  <td><StatementStatus status={paymentStatus(row.status, row.due_date)} /></td>
                  <td>{dateLabel(row.paid_at)}</td>
                  <td><BoletoLinks invoice={row.invoice_url} pdf={row.pdf_url} line={row.identification_field} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section className={`card ${styles.statement}`}>
        <header className={styles.sectionHeader}>
          <ShoppingBag aria-hidden />
          <div><h2>Compras</h2><p>Histórico recente na loja</p></div>
        </header>
        {statement.sales.length === 0 ? <p className="empty-state">Nenhuma compra cadastrada.</p> : (
          <div className="table-scroll">
            <table aria-label="Compras do cliente">
              <caption className={styles.caption}>Até 100 compras mais recentes.</caption>
              <thead><tr><th scope="col">Venda</th><th scope="col">Data</th><th scope="col">Valor</th><th scope="col">Situação</th></tr></thead>
              <tbody>{statement.sales.map(row => (
                <tr key={row.number}>
                  <td>#{row.number}</td><td>{dateLabel(row.created_at)}</td><td>{money(row.total_cents)}</td>
                  <td><StatementStatus status={row.status} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
