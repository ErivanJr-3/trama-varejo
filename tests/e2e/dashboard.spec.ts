import { expect, test } from "@playwright/test"

test("carrega o painel da loja e alterna período, busca e tema", async ({ page }) => {
  test.skip(process.env.DEMO_E2E !== "1", "Requer a conta local de demonstração.")
  await page.goto("/entrar")
  await page.getByRole("button", { name: "Explorar demonstração" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole("heading", { name: "Evolução do faturamento" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Recebíveis", exact: true })).toBeVisible()
  await page.locator(".period-picker summary").click()
  await page.getByRole("link", { name: "Últimos 7 dias" }).click()
  await expect(page).toHaveURL(/periodo=7$/)
  await expect(page.locator(".period-picker summary")).toHaveText("Últimos 7 dias")

  await page.keyboard.press("Control+k")
  await page.getByRole("searchbox", { name: "O que você está procurando?" }).fill("Calça Wide Leg")
  await page.getByRole("searchbox", { name: "O que você está procurando?" }).press("Enter")
  await expect(page.getByRole("link", { name: /Calça Wide Leg/ })).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("button", { name: "Usar tema escuro" }).click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
  await page.getByRole("button", { name: "Abrir menu" }).click()
  await page.getByRole("link", { name: "Inadimplência" }).click()
  await expect(page.getByRole("heading", { name: "Inadimplência" })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})
