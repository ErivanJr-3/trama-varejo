import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

test.skip(process.env.AUTH_E2E !== "1", "Requires a dedicated local Supabase development database.");
test.use({ trace: "off", screenshot: "off", video: "off" });

function localServices() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) loadEnvFile(".env.local");
  const app = new URL(process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
  const database = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  const permitted = ["127.0.0.1", "localhost", "[::1]"];
  if (!permitted.includes(app.hostname) || !permitted.includes(database.hostname)) {
    throw new Error("Run identity tests exclusively on local development services.");
  }
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Set a local Supabase admin key for identity tests.");
  const admin = createClient(database.origin, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return { app, admin };
}

function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes: number[] = [];
  let accumulator = 0;
  let bits = 0;
  for (const character of secret.replaceAll("=", "").toUpperCase()) {
    accumulator = (accumulator << 5) | alphabet.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bytes.push((accumulator >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, "0");
}

async function expectPath(page: Page, path: string) {
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 15000 }).toBe(path);
}

function localPath(url: string) {
  const parsed = new URL(url);
  return parsed.pathname + parsed.search;
}

async function signIn(page: Page, app: URL, email: string, password: string) {
  await page.goto(new URL("/entrar", app).href);
  await page.locator("input[name=email]").fill(email);
  await page.locator("input[name=password]").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

async function createAccount(
  page: Page, app: URL, admin: ReturnType<typeof localServices>["admin"], email: string, password: string, invitePath = "/cadastro",
) {
  await page.goto(new URL(invitePath, app).href);
  await page.getByLabel("Seu nome").fill("Teste de identidade");
  await page.getByLabel("E-mail").fill(email);
  await page.locator("input[name=password]").fill(password);
  await page.getByLabel("Confirmar senha").fill(password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  const invitation = new URL(invitePath, app).searchParams.get("convite");
  const destination = invitation ? "/convite" : "/onboarding";
  const notice = page.getByText("Confira sua caixa de entrada para confirmar o e-mail e continuar.");
  await expect.poll(async () => new URL(page.url()).pathname === destination || await notice.isVisible(), { timeout: 15000 }).toBe(true);
  if (await notice.isVisible()) {
    const confirmation = await admin.auth.admin.generateLink({ type: "signup", email, password });
    expect(confirmation.error?.code ?? null).toBeNull();
    const link = new URL("/auth/confirm", app);
    link.searchParams.set("type", "signup");
    link.searchParams.set("token_hash", confirmation.data.properties!.hashed_token);
    if (invitation) {
      link.searchParams.set("destino", "convite");
      link.searchParams.set("convite", invitation);
    }
    await page.goto(link.href);
  }
  await expectPath(page, destination);
}

test("enrolls and verifies MFA, then enforces the invited role and membership status", async ({ page, browser }) => {
  test.setTimeout(120000);
  const { app, admin } = localServices();
  const id = randomUUID().slice(0, 8);
  const ownerEmail = `owner-${id}@example.com`;
  const staffEmail = `staff-${id}@example.com`;
  const password = "Trama1!" + randomBytes(18).toString("hex");
  const staff = await browser.newPage();
  try {
    await page.goto(new URL("/configuracoes/equipe", app).href);
    await expectPath(page, "/entrar");
    await createAccount(page, app, admin, ownerEmail, password);
    await page.getByLabel("Nome da loja").fill("Loja identidade QA " + id);
    await page.getByRole("button", { name: "Criar loja" }).click();
    await expectPath(page, "/dashboard");

    await page.goto(new URL("/configuracoes/equipe", app).href);
    await page.locator("input[name=email]").fill(staffEmail);
    await page.getByRole("button", { name: "Gerar convite" }).click();
    const invitation = await page.getByLabel("Link do convite").inputValue();
    await staff.goto(new URL(localPath(invitation), app).href);
    const signUp = await staff.getByRole("link", { name: "Criar conta" }).getAttribute("href");
    if (!signUp) throw new Error("The team invitation did not provide a signup route.");
    await createAccount(staff, app, admin, staffEmail, password, signUp);
    await staff.getByRole("button", { name: "Entrar na equipe" }).click();
    await expectPath(staff, "/dashboard");
    await staff.goto(new URL("/configuracoes/equipe", app).href);
    await expectPath(staff, "/dashboard");

    await page.reload();
    const member = page.locator(".trama-settings-list li").filter({ hasText: staffEmail }).first();
    await member.locator("select[name=status]").selectOption("inactive");
    await member.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(member.getByRole("status")).toHaveText("Acesso atualizado.");
    await staff.reload();
    await expectPath(staff, "/acesso");

    await page.goto(new URL("/configuracoes/seguranca", app).href);
    await page.getByRole("button", { name: "Configurar autenticador" }).click();
    const qr = page.getByRole("img", { name: "Código QR do seu autenticador pessoal" });
    await expect(qr).toBeVisible();
    await expect.poll(() => qr.evaluate((image: HTMLImageElement) => image.naturalWidth > 0)).toBe(true);
    await page.locator(".trama-mfa-enrollment summary").click({ timeout: 10000 });
    const secret = (await page.locator(".trama-mfa-enrollment code").textContent())?.trim();
    if (!secret) throw new Error("The local authenticator did not return a setup key.");
    await page.getByLabel("Código do autenticador").fill(totp(secret));
    await page.getByRole("button", { name: "Ativar autenticação em duas etapas" }).click();
    await expect(page.getByText("Ativa", { exact: true })).toBeVisible();
    await page.context().clearCookies();
    await signIn(page, app, ownerEmail, password);
    await expectPath(page, "/verificar");
    await delay(31000 - Date.now() % 30000);
    await page.getByLabel("Código de segurança").fill(totp(secret));
    await page.getByRole("button", { name: "Verificar", exact: true }).click();
    await expectPath(page, "/dashboard");
    await page.goto(new URL("/configuracoes/auditoria", app).href);
    await expect(page.getByText("Convite aceito", { exact: true })).toBeVisible();
  } finally {
    await staff.close();
  }
});

test("resets a password with a Supabase recovery link", async ({ page }) => {
  const { app, admin } = localServices();
  const email = `recovery-${randomUUID().slice(0, 8)}@example.com`;
  const password = "Trama1!" + randomBytes(18).toString("hex");
  const replacement = "Trama2!" + randomBytes(18).toString("hex");
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(created.error?.code ?? null).toBeNull();

  await page.goto(new URL("/redefinir", app).href);
  await expectPath(page, "/recuperar");
  const recovery = await admin.auth.admin.generateLink({ type: "recovery", email });
  expect(recovery.error?.code ?? null).toBeNull();
  const link = new URL("/auth/confirm", app);
  link.searchParams.set("type", "recovery");
  link.searchParams.set("token_hash", recovery.data.properties!.hashed_token);
  await page.goto(link.href);
  await expectPath(page, "/redefinir");
  await page.locator("input[name=password]").fill(replacement);
  await page.getByLabel("Confirmar senha").fill(replacement);
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expectPath(page, "/entrar");
  await expect(page.getByText("Senha atualizada. Entre com sua nova senha.")).toBeVisible();
  await signIn(page, app, email, password);
  await expect(page.getByText("Confira suas credenciais e a confirmação do seu e-mail.", { exact: true })).toBeVisible();
  await signIn(page, app, email, replacement);
  await expectPath(page, "/onboarding");
});
