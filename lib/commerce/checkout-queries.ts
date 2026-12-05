import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"
import type { CheckoutCustomer, CheckoutVariant } from "./checkout"

const limit = 40
const variantColumns = "id,sku,color,size,price_cents,stock,products!inner(name)"

export async function availableVariants(supabase: SupabaseClient, organization: string, q: string) {
  const base = () => supabase.from("product_variants").select(variantColumns)
    .eq("organization_id", organization).eq("products.status", "active").gt("stock", 0)
    .order("sku").order("id").limit(limit)
  if (!q) return await base().returns<CheckoutVariant[]>()
  const [byVariant, byProduct] = await Promise.all([
    base().or(`sku.ilike.%${q}%,barcode.ilike.%${q}%,color.ilike.%${q}%,size.ilike.%${q}%`).returns<CheckoutVariant[]>(),
    base().ilike("products.name", `%${q}%`).returns<CheckoutVariant[]>(),
  ])
  const error = byVariant.error ?? byProduct.error
  const data = error ? null : [...new Map([...(byVariant.data ?? []), ...(byProduct.data ?? [])].map(row => [row.id, row])).values()].slice(0, limit)
  return { data, error }
}

export async function activeCustomers(supabase: SupabaseClient, organization: string, q: string) {
  let query = supabase.from("customers").select("id,name,phone")
    .eq("organization_id", organization).eq("status", "active")
  if (q) {
    const digits = q.replace(/\D/g, "")
    query = query.or([`name.ilike.%${q}%`, ...(digits ? [`document.ilike.%${digits}%`, `phone.ilike.%${digits}%`] : [])].join(","))
  }
  return await query.order("name").order("id").limit(limit).returns<CheckoutCustomer[]>()
}
