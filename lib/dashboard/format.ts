const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const number = new Intl.NumberFormat("pt-BR")
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 })
const storeDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "short", year: "numeric",
})
const calendarDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC", day: "2-digit", month: "short", year: "numeric",
})

export const money = (cents: number) => currency.format(cents / 100)
export const quantity = (value: number) => number.format(value)
export const percentage = (value: number) => percent.format(value)
export const dateTimeLabel = (date: string) => storeDate.format(new Date(date))
export const calendarDateLabel = (date: string) => calendarDate.format(new Date(date + "T00:00:00Z"))
export const shortDate = (date: string) => date.slice(8, 10) + "/" + date.slice(5, 7)
