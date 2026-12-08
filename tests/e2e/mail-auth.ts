import { existsSync } from "node:fs"
import { loadEnvFile } from "node:process"
import { expect, type Page } from "@playwright/test"
import { z } from "zod"

const loopbackHosts = ["127.0.0.1", "localhost", "::1", "[::1]"]
const mailboxResults = z.object({
  messages: z.array(z.object({ ID: z.string(), To: z.array(z.object({ Address: z.string() })) })),
})
const mailMessage = z.object({ Text: z.string() })

function localUrl(value: string, protocols: string[]) {
  const url = new URL(value)
  if (!loopbackHosts.includes(url.hostname) || !protocols.includes(url.protocol)) {
    throw new Error("Execute os testes com gravação exclusivamente em serviços locais.")
  }
  return url
}

export function localServices() {
  if (existsSync(".env.local")) loadEnvFile(".env.local")
  if (!process.env.DATABASE_URL || !loopbackHosts.includes(process.env.SMTP_HOST ?? "")) {
    throw new Error("Configure PostgreSQL local e SMTP local para os testes de autenticação.")
  }
  localUrl(process.env.DATABASE_URL, ["postgres:", "postgresql:"])
  const app = localUrl(process.env.PLAYWRIGHT_BASE_URL ?? process.env.APP_URL ?? "http://127.0.0.1:3000", ["http:", "https:"])
  const mailbox = localUrl(process.env.MAILPIT_URL ?? "http://127.0.0.1:8025", ["http:"])
  return { app, mailbox }
}

type LocalServices = ReturnType<typeof localServices>

export async function expectPath(page: Page, path: string) {
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 20_000 }).toBe(path)
}

export async function signIn(page: Page, app: URL, email: string, password: string, invite: string | null = null) {
  const url = new URL("/entrar", app)
  if (invite) url.searchParams.set("convite", invite)
  await page.goto(url.href)
  await page.getByLabel("E-mail", { exact: true }).fill(email)
  await page.getByLabel("Senha", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Entrar", exact: true }).click()
}

export async function followMailLink(page: Page, services: LocalServices, email: string, path: RegExp) {
  let link: URL | undefined
  await expect.poll(async () => {
    const search = new URL("/api/v1/search", services.mailbox)
    search.searchParams.set("query", `to:${email}`)
    const response = await fetch(search, { signal: AbortSignal.timeout(3_000) })
    if (!response.ok) throw new Error("A consulta ao Mailpit falhou.")
    const { messages } = mailboxResults.parse(await response.json())
    for (const message of messages) {
      if (!message.To.some(recipient => recipient.Address.toLowerCase() === email)) continue
      const detail = await fetch(new URL(`/api/v1/message/${encodeURIComponent(message.ID)}`, services.mailbox), {
        signal: AbortSignal.timeout(3_000),
      })
      if (!detail.ok) throw new Error("O Mailpit não retornou a mensagem de teste.")
      const { Text } = mailMessage.parse(await detail.json())
      for (const match of Text.matchAll(/https?:\/\/[^\s<>]+/g)) {
        const candidate = new URL(match[0])
        if (!path.test(candidate.pathname)) continue
        if (candidate.origin !== services.app.origin) throw new Error("O e-mail aponta para uma origem diferente da aplicação de teste.")
        link = candidate
        return true
      }
    }
    return false
  }, { message: "O link esperado deve chegar ao Mailpit", timeout: 20_000 }).toBe(true)

  if (!link) throw new Error("Link de teste indisponível.")
  await page.goto(link.href).catch(() => { throw new Error("Falha ao abrir o link recebido pelo Mailpit.") })
}

export async function createAccount(page: Page, services: LocalServices, email: string, password: string, signupPath = "/cadastro") {
  const signup = new URL(signupPath, services.app)
  if (signup.origin !== services.app.origin) throw new Error("O cadastro deve abrir na aplicação local de teste.")
  const invitation = signup.searchParams.get("convite")
  await page.goto(signup.href)
  await page.getByLabel("Seu nome").fill("Pessoa de teste")
  await page.getByLabel("E-mail").fill(email)
  await page.locator("input[name=password]").fill(password)
  await page.getByLabel("Confirmar senha").fill(password)
  await page.getByRole("button", { name: "Criar conta" }).click()
  await followMailLink(page, services, email, /^\/api\/auth\/verify-email$/)
  await expectPath(page, "/entrar")
  await signIn(page, services.app, email, password, invitation)
  await expectPath(page, invitation ? "/convite" : "/onboarding")
}
