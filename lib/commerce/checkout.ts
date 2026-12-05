export const MAX_UNITS_PER_SALE_ITEM = 10000

export type CheckoutVariant = {
  id: string
  sku: string
  color: string | null
  size: string | null
  price_cents: number
  stock: number
  products: { name: string }
}

export type CheckoutCustomer = { id: string; name: string; phone: string | null }
