export const expenseCategories = {
  fixed: "Despesas fixas",
  variable: "Despesas variáveis",
  supplier: "Fornecedores",
  operational: "Operação",
  other: "Outras despesas",
} as const

export const canReadSuppliers = (role: string) => ["owner", "manager", "finance", "stock"].includes(role)
export const canManageSuppliers = (role: string) => ["owner", "manager"].includes(role)
export const canReceivePurchases = (role: string) => ["owner", "manager", "stock"].includes(role)
export const canReadPayables = (role: string) => ["owner", "manager", "finance"].includes(role)
export const canManagePayables = (role: string) => ["owner", "finance"].includes(role)

export type ExpenseCategory = keyof typeof expenseCategories
export type SelectOption = { id: string; label: string }
export type VariantOption = SelectOption & { costCents: number }

export type Supplier = {
  id: string
  name: string
  document: string | null
  contact_name: string | null
  email: string | null
  phone: string | null
  notes: string | null
  status: "active" | "inactive"
}

export type Payable = {
  id: string
  supplier_id: string | null
  purchase_order_id: string | null
  description: string
  category: ExpenseCategory
  amount_cents: number
  due_on: string
  paid_on: string | null
  payment_reference: string | null
  status: "pending" | "paid" | "cancelled"
  suppliers: { name: string } | null
}

export type Purchase = {
  id: string
  number: number
  supplier_id: string
  expected_on: string
  due_on: string
  total_cents: number
  status: "pending" | "received" | "cancelled"
  received_at: string | null
  suppliers: { name: string } | null
}

export const supplierColumns = "id,name,document,contact_name,email,phone,notes,status"
export const payableColumns = "id,supplier_id,purchase_order_id,description,category,amount_cents,due_on,paid_on,payment_reference,status,suppliers(name)"
export const purchaseColumns = "id,number,supplier_id,expected_on,due_on,total_cents,status,received_at,suppliers(name)"
