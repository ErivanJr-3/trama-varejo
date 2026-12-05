import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"

export const methodNames: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  credit_card: "Cartão de crédito",
  debit_card: "Cartão de débito",
  boleto: "Boleto",
  store_credit: "Crediário",
}

export const periods = [7, 30, 90] as const
export type Period = (typeof periods)[number]
export type SalesPoint = { date: string; current: number; previous: number }
type StockAlert = { id: string; product_id: string; name: string; size: string; color: string; stock: number; minimum_stock: number }
type RecentSale = { id: string; number: number; customer: string | null; total_cents: number; payment_method: string; status: string; created_at: string }
export type DashboardData = {
  today: string
  days: Period
  sales: { count: number; value: number; previous_count: number; previous_value: number; cost: number }
  receivables: { received: number; available: number; confirmed: number; pending: number; overdue: number; open_count: number; late_count: number }
  customers: number
  products: number
  low_stock_count: number
  low_stock: StockAlert[]
  series: SalesPoint[]
  payment_methods: { method: string; count: number; value: number }[]
  recent: RecentSale[]
}

export function parsePeriod(input: string | string[] | undefined): Period {
  return periods.find(period => String(period) === input) ?? 30
}

export async function readDashboard(supabase: SupabaseClient, organizationId: string, days: Period) {
  const { data, error } = await supabase.rpc("dashboard_overview", {
    p_organization_id: organizationId,
    p_days: days,
  })
  if (error || !data) {
    if (error) console.error("dashboard_overview", error.code)
    throw new Error("Não foi possível carregar os indicadores.")
  }
  return data as DashboardData
}
