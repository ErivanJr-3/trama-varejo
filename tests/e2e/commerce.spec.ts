import { randomBytes, randomUUID } from "node:crypto"
import { loadEnvFile } from "node:process"
import { createClient } from "@supabase/supabase-js"
import { expect, test } from "@playwright/test"

test.skip(process.env.COMMERCE_E2E !== "1", "Requires a dedicated local Supabase development database.")

test("registers a customer and SKU, sells and cancels with stock reconciliation", async ({ page }) => {
  test.setTimeout(120000)
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) loadEnvFile(".env.local")
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const adminKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  const app = process.env.COMMERCE_BASE_URL ?? "http://127.0.0.1:3000"
  for (const url of [supabaseUrl, app]) {
    if (!url || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) {
      throw new Error("Run this mutation test exclusively against loopback services.")
    }
  }
  if (!supabaseUrl || !adminKey) throw new Error("Configure a local Supabase admin key.")
  const admin = createClient(supabaseUrl, adminKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const identifier = randomUUID().slice(0, 8)
  const email = `comercio-${identifier}@example.com`
  const password = "Qa1!" + randomBytes(18).toString("hex")
  const customer = "Cliente QA " + identifier
  const product = "Blusa QA " + identifier
  const sku = "SKU-" + identifier
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw new Error("Não foi possível criar a conta local de teste. " + error.code)

  await page.goto(app + "/entrar")
  await page.getByLabel("E-mail", { exact: true }).fill(email)
  await page.getByLabel("Senha", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Entrar", exact: true }).click()
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20000 })
  await page.getByLabel("Nome da loja").fill("Loja de teste " + identifier)
  await page.getByRole("button", { name: "Criar loja" }).click()
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 })

  await page.goto(app + "/clientes/novo")
  await page.getByLabel("Nome completo").fill(customer)
  await page.getByRole("button", { name: "Cadastrar cliente" }).click()
  await expect(page.getByRole("heading", { name: customer, exact: true })).toBeVisible({ timeout: 20000 })
  await page.goto(app + "/clientes?q=" + encodeURIComponent(customer))
  await expect(page.getByRole("link", { name: customer, exact: true })).toBeVisible()

  await page.goto(app + "/produtos/novo")
  await page.getByLabel("Nome do produto").fill(product)
  await page.getByLabel("SKU", { exact: true }).fill(sku)
  await page.getByLabel("Cor").fill("Preta")
  await page.getByLabel("Tamanho").fill("M")
  await page.getByLabel("Custo unitário (R$)").fill("29,90")
  await page.getByLabel("Preço de venda (R$)").fill("89,90")
  await page.getByLabel("Estoque inicial").fill("6")
  await page.getByRole("button", { name: "Cadastrar produto" }).click()
  await expect(page.getByRole("heading", { name: product, exact: true })).toBeVisible({ timeout: 20000 })
  const productPage = page.url()
  await page.goto(app + "/produtos?q=" + encodeURIComponent(sku))
  await expect(page.getByRole("link", { name: product, exact: true })).toBeVisible()

  await page.goto(app + "/pdv")
  await page.getByLabel("Buscar produto ou SKU").fill(sku)
  await page.getByLabel("Variação disponível").selectOption({ label: `${product} · ${sku} · Preta · M · 6 un. · R$ 89,90` })
  await page.getByRole("button", { name: "Adicionar", exact: true }).click()
  await page.getByLabel("Cliente da venda").selectOption({ label: customer })
  await page.getByLabel(`Quantidade de ${sku}`).fill("2")
  await page.getByRole("button", { name: "Confirmar venda" }).click()
  await expect(page).toHaveURL(/\/vendas\/[\da-f-]+$/, { timeout: 20000 })
  await expect(page.getByRole("heading", { name: "Comprovante comercial" })).toBeVisible()
  await expect(page.getByText("R$ 179,80").first()).toBeVisible()
  const receipt = page.url()
  const saleNumber = (await page.getByRole("heading", { level: 1 }).innerText()).split("#")[1]

  await page.goto(app + "/vendas?q=" + saleNumber)
  const saleRow = page.getByRole("row").filter({ hasText: customer })
  await expect(saleRow.getByRole("link", { name: "#" + saleNumber })).toBeVisible()
  const csv = await page.request.get(app + `/api/relatorios/vendas?periodo=7&q=${saleNumber}`)
  expect(csv.ok()).toBeTruthy()
  expect(csv.headers()["content-type"]).toContain("text/csv")
  expect(await csv.text()).toContain(`"${customer}";`)
  expect(await csv.text()).toContain('"Concluída";17980')

  await page.goto(app + "/estoque")
  const stock = page.getByRole("row").filter({ hasText: product })
  await expect(stock.getByText("4 un.", { exact: true })).toBeVisible()
  await page.goto(app + "/financeiro?status=received")
  await expect(page.getByRole("row").filter({ hasText: customer }).getByText("Recebido", { exact: true })).toBeVisible()

  await page.goto(receipt)
  await page.getByLabel("Motivo").fill("Conferência de estorno interno no teste automatizado")
  page.once("dialog", dialog => dialog.accept())
  await page.getByRole("button", { name: "Cancelar venda" }).click()
  await expect(page.getByText("Cancelado", { exact: true }).first()).toBeVisible()
  await page.goto(app + "/estoque")
  await expect(page.getByRole("row").filter({ hasText: product }).getByText("6 un.", { exact: true })).toBeVisible()
  await page.goto(app + "/financeiro?status=refunded")
  await expect(page.getByRole("row").filter({ hasText: customer }).getByText("Estornado", { exact: true })).toBeVisible()

  await page.goto(productPage)
  await page.getByRole("link", { name: `Editar variação ${sku}` }).click()
  const editVariant = page.getByRole("region", { name: `Editar ${sku}` })
  await editVariant.getByLabel("Preço de venda (R$)").fill("89,91")
  await editVariant.getByRole("button", { name: "Salvar variação" }).click()
  await expect(page.getByText("Variação atualizada.")).toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: sku }).getByText("R$ 89,91", { exact: true })).toBeVisible()

  await page.goto(app + "/pdv")
  await page.getByLabel("Variação disponível").selectOption({ label: `${product} · ${sku} · Preta · M · 6 un. · R$ 89,91` })
  await page.getByRole("button", { name: "Adicionar", exact: true }).click()
  await page.getByLabel("Forma de pagamento").selectOption("credit_card")
  await page.getByLabel("Parcelas").selectOption("2")
  await expect(page.getByText("1× R$ 44,96 + 1× R$ 44,95")).toBeVisible()
  await page.getByRole("button", { name: "Confirmar venda" }).click()
  await expect(page).toHaveURL(/\/vendas\/[\da-f-]+$/, { timeout: 20000 })
  const installments = page.getByRole("region", { name: "Parcelas da venda" })
  await expect(installments.getByText("Confirmado", { exact: true })).toHaveCount(2)
  await expect(installments.getByText("R$ 44,96", { exact: true })).toBeVisible()
  await expect(installments.getByText("R$ 44,95", { exact: true })).toBeVisible()
})
