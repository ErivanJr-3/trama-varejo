import { FieldGrid, InputField, SelectField, TextField } from "./fields"

type ProductValues = { id: string; name: string; category: string | null; brand: string | null; description: string | null; status: string }
type VariantValues = { sku: string; barcode: string | null; color: string | null; size: string | null; cost_cents: number; price_cents: number; minimum_stock: number }

const monetaryInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",")

export function ProductFields({ product }: { product?: ProductValues }) {
  return <FieldGrid>
    {product && <input type="hidden" name="id" value={product.id} />}
    <InputField label="Nome do produto" name="name" defaultValue={product?.name} minLength={2} maxLength={160} required wide />
    <InputField label="Categoria" name="category" defaultValue={product?.category ?? ""} maxLength={80} />
    <InputField label="Marca" name="brand" defaultValue={product?.brand ?? ""} maxLength={80} />
    {product && <SelectField label="Status" name="status" defaultValue={product.status}><option value="active">Ativo</option><option value="inactive">Inativo</option></SelectField>}
    <TextField label="Descrição" name="description" defaultValue={product?.description ?? ""} maxLength={1500} rows={3} />
  </FieldGrid>
}

export function VariantFields({ variant }: { variant?: VariantValues }) {
  return <FieldGrid>
    <InputField label="SKU" name="sku" maxLength={100} required defaultValue={variant?.sku} />
    <InputField label="Código de barras" name="barcode" maxLength={64} inputMode="numeric" defaultValue={variant?.barcode ?? ""} />
    <InputField label="Cor" name="color" maxLength={64} placeholder="Ex.: Preto" required defaultValue={variant?.color ?? ""} />
    <InputField label="Tamanho" name="size" maxLength={48} placeholder="Ex.: M" required defaultValue={variant?.size ?? ""} />
    <InputField label="Custo unitário (R$)" name="cost" defaultValue={monetaryInput(variant?.cost_cents ?? 0)} inputMode="decimal" maxLength={14} required />
    <InputField label="Preço de venda (R$)" name="price" placeholder="0,00" defaultValue={variant ? monetaryInput(variant.price_cents) : ""} inputMode="decimal" maxLength={14} required />
    {!variant && <InputField label="Estoque inicial" name="stock" type="number" min={0} max={1000000000} step={1} required defaultValue={0} />}
    <InputField label="Estoque mínimo" name="minimum" type="number" min={0} max={1000000000} step={1} required defaultValue={variant?.minimum_stock ?? 0} />
  </FieldGrid>
}
