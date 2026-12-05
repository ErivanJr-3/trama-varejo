import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, Package, Search, ShoppingBag, UsersRound } from "lucide-react"
import { can, getWorkspace } from "@/lib/workspace"

export const metadata: Metadata = { title: "Busca" }

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : ""
  const usable = query.length > 1
  const filter = "%" + query.replace(/[\\%_]/g, "\\$&") + "%"
  const saleNumber = /^#?\d{1,12}$/.test(query) ? Number(query.replace("#", "")) : null
  const [customers, products, sales] = await Promise.all([
    usable && can(role, "commercial")
      ? supabase.from("customers").select("id,name").eq("organization_id", organization.id)
        .ilike("name", filter).order("name").limit(10)
      : null,
    usable && can(role, "products")
      ? supabase.from("products").select("id,name").eq("organization_id", organization.id)
        .ilike("name", filter).order("name").limit(10)
      : null,
    saleNumber && can(role, "commercial")
      ? supabase.from("sales").select("id,number").eq("organization_id", organization.id).eq("number", saleNumber).limit(5)
      : null,
  ])
  if (customers?.error || products?.error || sales?.error) throw new Error("Não foi possível concluir a busca.")
  const results = [
    ...(customers?.data ?? []).map(row => ({ href: `/clientes/${row.id}`, title: row.name, group: "Cliente", icon: UsersRound })),
    ...(products?.data ?? []).map(row => ({ href: `/produtos/${row.id}`, title: row.name, group: "Produto", icon: Package })),
    ...(sales?.data ?? []).map(row => ({ href: `/vendas/${row.id}`, title: `Venda #${row.number}`, group: "Venda", icon: ShoppingBag })),
  ]

  return <>
    <header className="page-heading"><div><h1>Busca</h1><p>Encontre clientes e produtos pelo nome ou vendas pelo número.</p></div></header>
    <form className="mb-4 flex flex-wrap gap-2" action="/buscar">
      <label className="field min-w-0 flex-1"><span className="sr-only">Termo de busca</span>
        <input type="search" name="q" defaultValue={query} required minLength={2} maxLength={80} placeholder="Digite um nome ou número de venda" />
      </label>
      <button className="button button-primary"><Search size={16} /> Buscar</button>
    </form>
    <section className="card" aria-label="Resultados da busca">
      {results.length ? <ul className="divide-y divide-(--line)">
        {results.map(result => <li key={result.href}>
          <Link href={result.href} className="flex items-center gap-3 p-4 hover:bg-(--surface-subtle)">
            <result.icon size={18} className="text-(--accent)" />
            <span className="flex-1"><strong>{result.title}</strong><small className="muted block">{result.group}</small></span>
            <ArrowRight size={16} className="text-(--muted)" />
          </Link>
        </li>)}
      </ul> : <div className="empty-state"><strong>{usable ? "Nenhum registro encontrado" : "Digite pelo menos dois caracteres"}</strong>
        {usable && <span>Tente outro nome ou número.</span>}</div>}
    </section>
  </>
}
