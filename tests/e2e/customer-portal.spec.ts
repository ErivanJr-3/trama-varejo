import { randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createAccount, localServices } from "./mail-auth";

test.skip(process.env.COMMERCE_E2E !== "1", "Requer banco e servidor SMTP locais.");

test("customer portal redeems a private link once and removes server access when signed out", async ({ page, browser }) => {
  test.setTimeout(90000);
  const services = localServices();
  const app = services.app.origin;
  const identifier = randomUUID().slice(0, 8);
  const email = `portal-${identifier}@example.com`;
  const password = "Qa1!" + randomBytes(20).toString("hex");
  const customer = "Cliente Portal " + identifier;
  await createAccount(page, services, email, password);
  await page.getByLabel("Nome da loja").fill("Loja Portal " + identifier);
  await page.getByRole("button", { name: "Criar loja" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });

  await page.goto(app + "/clientes/novo");
  await page.getByLabel("Nome completo").fill(customer);
  await page.getByRole("button", { name: "Cadastrar cliente" }).click();
  await expect(page.getByRole("heading", { name: customer, exact: true })).toBeVisible({ timeout: 20000 });
  await page.getByRole("button", { name: "Gerar link do portal" }).click();
  const portalLink = new URL(await page.getByLabel("Link temporário").inputValue());
  expect(portalLink.pathname).toBe("/portal/convite");
  expect(portalLink.hash.length).toBe(44);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const portal = await context.newPage();
    await portal.goto(app + "/portal");
    await expect(portal).toHaveURL(/\/portal\/acessar$/);
    await expect(portal.getByRole("button", { name: "Acessar minhas compras" })).toBeDisabled();
    await portal.goto(app + portalLink.pathname + portalLink.hash);
    await expect(portal.getByRole("button", { name: "Acessar minhas compras" })).toBeEnabled();
    await portal.getByRole("button", { name: "Acessar minhas compras" }).click();
    await expect(portal).toHaveURL(/\/portal$/);
    await expect(portal.getByRole("heading", { name: "Olá, " + customer })).toBeVisible();
    const cookie = (await context.cookies()).find(item => item.name === "trama_cliente");
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Strict");
    expect(cookie?.path).toBe("/portal");
    expect(await portal.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await portal.getByRole("button", { name: "Encerrar sessão" }).click();
    await expect(portal).toHaveURL(/\/portal\/acessar$/);
    expect((await context.cookies()).some(item => item.name === "trama_cliente")).toBe(false);
    await portal.goto(app + portalLink.pathname + portalLink.hash);
    await expect(portal.getByRole("button", { name: "Acessar minhas compras" })).toBeEnabled();
    await portal.getByRole("button", { name: "Acessar minhas compras" }).click();
    await expect(portal.getByRole("main").getByRole("alert")).toContainText("já foi usado");
    await expect(portal).toHaveURL(/\/portal\/convite$/);
  } finally {
    await context.close();
  }
});
