import { readdir, readFile } from "node:fs/promises"
import { Client } from "pg"

const url = process.env.DATABASE_ADMIN_URL && new URL(process.env.DATABASE_ADMIN_URL)
if (!url || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
  throw new Error("Os testes SQL precisam de DATABASE_ADMIN_URL de um PostgreSQL local de teste.")
}

const directory = new URL("../db/tests/", import.meta.url)
const tests = (await readdir(directory)).filter(name => name.endsWith("_test.sql")).sort()
if (!tests.length) throw new Error("Testes SQL indisponíveis.")

const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 })
await client.connect()

let total = 0
let failed = false
try {
  for (const suite of tests) {
    const sql = await readFile(new URL(suite, directory), "utf8")
    try {
      const result = await client.query(sql)
      const lines = [result].flat().flatMap(query => query.rows.flatMap(row => Object.values(row)))
        .filter(line => typeof line === "string")
      const plan = lines.find(line => /^1\.\.\d+$/.test(line))
      const count = lines.filter(line => /^(?:not )?ok \d+\b/.test(line)).length
      console.log(`${suite} | ${count} verificações`)
      if (!plan || count !== Number(plan.slice(3)) || lines.some(line => /^(?:not ok|# Looks like)\b/.test(line))) {
        console.error(lines.join("\n"))
        failed = true
      }
      total += count
    } catch (error) {
      await client.query("rollback")
      console.error(`${suite} falhou (${error.code ?? "sem código"}).`)
      failed = true
    }
  }
} finally {
  await client.end()
}
console.log(`${total} verificações SQL executadas.`)
if (failed) process.exitCode = 1
