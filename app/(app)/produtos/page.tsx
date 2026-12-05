import Link from "next/link"
import { ArrowUpRight, Plus } from "lucide-react"
import { notFound } from "next/navigation"
import { getWorkspace, can } from "@/lib/workspace"
import { money, PAGE_SIZE, pageNumber, queryText } from "@/lib/commerce/format"
import { canManageInventory } from "@/lib/commerce/roles"
import { Empty, PageHeading, Pagination, QueryError, SearchBar, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"

type ProductRow = {
  id: string; name: string; category: string | null; brand: string | null; status: string
  product_variants: Array<{ price_cents: number; stock: number }>
}

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  if (!can(role, "products")) notFound()
  const q = queryText(params.q)
  const status = params.status === "active" || params.status === "inactive" ? params.status : ""
  const page = pageNumber(params.page)
  let query = supabase.from("products").select("id,name,category,brand,status,product_variants(price_cents,stock)", { count: "exact" }).eq("organization_id", organization.id)
  let searchError = false
  if (q) {
    const { data: variantMatches, error } = await supabase.from("product_variants").select("product_id")
      .eq("organization_id", organization.id).or(`sku.ilike.%${q}%,barcode.ilike.%${q}%`).limit(100)
    searchError = !!error
    const ids = [...new Set((variantMatches ?? []).map(row => row.product_id))]
    query = query.or([`name.ilike.%${q}%`, `category.ilike.%${q}%`, `brand.ilike.%${q}%`, ...(ids.length ? [`id.in.(${ids.join(",")})`] : [])].join(","))
  }
  if (status) query = query.eq("status", status)
  const { data, count, error } = await query.order("name").order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1).returns<ProductRow[]>()
  const add = canManageInventory(role) && <Link className="button button-primary" href="/produtos/novo"><Plus size={17} /> Novo produto</Link>
  return <>
    <PageHeading title="Produtos" description="Organize o catálogo, as variações e os preços da sua loja." actions={add} />
    <Section title="Catálogo" description={count === null ? undefined : `${count} ${count === 1 ? "produto encontrado" : "produtos encontrados"}`}>
      <SearchBar action="/produtos" defaultValue={q} placeholder="Produto, SKU, marca ou categoria">
        <select aria-label="Status do produto" name="status" defaultValue={status}>
          <option value="">Todos os status</option><option value="active">Ativos</option><option value="inactive">Inativos</option>
        </select>
      </SearchBar>
      {error || searchError ? <QueryError /> : data.length === 0 ? <Empty title={q || status ? "Nenhum produto encontrado" : "Seu catálogo está vazio"} action={!(q || status) && add}>
        {q || status ? "Ajuste a busca ou o status selecionado." : "Cadastre uma peça e sua primeira variação para começar."}
      </Empty> : <Table labels={["Produto", "Categoria", "Preço", "Variações", "Estoque", "Status", <span key="action" className="sr-only">Ação</span>]}>
        {data.map(row => {
          const prices = row.product_variants.map(variant => variant.price_cents)
          const minimum = prices.length ? Math.min(...prices) : 0
          const maximum = prices.length ? Math.max(...prices) : 0
          return <tr key={row.id}>
            <td><Link className={styles.link} href={`/produtos/${row.id}`}>{row.name}</Link>{row.brand && <span className={styles.secondary}>{row.brand}</span>}</td>
            <td>{row.category ?? "—"}</td><td>{minimum !== maximum && <small>A partir de </small>}{prices.length ? money(minimum) : "—"}</td>
            <td>{row.product_variants.length}</td><td>{row.product_variants.reduce((total, variant) => total + variant.stock, 0)} un.</td>
            <td><Status value={row.status} /></td><td><Link href={`/produtos/${row.id}`} aria-label={`Abrir produto ${row.name}`}><ArrowUpRight size={16} /></Link></td>
          </tr>
        })}
      </Table>}
      {!error && !searchError && <Pagination path="/produtos" page={page} total={count ?? 0} query={{ q, status }} />}
    </Section>
  </>
}
