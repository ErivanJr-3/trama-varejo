import { getWorkspace } from "@/lib/workspace"
import { activeCustomers, availableVariants } from "@/lib/commerce/checkout-queries"
import { queryText } from "@/lib/commerce/format"
import { canCreateSale } from "@/lib/commerce/roles"

export async function GET(request: Request) {
  const { supabase, organization, role } = await getWorkspace()
  if (!canCreateSale(role)) return Response.json({ error: "Acesso não autorizado." }, { status: 403 })
  const params = new URL(request.url).searchParams
  const q = queryText(params.get("q") ?? undefined)
  const kind = params.get("kind")
  if (kind !== "customer" && kind !== "variant") return Response.json({ error: "Busca inválida." }, { status: 400 })
  const { data, error } = kind === "customer"
    ? await activeCustomers(supabase, organization.id, q)
    : await availableVariants(supabase, organization.id, q)
  if (error) return Response.json({ error: "Não foi possível buscar registros." }, { status: 502 })
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } })
}
