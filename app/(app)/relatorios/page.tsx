import type { Metadata } from "next"
import Link from "next/link"
import { Download } from "lucide-react"
import { requirePermission } from "@/lib/workspace"
import { methodNames, parsePeriod, periods, readDashboard } from "@/lib/dashboard/data"
import { money, percentage, quantity } from "@/lib/dashboard/format"

export const metadata: Metadata = { title: "Relatórios" }

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const [{ supabase, organization }, params] = await Promise.all([requirePermission("reports"), searchParams])
  const period = parsePeriod(params.periodo)
  const data = await readDashboard(supabase, organization.id, period)
  const { sales, receivables } = data
  return <>
    <header className="page-heading">
      <div><h1>Relatórios</h1><p>Vendas, custo das mercadorias e recebíveis da sua loja.</p></div>
      <a className="button button-primary" href={`/api/relatorios/vendas?periodo=${period}`}><Download size={16} /> Exportar vendas em CSV</a>
    </header>
    <nav className="mb-4 flex flex-wrap gap-2" aria-label="Período do relatório">
      {periods.map(days => <Link className={`button ${period === days ? "button-primary" : ""}`} key={days}
        href={`/relatorios?periodo=${days}`} aria-current={period === days ? "page" : undefined}>Últimos {days} dias</Link>)}
    </nav>
    <div className="grid gap-3 md:grid-cols-3 mb-4">
      {[
        ["Faturamento", money(sales.value)],
        ["Custo das mercadorias vendidas", money(sales.cost)],
        ["Lucro bruto estimado", money(sales.value - sales.cost)],
        ["Ticket médio", money(sales.count ? Math.round(sales.value / sales.count) : 0)],
        ["Disponível das vendas do período", money(receivables.available)],
        ["Parcelas em atraso entre as abertas", percentage(receivables.open_count ? receivables.late_count / receivables.open_count : 0)],
      ].map(([label, value]) => <div className="card p-4" key={label}><span className="muted">{label}</span>
        <strong className="block mt-1 text-xl font-extrabold">{value}</strong></div>)}
    </div>
    <section className="card table-scroll mb-4" aria-labelledby="payments-report">
      <h2 className="p-4 text-lg font-extrabold" id="payments-report">Vendas por forma de pagamento</h2>
      {data.payment_methods.length ? <table>
        <thead><tr><th>Forma de pagamento</th><th>Vendas</th><th>Faturamento</th></tr></thead>
        <tbody>{data.payment_methods.map(item => <tr key={item.method}><td>{methodNames[item.method]}</td><td>{quantity(item.count)}</td><td>{money(item.value)}</td></tr>)}</tbody>
      </table> : <div className="empty-state">Nenhuma venda no período.</div>}
    </section>
  </>
}
