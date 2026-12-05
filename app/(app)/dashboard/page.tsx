import type { Metadata } from "next"
import Link from "next/link"
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, CalendarDays, ChartNoAxesCombined,
  CircleAlert, Clock3, Package, PackageOpen, ReceiptText, ShoppingBag, WalletCards,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { getWorkspace, can } from "@/lib/workspace"
import { methodNames, parsePeriod, periods, readDashboard } from "@/lib/dashboard/data"
import type { DashboardData, Period } from "@/lib/dashboard/data"
import { calendarDateLabel, dateTimeLabel, money, percentage, quantity } from "@/lib/dashboard/format"
import { RevenueChart } from "@/components/dashboard/revenue-chart"
import "./dashboard.css"

export const metadata: Metadata = { title: "Painel" }

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const [{ supabase, user, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  const period = parsePeriod(params.periodo)
  const data = await readDashboard(supabase, organization.id, period)
  const financial = can(role, "finance")
  const commercial = can(role, "commercial") || financial
  const stock = can(role, "stock")
  const preferredName = typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name
    : typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name
    : typeof user.user_metadata?.name === "string" ? user.user_metadata.name
    : ""
  const firstName = preferredName.trim().split(/\s+/)[0]
  const sales = data.sales
  const receipts = data.receivables

  return (
    <div className="dashboard">
      <header className="dashboard-heading">
        <div>
          <div className="dashboard-date"><span aria-hidden /><time dateTime={data.today}>{calendarDateLabel(data.today)}</time></div>
          <h1>{firstName ? `Olá, ${firstName}!` : "Visão geral"}</h1>
          <p>Acompanhe o desempenho da sua loja.</p>
        </div>
        <PeriodPicker period={period} />
      </header>

      <section className="metrics-grid" aria-label="Indicadores">
        {commercial && <Metric label="Faturamento" value={money(sales.value)} icon={ChartNoAxesCombined} tone="violet"
          current={sales.value} previous={sales.previous_value} detail="Vendas concluídas" />}
        {commercial && <Metric label="Vendas" value={quantity(sales.count)} icon={ShoppingBag} tone="blue"
          current={sales.count} previous={sales.previous_count} detail="Transações concluídas" />}
        {financial && <Metric label="A receber" value={money(receipts.pending + receipts.overdue)} icon={WalletCards} tone="amber"
          detail={`${quantity(receipts.open_count)} ${receipts.open_count === 1 ? "parcela em aberto" : "parcelas em aberto"}`} />}
        {financial && <Metric label="Recebido" value={money(receipts.received)} icon={Banknote} tone="green"
          detail={`${money(receipts.available)} disponíveis`} />}
        {!financial && commercial && <Metric label="Ticket médio" value={money(sales.count ? Math.round(sales.value / sales.count) : 0)}
          icon={ReceiptText} tone="green" detail="Faturamento por venda" />}
        {!commercial && <Metric label="Produtos ativos" value={quantity(data.products)} icon={Package} tone="violet" detail="Produtos no catálogo" />}
        {!financial && stock && <Metric label="Estoque baixo" value={quantity(data.low_stock_count)} icon={PackageOpen} tone="amber" detail="Variações no estoque mínimo" />}
      </section>

      <div className={`dashboard-grid ${!financial ? "dashboard-grid-single" : ""}`}>
        {commercial && <section className="card dashboard-panel revenue-panel" aria-labelledby="revenue-heading">
          <div className="panel-heading">
            <div><h2 id="revenue-heading">Evolução do faturamento</h2><p>Comparativo de vendas por dia</p></div>
            <div className="chart-legend">
              <span><i /> Atual</span><span><i /> Anterior</span>
            </div>
          </div>
          <div className="revenue-value"><strong>{money(sales.value)}</strong><Change current={sales.value} previous={sales.previous_value} /></div>
          <RevenueChart data={data.series} />
        </section>}
        {financial && <ReceivablesStatus receipts={receipts} />}
      </div>

      <div className={`dashboard-grid dashboard-bottom ${!stock || !commercial ? "dashboard-grid-single" : ""}`}>
        {commercial && <section className="card dashboard-panel recent-panel" aria-labelledby="recent-heading">
          <div className="panel-heading">
            <div><h2 id="recent-heading">Vendas recentes</h2><p>Últimas movimentações do período</p></div>
            <Link href="/vendas" className="panel-link">Ver vendas <ArrowRight size={14} /></Link>
          </div>
          {data.recent.length ? <div className="table-scroll">
            <table>
              <thead><tr><th>Venda</th><th>Cliente</th><th>Pagamento</th><th>Valor</th><th>Status</th></tr></thead>
              <tbody>{data.recent.map(sale => (
                <tr key={sale.id}>
                  <td><Link href={`/vendas/${sale.id}`}>#{sale.number}</Link><small>{dateTimeLabel(sale.created_at)}</small></td>
                  <td>{sale.customer ?? "Venda de balcão"}</td>
                  <td>{methodNames[sale.payment_method] ?? sale.payment_method}</td>
                  <td className="sale-amount">{money(sale.total_cents)}</td>
                  <td><span className={`badge ${sale.status === "completed" ? "badge-positive" : "badge-neutral"}`}>
                    <i className="badge-dot" />{sale.status === "completed" ? "Concluída" : "Cancelada"}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div> : <div className="empty-state"><ShoppingBag size={21} aria-hidden /><strong>Nenhuma venda no período</strong>
            {can(role, "sales:manage") && <Link className="panel-link" href="/pdv">Registrar venda <ArrowRight size={14} /></Link>}</div>}
        </section>}
        {stock && <StockAlerts inventory={data.low_stock} count={data.low_stock_count} />}
      </div>
    </div>
  )
}

function PeriodPicker({ period }: { period: Period }) {
  return (
    <details className="period-picker">
      <summary className="button"><CalendarDays size={16} aria-hidden /> Últimos {period} dias</summary>
      <nav aria-label="Período do painel" className="period-options">
        {periods.map(days => <Link key={days} href={`/dashboard?periodo=${days}`} aria-current={days === period ? "page" : undefined}>Últimos {days} dias</Link>)}
      </nav>
    </details>
  )
}

function Change({ current, previous }: { current: number; previous: number }) {
  if (!previous || current === previous) return null
  const change = (current - previous) / previous
  const increasing = change > 0
  const Icon = increasing ? ArrowUpRight : ArrowDownRight
  return (
    <span className={`badge ${increasing ? "badge-positive" : "badge-negative"}`}
      title="Comparação com o período anterior">
      <Icon size={12} aria-hidden />{increasing ? "+" : ""}{percentage(change)}
    </span>
  )
}

function Metric({ label, value, icon: Icon, tone, current, previous, detail }: {
  label: string; value: string; icon: LucideIcon; tone: string; current?: number; previous?: number; detail: string
}) {
  return (
    <article className="card metric-card">
      <div className="metric-top"><span className={`metric-icon metric-${tone}`}><Icon size={19} strokeWidth={1.9} aria-hidden /></span>
        {typeof current === "number" && typeof previous === "number" && <Change current={current} previous={previous} />}
      </div>
      <h2>{label}</h2>
      <strong>{value}</strong>
      <p>{detail}</p>
    </article>
  )
}

function ReceivablesStatus({ receipts }: { receipts: DashboardData["receivables"] }) {
  const statuses = [
    { label: "Recebido", cents: receipts.received, color: "#7556ee" },
    { label: "Confirmado", cents: receipts.confirmed, color: "#b69efa" },
    { label: "A vencer", cents: receipts.pending, color: "#f2b56d" },
    { label: "Vencido", cents: receipts.overdue, color: "#e6778c" },
  ]
  const total = statuses.reduce((sum, status) => sum + status.cents, 0)
  let offset = 0
  const slices = statuses.flatMap(status => {
    if (!total || !status.cents) return []
    const slice = (status.cents / total) * 100
    const range = `${status.color} ${offset}% ${offset + slice}%`
    offset += slice
    return [range]
  })
  return (
    <section className="card dashboard-panel receipts-panel" aria-labelledby="receipts-heading">
      <div className="panel-heading">
        <div><h2 id="receipts-heading">Recebíveis</h2><p>Status das parcelas das vendas do período</p></div>
        <Link href="/financeiro" className="panel-icon-link" aria-label="Ver contas a receber"><ArrowUpRight size={17} /></Link>
      </div>
      <div className="receivable-ring" style={{ background: slices.length ? `conic-gradient(${slices.join(", ")})` : undefined }}>
        <div><small>Total em parcelas</small><strong>{money(total)}</strong></div>
      </div>
      <ul className="receivable-legend">
        {statuses.map(status => <li key={status.label}><i style={{ background: status.color }} aria-hidden /><span>{status.label}</span><strong>{money(status.cents)}</strong></li>)}
      </ul>
    </section>
  )
}

function StockAlerts({ inventory, count }: { inventory: DashboardData["low_stock"]; count: number }) {
  return (
    <section className="card dashboard-panel stock-panel" aria-labelledby="stock-heading">
      <div className="panel-heading">
        <div><h2 id="stock-heading">Estoque baixo</h2><p>{quantity(count)} {count === 1 ? "variação requer" : "variações requerem"} atenção</p></div>
        <span className="metric-icon metric-amber"><CircleAlert size={17} aria-hidden /></span>
      </div>
      {inventory.length ? <ul className="stock-list">
        {inventory.map((item, index) => <li key={item.id}>
          <span className={`stock-symbol stock-symbol-${index % 4}`}><Package size={17} aria-hidden /></span>
          <span><strong>{item.name}</strong><small>{item.color} · {item.size}</small></span>
          <span className={`badge ${item.stock ? "badge-warning" : "badge-negative"}`}>{quantity(item.stock)} un.</span>
        </li>)}
      </ul> : <div className="empty-state"><Clock3 size={21} aria-hidden /><strong>Estoque em dia</strong></div>}
      <Link href="/estoque" className="panel-link stock-link">Acompanhar estoque <ArrowRight size={14} /></Link>
    </section>
  )
}
