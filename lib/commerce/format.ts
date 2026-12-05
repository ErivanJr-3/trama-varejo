export const paymentMethods = {
  pix: "Pix",
  cash: "Dinheiro",
  credit_card: "Cartão de crédito",
  debit_card: "Cartão de débito",
  boleto: "Boleto bancário",
  store_credit: "Crediário",
} as const

export type PaymentMethod = keyof typeof paymentMethods

export const statusLabels: Record<string, string> = {
  active: "Ativo",
  inactive: "Inativo",
  pending: "Pendente",
  confirmed: "Confirmado",
  received: "Recebido",
  overdue: "Vencido",
  cancelled: "Cancelado",
  refunded: "Estornado",
  completed: "Concluída",
}

export const movementLabels: Record<string, string> = {
  adjustment: "Ajuste",
  inbound: "Entrada",
  outbound: "Saída",
  entry: "Entrada",
  exit: "Saída",
  sale: "Venda",
  return: "Devolução",
  cancellation: "Cancelamento",
  sale_cancelled: "Cancelamento",
  opening: "Saldo inicial",
}

const moneyFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" })
const plainDateFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" })
const isoDateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })

export const money = (cents: number) => moneyFormatter.format(cents / 100)
export const dateLabel = (date: string | null) => {
  if (!date) return "—"
  if (date.length === 10) return plainDateFormatter.format(new Date(date + "T00:00:00Z"))
  return dateFormatter.format(new Date(date))
}
export const today = () => isoDateFormatter.format(new Date())
export const paymentLabel = (value: string) => paymentMethods[value as PaymentMethod] ?? value
export const paymentStatus = (status: string, dueDate: string) =>
  status === "pending" && dueDate < today() ? "overdue" : status

export function centsFromInput(input: string): number {
  const value = input.trim().replace(/^R\$\s*/, "").replace(/\s/g, "")
  // Accept one decimal separator or standard Brazilian thousands grouping.
  const normalized = value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(normalized)) return Number.NaN
  if (value.includes(",") && !/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(value)) return Number.NaN
  const [whole, decimal = ""] = normalized.split(".")
  return Number(whole) * 100 + Number(decimal.padEnd(2, "0"))
}

export function queryText(value: string | string[] | undefined): string {
  return (typeof value === "string" ? value : "").replace(/[%_\\,()."']/g, " ").trim().slice(0, 80)
}

export function pageNumber(value: string | string[] | undefined): number {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return 1
  return Math.max(1, Math.min(Number(value), 10000))
}

export const PAGE_SIZE = 20
