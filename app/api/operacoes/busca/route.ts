import type { NextRequest } from "next/server"
import { queryText } from "@/lib/commerce/format"
import { canManagePayables, canManageSuppliers, type VariantOption } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

type Variant = { id: string; sku: string; color: string; size: string; cost_cents: number; products: { name: string } }

const variantColumns = "id,sku,color,size,cost_cents,products!inner(name)"
const responseHeaders = { "Cache-Control": "private, no-store" }
const matchLimit = 25

export async function GET(request: NextRequest) {
  const { supabase, organization, role } = await getWorkspace()
  const kind = request.nextUrl.searchParams.get("kind")
  const q = queryText(request.nextUrl.searchParams.get("q") ?? "")
  if (kind === "supplier") {
    if (!canManageSuppliers(role) && !canManagePayables(role)) return new Response(null, { status: 403 })
    let query = supabase.from("suppliers").select("id,name").eq("organization_id", organization.id).eq("status", "active")
    if (q) query = query.ilike("name", `%${q}%`)
    const result = await query.order("name").order("id").limit(matchLimit)
    if (result.error) return new Response(null, { status: 503 })
    return Response.json(result.data.map(row => ({ id: row.id, label: row.name })), { headers: responseHeaders })
  }

  if (kind !== "variant") return new Response(null, { status: 400 })
  if (!canManageSuppliers(role)) return new Response(null, { status: 403 })
  const variants = () => supabase.from("product_variants").select(variantColumns).eq("organization_id", organization.id)
    .eq("products.status", "active").order("sku").order("id").limit(matchLimit)
  const queries = q ? [variants().ilike("sku", `%${q}%`), variants().ilike("products.name", `%${q}%`)] : [variants()]
  const results = await Promise.all(queries.map(query => query.returns<Variant[]>()))
  if (results.some(result => result.error)) return new Response(null, { status: 503 })
  const options = new Map<string, VariantOption>()
  for (const result of results) for (const row of result.data ?? []) {
    options.set(row.id, { id: row.id, label: [row.products.name, row.sku, row.color, row.size].join(" · "), costCents: row.cost_cents })
  }
  return Response.json([...options.values()].slice(0, matchLimit), { headers: responseHeaders })
}
