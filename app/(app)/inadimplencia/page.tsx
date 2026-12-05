import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react"
import { requirePermission } from "@/lib/workspace"
import { money, quantity } from "@/lib/dashboard/format"

export const metadata: Metadata = { title: "Inadimplência" }

const ageBands = [
  { value: 7, label: "Até 7 dias" },
  { value: 15, label: "8 a 15 dias" },
  { value: 30, label: "16 a 30 dias" },
  { value: 60, label: "31 a 60 dias" },
  { value: 61, label: "Acima de 60 dias" },
]

type Aging = {
  total: number
  open: number
  overdue: number
  rows: { customer_id: string; name: string; open: number; overdue: number; installments: number; days: number }[]
}

export default async function AgingPage({ searchParams }: { searchParams: Promise<{ faixa?: string; pagina?: string }> }) {
  const [{ supabase, organization }, params] = await Promise.all([requirePermission("finance"), searchParams])
  const bucket = ageBands.find(band => String(band.value) === params.faixa)?.value ?? null
  const n = Number(params.pagina)
  const page = Number.isSafeInteger(n) && n >= 1 && n <= 10000 ? n : 1
  const pageSize = 25
  const { data, error } = await supabase.rpc("receivables_aging", {
    p_organization_id: organization.id, p_limit: pageSize, p_offset: (page - 1) * pageSize, p_bucket: bucket,
  })
  if (error || !data) throw new Error("Não foi possível carregar as parcelas vencidas.")
  const aging = data as Aging
  const pageCount = Math.max(1, Math.ceil(aging.total / pageSize))
  const pageHref = (pageNumber: number) => `/inadimplencia?pagina=${pageNumber}${bucket ? "&faixa=" + bucket : ""}`
  return <>
    <header className="page-heading">
      <div><h1>Inadimplência</h1><p>Acompanhe o saldo vencido de cada cliente pela parcela mais antiga.</p></div>
      <Link className="button" href="/financeiro?status=overdue">Ver parcelas vencidas <ArrowRight size={16} /></Link>
    </header>
    <nav className="flex flex-wrap gap-2 mb-4" aria-label="Faixa de atraso">
      <Link className={`button ${bucket === null ? "button-primary" : ""}`} href="/inadimplencia" aria-current={bucket === null ? "page" : undefined}>Todas</Link>
      {ageBands.map(band => <Link className={`button ${bucket === band.value ? "button-primary" : ""}`} key={band.value}
        href={`/inadimplencia?faixa=${band.value}`} aria-current={bucket === band.value ? "page" : undefined}>{band.label}</Link>)}
    </nav>
    <div className="grid gap-3 sm:grid-cols-3 mb-4">
      {[
        ["Clientes com atraso", quantity(aging.total)],
        ["Total vencido", money(aging.overdue)],
        ["Total em aberto", money(aging.open)],
      ].map(([label, value]) => <div className="card p-4" key={label}><span className="muted">{label}</span>
        <strong className="block mt-1 text-xl font-extrabold">{value}</strong></div>)}
    </div>
    <section className="card table-scroll" aria-label="Clientes com parcelas vencidas">
      {aging.rows.length ? <table>
        <thead><tr><th>Cliente</th><th>Vencido</th><th>Em aberto</th><th>Parcelas vencidas</th><th>Maior atraso</th></tr></thead>
        <tbody>{aging.rows.map(row => <tr key={row.customer_id}>
          <td><Link href={`/clientes/${row.customer_id}`} className="font-semibold text-(--accent-strong) hover:underline">{row.name}</Link></td>
          <td>{money(row.overdue)}</td><td>{money(row.open)}</td><td>{quantity(row.installments)}</td>
          <td><span className="badge badge-warning">{quantity(row.days)} {row.days === 1 ? "dia" : "dias"}</span></td>
        </tr>)}</tbody>
      </table> : <div className="empty-state">Nenhum cliente com parcelas vencidas nesta página.</div>}
      {pageCount > 1 && <nav className="flex items-center justify-end gap-2 border-t border-(--line) p-3" aria-label="Paginação">
        {page > 1 && <Link href={pageHref(page - 1)} className="button" aria-label="Página anterior"><ChevronLeft size={16} /></Link>}
        <span className="muted">Página {page} de {pageCount}</span>
        {page < pageCount && <Link href={pageHref(page + 1)} className="button" aria-label="Próxima página"><ChevronRight size={16} /></Link>}
      </nav>}
    </section>
  </>
}
