"use client"

import { startTransition, useActionState, useEffect, useState } from "react"
import Link from "next/link"
import { Plus, ShoppingBag, Trash2 } from "lucide-react"
import { recordSale } from "@/lib/commerce/actions"
import { MAX_UNITS_PER_SALE_ITEM, type CheckoutCustomer, type CheckoutVariant } from "@/lib/commerce/checkout"
import { initialState } from "@/lib/commerce/forms"
import { centsFromInput, money, paymentMethods, type PaymentMethod } from "@/lib/commerce/format"
import { InputField, SelectField } from "./fields"
import { StatusMessage } from "./form"
import { Empty, Section } from "./ui"
import styles from "./commerce.module.css"

type CartItem = { product: CheckoutVariant; quantity: number }

function useCheckoutSearch<T>(kind: "customer" | "variant", q: string, initial: T[]) {
  const [remote, setRemote] = useState<{ q: string; data?: T[]; error?: boolean }>()
  useEffect(() => {
    if (!q.trim()) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/pdv/busca?" + new URLSearchParams({ q, kind }), { signal: controller.signal })
        if (!response.ok) throw new Error("Search failed")
        setRemote({ q, data: await response.json() })
      } catch {
        if (!controller.signal.aborted) setRemote({ q, error: true })
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q, kind])
  const current = remote?.q === q ? remote : undefined
  return { records: q.trim() ? current?.data ?? [] : initial, busy: !!q.trim() && !current, error: current?.error }
}

