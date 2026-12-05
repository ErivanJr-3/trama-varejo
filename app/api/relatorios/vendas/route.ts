import type { NextRequest } from "next/server"
import { can, getWorkspace } from "@/lib/workspace"
import { parseSalesFilters, reportPeriodFilters, salesCsv, salesQuery, type SaleRow } from "@/lib/commerce/sales"

const PAGE_SIZE = 500
const MAX_ROWS = 10000

export async function GET(request: NextRequest) {
  const { supabase, organization, role } = await getWorkspace()
  if (!can(role, "reports")) return new Response(null, { status: 403 })

  const parameters = Object.fromEntries(request.nextUrl.searchParams)
  const filters = parseSalesFilters(parameters)
  if (parameters.periodo) {
    const dates = reportPeriodFilters(parameters.periodo)
    filters.from ||= dates.from
    filters.to ||= dates.to
  }

  // Pin the upper bound across pages so new sales do not shift earlier results.
  const asOf = new Date().toISOString()
  const readPage = (offset: number, includeCount = false) =>
    salesQuery(supabase, organization.id, filters, { includeCount, createdThrough: asOf }).range(offset, offset + PAGE_SIZE - 1)
  const first = await readPage(0, true)
  if (first.error || first.count === null) return exportUnavailable()
  if (first.count > MAX_ROWS) {
    return new Response("A exportação aceita até 10.000 vendas. Reduza o período e tente novamente.", {
      status: 422, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
    })
  }

  const records: SaleRow[] = [...first.data]
  for (let offset = PAGE_SIZE; offset < first.count; offset += PAGE_SIZE) {
    const next = await readPage(offset)
    if (next.error) return exportUnavailable()
    records.push(...next.data)
  }

  return new Response(salesCsv(records), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="trama-vendas.csv"',
      "Cache-Control": "private, no-store",
    },
  })
}

function exportUnavailable() {
  return new Response("Não foi possível exportar as vendas. Tente novamente.", {
    status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  })
}
