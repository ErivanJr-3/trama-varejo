import "server-only"
import { Pool } from "pg"

let pool: Pool | undefined

export function getDatabasePool() {
  if (pool) return pool
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error("O banco de dados da Trama está indisponível.")
  if (decodeURIComponent(new URL(connectionString).username) !== "trama_runtime") {
    throw new Error("Configure DATABASE_URL com a role trama_runtime.")
  }
  pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 5000,
    allowExitOnIdle: true,
  })
  pool.on("error", () => console.error("Conexão PostgreSQL ociosa encerrada."))
  return pool
}
