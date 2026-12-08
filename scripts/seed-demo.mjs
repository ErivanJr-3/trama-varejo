import { readFile } from "node:fs/promises"
import { hashPassword } from "better-auth/crypto"
import { Client } from "pg"

const url = process.env.DATABASE_ADMIN_URL && new URL(process.env.DATABASE_ADMIN_URL)
if (!url || process.env.VERCEL || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
  throw new Error("Os dados sintéticos exigem um banco local de teste.")
}
const email = process.env.TRAMA_DEMO_EMAIL
const password = process.env.TRAMA_DEMO_PASSWORD
if (email !== "marina@example.test" || !password || password.length < 12) {
  throw new Error("Defina TRAMA_DEMO_EMAIL como marina@example.test e uma senha local aleatória.")
}

const sql = await readFile(new URL("../db/seed.sql", import.meta.url), "utf8")
const hashed = await hashPassword(password)
const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 })
await client.connect()
try {
  await client.query("begin")
  await client.query("set local trama.development_seed = 'on'")
  await client.query(sql)
  await client.query(`
    insert into public.identity_accounts (id, user_id, account_id, provider_id, password)
    select gen_random_uuid(), id, id::text, 'credential', $2
    from public.identity_users where email = $1
    on conflict (provider_id, account_id) do update set password = excluded.password, updated_at = now()
  `, [email, hashed])
  await client.query("commit")
  console.log("Loja sintética disponível para demonstração local.")
} catch (error) {
  await client.query("rollback")
  throw new Error(`Falha ao preparar a demonstração local (${error.code ?? "sem código"}).`)
} finally {
  await client.end()
}
