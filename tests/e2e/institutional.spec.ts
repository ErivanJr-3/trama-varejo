import { expect, test } from "@playwright/test";

test("a página institucional demonstra o produto e dá acesso às informações legais", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Seu estoque, suas vendas e seu financeiro.");

  await page.getByRole("button", { name: "Estoque", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Posição de estoque" })).toBeVisible();
  await page.getByRole("button", { name: "Cobranças", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Contas a receber" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.getByText("Consigo cadastrar o mesmo produto em vários tamanhos?").click();
  await expect(page.getByText("Cada variação tem SKU, preço", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Solicitar demonstração" }).click();
  await expect(page.getByRole("heading", { name: "Conheça a Trama.", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Privacidade", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Política de privacidade", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Termos de uso", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Termos de uso", level: 1 })).toBeVisible();
});
