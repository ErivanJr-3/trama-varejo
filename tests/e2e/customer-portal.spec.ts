import { randomBytes, randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

test.skip(process.env.COMMERCE_E2E !== "1", "Requires a dedicated local Supabase development database.");

test("customer portal redeems a private link once and removes server access when signed out", async ({ page, browser }) => {
  test.setTimeout(90000);
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) loadEnvFile(".env.local");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const adminKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  const app = process.env.COMMERCE_BASE_URL ?? "http://127.0.0.1:3000";
  for (const url of [supabaseUrl, app]) {
    if (!url || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)) {
      throw new Error("Run this mutation test exclusively against loopback services.");
    }
  }
  if (!supabaseUrl || !adminKey) throw new Error("Configure a local Supabase admin key.");
  const admin = createClient(supabaseUrl, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const identifier = randomUUID().slice(0, 8);
  const email = `portal-${identifier}@example.com`;
  const password = "Qa1!" + randomBytes(20).toString("hex");
  const customer = "Cliente Portal " + identifier;
  const account = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (account.error) throw new Error("Não foi possível criar a conta local de teste. " + account.error.code);

  await page.goto(app + "/entrar");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 20000 });
  await page.getByLabel("Nome da loja").fill("Loja Portal " + identifier);
  await page.getByRole("button", { name: "Criar loja" }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20000 });

  const membership = await admin.from("organization_members").select("organization_id").eq("user_id", account.data.user.id).single();
  if (membership.error) throw new Error("Não foi possível consultar a loja local de teste.");
  const created = await admin.from("customers").insert({ organization_id: membership.data.organization_id, name: customer }).select("id").single();
  if (created.error) throw new Error("Não foi possível preparar o cliente local de teste.");
  await page.goto(app + "/clientes/" + created.data.id);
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
