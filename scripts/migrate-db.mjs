import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { Client } from "pg"

const connectionString = process.env.DATABASE_ADMIN_URL
if (!connectionString) throw new Error("Defina DATABASE_ADMIN_URL para executar as migrações.")

const allowedFlags = new Set(["--provision-runtime"])
if (process.argv.slice(2).some(argument => !allowedFlags.has(argument))) {
  throw new Error("Opção de migração desconhecida.")
}
const provisionRuntime = process.argv.includes("--provision-runtime")
const runtimePassword = process.env.TRAMA_RUNTIME_PASSWORD
if (provisionRuntime && !/^[A-Za-z0-9_-]{32,128}$/.test(runtimePassword ?? "")) {
  throw new Error("Defina TRAMA_RUNTIME_PASSWORD com uma senha aleatória base64url de 32 a 128 caracteres.")
}

const directory = new URL("../db/migrations/", import.meta.url)
const migrations = (await readdir(directory)).filter(name => /^\d{14}_[a-z0-9_]+\.sql$/.test(name)).sort()
if (migrations.length === 0) throw new Error("Migrações PostgreSQL indisponíveis.")

const client = new Client({ connectionString, connectionTimeoutMillis: 10000 })
await client.connect()

try {
  await client.query("select pg_advisory_lock(1087819904)")
  await client.query(`
    create schema if not exists trama_migrations;
    create table if not exists trama_migrations.applied (
      filename text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    );
    revoke all on schema trama_migrations from public;
  `)

  const { rows } = await client.query("select filename, checksum from trama_migrations.applied")
  const applied = new Map(rows.map(row => [row.filename, row.checksum]))
  for (const name of migrations) {
    const sql = await readFile(new URL(name, directory), "utf8")
    const checksum = createHash("sha256").update(sql).digest("hex")
    const previous = applied.get(name)
    if (previous && previous !== checksum) throw new Error(`A migração aplicada ${name} foi alterada.`)
    if (previous) continue

    await client.query("begin")
    try {
      await client.query(sql)
      await client.query("insert into trama_migrations.applied(filename, checksum) values ($1, $2)", [name, checksum])
      await client.query("commit")
      console.log(`Aplicada ${name}`)
    } catch (error) {
      await client.query("rollback")
      throw new Error(`Falha ao aplicar ${name} (${error.code ?? "sem código"}).`)
    }
  }

  if (provisionRuntime) {
    try {
      const { rows: [statement] } = await client.query(
        "select format('alter role trama_runtime login password %L', $1::text) as sql",
        [runtimePassword],
      )
      await client.query(statement.sql)
    } catch (error) {
      throw new Error(`Falha ao configurar a conexão da aplicação (${error.code ?? "sem código"}).`)
    }
    console.log("Conexão de aplicação habilitada para trama_runtime.")
  }

  console.log(`${migrations.length} migrações conferidas.`)
} finally {
  await client.end()
}
