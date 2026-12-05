import { randomBytes, randomUUID } from "node:crypto"
import { loadEnvFile } from "node:process"
import { expect, test } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"

test.skip(process.env.COMMERCE_E2E !== "1", "Requires a dedicated local Supabase development database.")

test("registra despesa e recebe compra com entrada única no estoque", async ({ page }) => {
  test.setTimeout(120_000)
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) loadEnvFile(".env.local")
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  const app = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000"
  for (const candidate of [url, app]) {
    if (!candidate || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(candidate).hostname)) {
      throw new Error("Execute este teste de operações em serviços locais.")
    }
  }
  if (!url || !key) throw new Error("Configure as credenciais administrativas do Supabase local.")
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const id = randomUUID().slice(0, 8)
  const email = `operacoes-${id}@example.com`
  const password = "Qa1!" + randomBytes(16).toString("hex")
  const supplier = "Fornecedor QA " + id
  const product = "Jaqueta QA " + id
  const sku = "OPS-" + id
  const expense = "Aluguel QA " + id
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (user.error) throw new Error("Falha ao criar a conta de operações local.")

  await page.goto(app + "/entrar")
  await page.getByLabel("E-mail", { exact: true }).fill(email)
  await page.getByLabel("Senha", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Entrar", exact: true }).click()
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20_000 })
  await page.getByLabel("Nome da loja").fill("Operações QA " + id)
  await page.getByRole("button", { name: "Criar loja" }).click()
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 })

  await page.goto(app + "/fornecedores/novo")
  await page.getByLabel("Nome do fornecedor").fill(supplier)
  await page.getByRole("button", { name: "Salvar fornecedor" }).click()
  await expect(page.getByRole("heading", { name: supplier })).toBeVisible({ timeout: 20_000 })
  await page.goto(app + "/despesas/nova")
  await page.getByLabel("Descrição da despesa").fill(expense)
  await page.getByLabel("Categoria").selectOption("fixed")
  await page.getByLabel("Valor (R$)", { exact: true }).fill("29,94")
  await page.getByRole("combobox", { name: "Fornecedor", exact: true }).selectOption({ label: supplier })
  await page.getByRole("button", { name: "Salvar despesa" }).click()
  await expect(page.getByRole("heading", { name: expense })).toBeVisible({ timeout: 20_000 })
  await page.getByLabel("Referência do pagamento").fill("Registro do teste local")
  page.once("dialog", dialog => dialog.accept())
  await page.getByRole("button", { name: "Registrar pagamento", exact: true }).click()
  await expect(page.getByText("Paga", { exact: true })).toBeVisible({ timeout: 20_000 })
  await page.goto(app + "/despesas")
  await expect(page.getByRole("row").filter({ hasText: expense }).getByText("Paga", { exact: true })).toBeVisible()
  await expect(page.getByText("Despesas pagas", { exact: true }).locator("..")).toContainText("29,94")

  await page.goto(app + "/produtos/novo")
  await page.getByLabel("Nome do produto").fill(product)
  await page.getByLabel("SKU", { exact: true }).fill(sku)
  await page.getByLabel("Cor", { exact: true }).fill("Preta")
  await page.getByLabel("Tamanho", { exact: true }).fill("M")
  await page.getByLabel("Custo unitário (R$)").fill("29,90")
  await page.getByLabel("Preço de venda (R$)").fill("89,90")
  await page.getByLabel("Estoque inicial").fill("2")
  await page.getByRole("button", { name: "Cadastrar produto" }).click()
  await expect(page.getByRole("heading", { name: product })).toBeVisible({ timeout: 20_000 })

  await page.goto(app + "/compras/novo")
  await page.getByRole("combobox", { name: "Fornecedor", exact: true }).selectOption({ label: supplier })
  await page.getByLabel("Buscar produto ou SKU").fill(product)
  await page.getByRole("combobox", { name: "Variação da compra", exact: true }).selectOption({ label: `${product} · ${sku} · Preta · M` })
  await page.getByRole("button", { name: "Adicionar", exact: true }).click()
  await page.getByLabel("Quantidade").fill("3")
  await page.getByRole("button", { name: "Criar pedido de compra" }).click()
  await expect(page.getByRole("heading", { name: /^Compra #/ })).toBeVisible({ timeout: 20_000 })
  page.once("dialog", dialog => dialog.accept())
  await page.getByRole("button", { name: "Confirmar recebimento" }).click()
  await expect(page.getByText("Recebido", { exact: true })).toBeVisible({ timeout: 20_000 })
  await page.getByRole("link", { name: "Ver conta a pagar" }).click()
  await expect(page.getByRole("heading", { name: /^Compra #/ })).toBeVisible()
  await expect(page.getByText("A vencer", { exact: true })).toBeVisible()
  await page.goto(app + "/estoque?q=" + encodeURIComponent(sku))
  await expect(page.getByRole("row").filter({ hasText: product }).getByText("5 un.", { exact: true })).toBeVisible()
})
