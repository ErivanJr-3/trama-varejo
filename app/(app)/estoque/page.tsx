import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { can, getWorkspace } from "@/lib/workspace"
import { adjustStock } from "@/lib/commerce/actions"
import { dateLabel, money, movementLabels, PAGE_SIZE, pageNumber, queryText } from "@/lib/commerce/format"
import { canManageInventory } from "@/lib/commerce/roles"
import { ActionForm } from "@/components/commerce/form"
import { FieldGrid, InputField, SelectField } from "@/components/commerce/fields"
import { Empty, PageHeading, Pagination, QueryError, SearchBar, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"

type StockRow = {
  id: string; sku: string; color: string | null; size: string | null; stock: number; minimum_stock: number; cost_cents: number
  products: { id: string; name: string } | null
}
type Movement = { id: string; quantity: number; kind: string; reason: string; created_at: string; product_variants: { sku: string } | null }

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  if (!can(role, "stock")) notFound()
  const mayAdjust = canManageInventory(role)
  const q = queryText(params.q)
  const variant = z.guid().safeParse(params.variant)
  const page = pageNumber(params.page)
  const low = params.low === "1"
  let positions = supabase.from("inventory_positions").select(
    "id,sku,color,size,stock,minimum_stock,cost_cents,products(id,name)", { count: "exact" },
  ).eq("organization_id", organization.id)
  if (low) positions = positions.eq("low_stock", true)
  if (variant.success) positions = positions.eq("id", variant.data)
  if (q) positions = positions.or(`sku.ilike.%${q}%,color.ilike.%${q}%,size.ilike.%${q}%`)
  let recent = supabase.from("inventory_movements").select("id,quantity,kind,reason,created_at,product_variants(sku)")
    .eq("organization_id", organization.id)
  if (variant.success) recent = recent.eq("variant_id", variant.data)
  const [stocks, movements] = await Promise.all([
    positions.order("sku").order("id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1).returns<StockRow[]>(),
    recent.order("created_at", { ascending: false }).limit(15).returns<Movement[]>(),
  ])
  return <>
    <PageHeading title="Estoque" description="Consulte os saldos por variação e o histórico de entradas e saídas." />
    <div className={styles.twoColumns}>
      <div className={styles.groups}>
        <Section title="Posição de estoque"
          actions={variant.success && <Link href="/estoque" className="button">Ver todos</Link>}>
          {!variant.success && <SearchBar action="/estoque" defaultValue={q} placeholder="SKU, cor ou tamanho">
            <select name="low" aria-label="Nível de estoque" defaultValue={low ? "1" : ""}>
              <option value="">Todos os saldos</option><option value="1">Abaixo ou no mínimo</option>
            </select>
          </SearchBar>}
          {stocks.error ? <QueryError /> : stocks.data.length === 0 ? <Empty title="Nenhuma variação encontrada">
            Cadastre produtos com variações no catálogo para controlar o saldo.
          </Empty> : <Table labels={["Variação", "Saldo", "Mínimo", "Custo em estoque", "Situação"]}>
            {stocks.data.map(row => <tr key={row.id}>
              <td><Link className={styles.link} href={`/estoque?variant=${row.id}`}>{row.products?.name ?? row.sku}</Link>
                <span className={styles.secondary}>{[row.sku, row.color, row.size].filter(Boolean).join(" · ")}</span></td>
              <td>{row.stock} un.</td><td>{row.minimum_stock} un.</td><td>{money(row.cost_cents * row.stock)}</td>
              <td>{row.stock <= row.minimum_stock ? <Status value="pending" label="Reposição" /> : <Status value="active" label="Regular" />}</td>
            </tr>)}
          </Table>}
          {!stocks.error && <Pagination path="/estoque" page={page} total={stocks.count ?? 0} query={{ q, low: low ? "1" : "" }} />}
        </Section>
        <Section title="Movimentações recentes">
          {movements.error ? <QueryError /> : movements.data.length === 0 ? <Empty title="Sem movimentações nesta seleção" /> :
            <Table labels={["Data", "SKU", "Tipo", "Quantidade", "Motivo"]}>
              {movements.data.map(row => <tr key={row.id}>
                <td>{dateLabel(row.created_at)}</td><td>{row.product_variants?.sku ?? "—"}</td>
                <td>{movementLabels[row.kind] ?? row.kind}</td><td>{row.quantity > 0 ? "+" : ""}{row.quantity} un.</td>
                <td>{row.reason}</td>
              </tr>)}
            </Table>}
        </Section>
      </div>
      {mayAdjust && <Section title="Movimentar estoque" description="Ajustes registram o responsável e o motivo.">
        {stocks.error ? <QueryError /> : stocks.data.length === 0 ? <Empty title="Nenhuma variação disponível" /> :
          <ActionForm action={adjustStock} workspaceId={organization.id} submitLabel="Registrar movimentação">
            <FieldGrid>
              <SelectField label="Variação" name="variant" wide required defaultValue={variant.success ? variant.data : ""}>
                <option value="" disabled>Selecione a variação</option>
                {stocks.data.map(row => <option key={row.id} value={row.id}>{row.sku} · {row.products?.name ?? "Produto"}</option>)}
              </SelectField>
              <SelectField label="Tipo" name="direction"><option value="in">Entrada</option><option value="out">Saída</option></SelectField>
              <InputField label="Quantidade" type="number" name="quantity" min={1} max={1000000} step={1} required />
              <InputField label="Motivo" name="reason" minLength={3} maxLength={300} required wide placeholder="Ex.: Recebimento de mercadoria" />
            </FieldGrid>
          </ActionForm>}
      </Section>}
    </div>
  </>
}
