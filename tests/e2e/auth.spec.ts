import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "@playwright/test";
import { createAccount, expectPath, followMailLink, localServices, signIn } from "./mail-auth";

test.skip(process.env.AUTH_E2E !== "1", "Requer banco e servidor SMTP locais.");
test.use({ trace: "off", screenshot: "off", video: "off" });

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

test("enrolls and verifies MFA, then enforces the invited role and membership status", async ({ page, browser }) => {
  test.setTimeout(120000);
  const services = localServices();
  const { app } = services;
  const id = randomUUID().slice(0, 8);
  const ownerEmail = `owner-${id}@example.com`;
  const staffEmail = `staff-${id}@example.com`;
  const password = "Trama1!" + randomBytes(18).toString("hex");
  const staff = await browser.newPage();
  try {
    await page.goto(new URL("/configuracoes/equipe", app).href);
    await expectPath(page, "/entrar");
    await createAccount(page, services, ownerEmail, password);
    await page.getByLabel("Nome da loja").fill("Loja identidade QA " + id);
    await page.getByRole("button", { name: "Criar loja" }).click();
    await expectPath(page, "/dashboard");

    await page.goto(new URL("/configuracoes/equipe", app).href);
    await page.locator("input[name=email]").fill(staffEmail);
    await page.getByRole("button", { name: "Gerar convite" }).click();
    const invitation = new URL(await page.getByLabel("Link do convite").inputValue());
    await staff.goto(new URL(invitation.pathname + invitation.search, app).href);
    const signUp = await staff.getByRole("link", { name: "Criar conta" }).getAttribute("href");
    if (!signUp) throw new Error("The team invitation did not provide a signup route.");
    await createAccount(staff, services, staffEmail, password, signUp);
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
    await page.getByLabel("Senha atual").fill(password);
    await page.getByRole("button", { name: "Configurar autenticador" }).click();
    const qr = page.getByRole("img", { name: "Código QR do seu autenticador pessoal" });
    await expect(qr).toBeVisible();
    await expect.poll(() => qr.evaluate((image: HTMLImageElement) => image.naturalWidth > 0)).toBe(true);
    const manualSetup = page.locator(".trama-mfa-enrollment details")
      .filter({ hasText: "Usar chave de configuração manual" });
    await manualSetup.locator("summary").click({ timeout: 10000 });
    const secret = (await manualSetup.locator("code").textContent())?.trim();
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

test("resets a password using the recovery email", async ({ page }) => {
  test.setTimeout(75_000);
  const services = localServices();
  const { app } = services;
  const email = `recovery-${randomUUID().slice(0, 8)}@example.com`;
  const password = "Trama1!" + randomBytes(18).toString("hex");
  const replacement = "Trama2!" + randomBytes(18).toString("hex");
  await createAccount(page, services, email, password);
  await page.context().clearCookies();
  await page.goto(new URL("/redefinir", app).href);
  await expectPath(page, "/recuperar");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await followMailLink(page, services, email, /^\/api\/auth\/reset-password\/[^/]+$/);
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
