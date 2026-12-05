"use client"

import { useId } from "react"
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts"
import type { SalesPoint } from "@/lib/dashboard/data"
import { calendarDateLabel, money, shortDate } from "@/lib/dashboard/format"

function axisMoney(cents: number) {
  if (cents === 0) return "R$ 0"
  return new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 })
    .format(cents / 100).replace(/^/, "R$ ")
}

export function RevenueChart({ data }: { data: SalesPoint[] }) {
  const gradientId = useId().replace(/[^a-z0-9]/gi, "")
  const hasSales = data.some(point => point.current || point.previous)
  const interval = Math.max(1, Math.ceil(data.length / 7))
  const ticks = data.filter((_, index) => index % interval === 0).map(point => point.date)

  return (
    <div className="revenue-chart" aria-label="Gráfico de faturamento diário">
      {!hasSales && <div className="chart-empty">Sem vendas registradas neste intervalo.</div>}
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 232 }}>
        <AreaChart data={data} margin={{ top: 8, right: 13, left: 1, bottom: 0 }} accessibilityLayer>
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#795cf0" stopOpacity={.23} />
              <stop offset="100%" stopColor="#795cf0" stopOpacity={.025} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="4 4" />
          <XAxis dataKey="date" tickFormatter={shortDate} ticks={ticks} axisLine={false}
            tickLine={false} tick={{ fill: "var(--faint)", fontSize: 10 }} dy={7} />
          <YAxis tickFormatter={axisMoney} axisLine={false} tickLine={false} tickCount={5}
            width={65} tick={{ fill: "var(--faint)", fontSize: 10 }} />
          <Tooltip labelFormatter={label => calendarDateLabel(String(label))}
            formatter={(value, name) => [money(Number(value)), name]}
            contentStyle={{ background: "var(--surface)", color: "var(--text)", fontSize: 12, border: "1px solid var(--line)", borderRadius: 9 }}
            labelStyle={{ fontWeight: 700 }} cursor={{ stroke: "var(--line)" }} />
          <Area type="monotone" dataKey="previous" name="Período anterior" stroke="#aaa0d2"
            strokeWidth={1.6} strokeDasharray="4 4" fill="none" isAnimationActive={false} />
          <Area type="monotone" dataKey="current" name="Período atual" stroke="#7556ee"
            strokeWidth={2.5} fill={`url(#${gradientId})`} isAnimationActive={false}
            activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--surface)" }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