export function CheckoutForm({ initialProducts, initialCustomers, requestId, initialDate, allowDiscount, workspaceId }: {
  initialProducts: CheckoutVariant[]
  initialCustomers: CheckoutCustomer[]
  requestId: string
  workspaceId: string
  initialDate: string
  allowDiscount: boolean
}) {
  const [result, dispatch, pending] = useActionState(recordSale, initialState)
  const [cart, setCart] = useState<CartItem[]>([])
  const [productQuery, setProductQuery] = useState("")
  const [customerQuery, setCustomerQuery] = useState("")
  const [selection, setSelection] = useState("")
  const [customer, setCustomer] = useState<CheckoutCustomer | null>(null)
  const [method, setMethod] = useState<PaymentMethod>("pix")
  const [discount, setDiscount] = useState("0,00")
  const [installments, setInstallments] = useState(1)
  const [due, setDue] = useState(initialDate)
  const products = useCheckoutSearch("variant", productQuery, initialProducts)
  const customers = useCheckoutSearch("customer", customerQuery, initialCustomers)
  const selectedProduct = products.records.find(row => row.id === selection)
  const selectedItem = cart.find(row => row.product.id === selection)
  const subtotal = cart.reduce((sum, row) => sum + row.product.price_cents * row.quantity, 0)
  const discountCents = centsFromInput(discount)
  const total = Math.max(0, subtotal - (Number.isFinite(discountCents) ? discountCents : 0))
  const canAdd = selectedProduct && (selectedItem?.quantity ?? 0) < Math.min(selectedProduct.stock, MAX_UNITS_PER_SALE_ITEM)
  const deferred = method === "boleto" || method === "store_credit"
  const installmentsAvailable = deferred || method === "credit_card"
  const showDueDate = deferred || method === "credit_card" && installments > 1
  const splitBase = Math.floor(total / installments)
  const splitRemainder = total % installments
  const selectableCustomers = customer && !customers.records.some(row => row.id === customer.id) ? [customer, ...customers.records] : customers.records

  function addProduct() {
    if (!selectedProduct || !canAdd) return
    setCart(current => {
      const item = current.find(row => row.product.id === selectedProduct.id)
      if (!item) return [...current, { product: selectedProduct, quantity: 1 }]
      if (item.quantity >= Math.min(selectedProduct.stock, MAX_UNITS_PER_SALE_ITEM)) return current
      return current.map(row => row.product.id === item.product.id ? { ...row, quantity: row.quantity + 1 } : row)
    })
  }

  function updateQuantity(id: string, value: string) {
    const next = Number(value)
    if (!Number.isInteger(next) || next < 1) return
    setCart(current => current.map(row => row.product.id === id ? { ...row, quantity: Math.min(next, row.product.stock, MAX_UNITS_PER_SALE_ITEM) } : row))
  }

  return <form className={styles.saleForm} action={dispatch} onSubmit={event => {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    startTransition(() => dispatch(data))
  }}>
    <input type="hidden" name="workspace_id" value={workspaceId} />
    <input type="hidden" name="request" value={requestId} />
    <input type="hidden" name="items" value={JSON.stringify(cart.map(row => ({ variant_id: row.product.id, quantity: row.quantity })))} />
    <div className={styles.twoColumns}>
      <div className={styles.groups}>
        <Section title="Itens da venda">
          <div className={styles.salePanel}>
            <InputField label="Buscar produto ou SKU" type="search" value={productQuery} onChange={event => { setProductQuery(event.target.value); setSelection("") }}
              placeholder="Nome, código de barras, SKU, cor ou tamanho" maxLength={80} />
            <div className={styles.inline}>
              <SelectField label="Variação disponível" value={selection} onChange={event => setSelection(event.target.value)} disabled={products.busy || pending}>
                <option value="">{products.busy ? "Buscando…" : "Selecione a variação"}</option>
                {products.records.map(row => <option key={row.id} value={row.id}>
                  {[row.products.name, row.sku, row.color, row.size, `${row.stock} un.`, money(row.price_cents)].filter(Boolean).join(" · ")}
                </option>)}
              </SelectField>
              <button type="button" className="button" disabled={!canAdd || pending || cart.length >= 100 && !selectedItem} onClick={addProduct}><Plus size={16} /> Adicionar</button>
            </div>
            {products.error && <StatusMessage state={{ error: "Não foi possível buscar produtos." }} />}
            {!products.busy && !products.error && products.records.length === 0 && <p className="muted">Nenhuma variação com estoque nesta busca.</p>}
            {cart.length === 0 ? <Empty title="Nenhum item adicionado">Escolha uma variação para começar.</Empty> :
              <div className={styles.saleItems}>
                {cart.map(({ product, quantity }) => <div className={styles.saleItem} key={product.id}>
                  <div><strong>{product.products.name}</strong><small>{[product.sku, product.color, product.size, money(product.price_cents)].filter(Boolean).join(" · ")}</small></div>
                  <input aria-label={`Quantidade de ${product.sku}`} type="number" min={1} max={Math.min(product.stock, MAX_UNITS_PER_SALE_ITEM)} value={quantity}
                    onChange={event => updateQuantity(product.id, event.target.value)} required disabled={pending} />
                  <strong>{money(product.price_cents * quantity)}</strong>
                  <button type="button" className={styles.iconButton} onClick={() => setCart(current => current.filter(row => row.product.id !== product.id))}
                    disabled={pending} aria-label={`Remover ${product.sku}`}><Trash2 size={15} /></button>
                </div>)}
              </div>}
          </div>
        </Section>
        <Section title="Cliente" actions={<Link href="/clientes/novo" className="button" target="_blank" rel="noopener">Cadastrar cliente</Link>}>
          <div className={styles.salePanel}>
            <InputField label="Buscar cliente" type="search" value={customerQuery} onChange={event => setCustomerQuery(event.target.value)}
              placeholder="Nome, documento ou telefone" maxLength={80} />
            <SelectField label="Cliente da venda" name="customer" value={customer?.id ?? ""} onChange={event => {
              setCustomer(selectableCustomers.find(row => row.id === event.target.value) ?? null)
            }} required={deferred}>
              <option value="">{customers.busy ? "Buscando…" : deferred ? "Selecione um cliente" : "Consumidor final"}</option>
              {selectableCustomers.map(row => <option key={row.id} value={row.id}>{row.name}{row.phone ? " · " + row.phone : ""}</option>)}
            </SelectField>
            {customers.error && <StatusMessage state={{ error: "Não foi possível buscar clientes." }} />}
          </div>
        </Section>
      </div>
      <div className={styles.groups}>
        <Section title="Pagamento">
          <div className={styles.salePanel}>
            <SelectField label="Forma de pagamento" name="method" value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}>
              {Object.entries(paymentMethods).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </SelectField>
            {allowDiscount ? <InputField label="Desconto (R$)" name="discount" value={discount}
              onChange={event => setDiscount(event.target.value)} required maxLength={14} inputMode="decimal" /> : <input type="hidden" name="discount" value="0" />}
            {installmentsAvailable ? <>
              <SelectField label="Parcelas" name="installments" value={installments} onChange={event => setInstallments(Number(event.target.value))}>
                {Array.from({ length: 24 }, (_, i) => i + 1).map(number => <option key={number} value={number}>{number}x</option>)}
              </SelectField>
              {showDueDate && <InputField label={deferred ? "Primeiro vencimento" : "Primeiro recebimento previsto"}
                type="date" name="dueDate" min={initialDate} required value={due} onChange={event => setDue(event.target.value)} />}
              {total > 0 && installments > 1 && <span className="muted">
                {splitRemainder ? `${splitRemainder}× ${money(splitBase + 1)} + ${installments - splitRemainder}× ${money(splitBase)}`
                  : `${installments}× ${money(splitBase)}`}
              </span>}
            </> : <input type="hidden" name="installments" value="1" />}
            <dl className={styles.saleTotals}>
              <div><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
              {discountCents > 0 && <div><dt>Desconto</dt><dd>−{money(discountCents)}</dd></div>}
              <div className={styles.total}><dt>Total</dt><dd>{money(total)}</dd></div>
            </dl>
            <StatusMessage state={result} />
            <button type="submit" className="button button-primary" disabled={cart.length === 0 || pending || !Number.isFinite(discountCents) || total === 0 || (installmentsAvailable && total < installments)}>
              <ShoppingBag size={16} /> {pending ? "Registrando venda…" : "Confirmar venda"}
            </button>
          </div>
        </Section>
      </div>
    </div>
  </form>
}
