import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { parsePeriod } from "@/lib/dashboard/data"
import { paymentLabel, paymentMethods, statusLabels, today } from "./format"

export type SaleRow = {
  id: string; number: number; total_cents: number; status: string; payment_method: string; created_at: string
  customers: { name: string } | null
}

type SalesFilters = { from: string; to: string; method: string; status: string; number: string }

export function parseSalesFilters(params: Record<string, string | string[] | undefined>): SalesFilters {
  const iso = z.iso.date()
  return {
    from: iso.safeParse(params.from).data ?? "",
    to: iso.safeParse(params.to).data ?? "",
    method: typeof params.method === "string" && Object.hasOwn(paymentMethods, params.method) ? params.method : "",
    status: params.status === "completed" || params.status === "cancelled" ? params.status : "",
    number: typeof params.q === "string" && /^#?\d{1,10}$/.test(params.q) ? params.q.replace("#", "") : "",
  }
}

function nextDay(date: string) {
  const value = new Date(date + "T12:00:00Z")
  value.setUTCDate(value.getUTCDate() + 1)
  return value.toISOString().slice(0, 10)
}

export function reportPeriodFilters(value: string) {
  const to = today()
  const from = new Date(to + "T12:00:00Z")
  from.setUTCDate(from.getUTCDate() + 1 - parsePeriod(value))
  return { from: from.toISOString().slice(0, 10), to }
}

export function salesQuery(supabase: SupabaseClient, organizationId: string, filters: SalesFilters, {
  includeCount = true, createdThrough,
}: { includeCount?: boolean; createdThrough?: string } = {}) {
  let query = supabase.from("sales").select("id,number,total_cents,status,payment_method,created_at,customers(name)",
    includeCount ? { count: "exact" } : undefined)
    .eq("organization_id", organizationId)
  if (filters.from) query = query.gte("created_at", filters.from + "T00:00:00-03:00")
  if (filters.to) query = query.lt("created_at", nextDay(filters.to) + "T00:00:00-03:00")
  if (filters.method) query = query.eq("payment_method", filters.method)
  if (filters.status) query = query.eq("status", filters.status)
  if (filters.number) query = query.eq("number", Number(filters.number))
  if (createdThrough) query = query.lte("created_at", createdThrough)
  return query.order("created_at", { ascending: false }).order("id").returns<SaleRow[]>()
}

function csvText(value: string) {
  const safe = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/.test(value) ? "'" + value : value
  return '"' + safe.replace(/"/g, '""') + '"'
}

export function salesCsv(rows: SaleRow[]) {
  const lines = rows.map(row => [
    String(row.number),
    csvText(row.customers?.name ?? ""),
    csvText(row.created_at),
    csvText(paymentLabel(row.payment_method)),
    csvText(statusLabels[row.status] ?? row.status),
    String(row.total_cents),
  ].join(";"))
  return ["\ufeffvenda;cliente;data;forma_pagamento;status;total_centavos", ...lines].join("\r\n")
}
