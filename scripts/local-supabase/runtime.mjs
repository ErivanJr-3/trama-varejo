import { createHmac } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";

const managedKeys = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "TRAMA_DEMO_EMAIL",
  "TRAMA_DEMO_PASSWORD",
];
const marker = "# Supabase local gerenciado por scripts/local-supabase.sh";
const [command, ...args] = process.argv.slice(2);

function readEnv(file) {
  const lines = existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : [];
  const managed = (line) => managedKeys.includes(line.trim().split("=", 1)[0]);
  if (lines.some(managed) && !lines.includes(marker)) {
    throw new Error("O arquivo de ambiente já tem um Supabase configurado. Selecione TRAMA_SUPABASE_ENV_FILE.");
  }
  return lines.filter((line) => line && line !== marker && !managed(line));
}

function jwt(role) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const iat = Math.floor(Date.now() / 1000);
  const content = [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({ role, iss: "supabase", iat, exp: iat + 30 * 86400 }),
  ].join(".");
  return content + "." + createHmac("sha256", process.env.JWT_SECRET).update(content).digest("base64url");
}

function writeEnv(file, port) {
  const lines = readEnv(file);
  const next = {
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + port,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt("anon"),
    SUPABASE_SECRET_KEY: jwt("service_role"),
  };
  if (process.env.TRAMA_LOCAL_SEEDED === "t") {
    next.TRAMA_DEMO_EMAIL = "marina@example.test";
    next.TRAMA_DEMO_PASSWORD = process.env.DEMO_SECRET;
  }
  lines.push(marker, ...Object.entries(next).map(([key, value]) => key + "=" + value));
  writeFileSync(file, lines.join("\n") + "\n", { mode: 0o600 });
}

function serveGateway(api, authPort, restPort) {
  const server = http.createServer((request, response) => {
    const path = request.url ?? "";
    const route = path.match(/^\/(auth|rest)\/v1\//);
    if (!route) {
      response.writeHead(404).end();
      return;
    }
    const upstream = http.request({
      hostname: "127.0.0.1",
      port: route[1] === "auth" ? Number(authPort) : Number(restPort),
      method: request.method,
      path: path.slice(route[0].length - 1),
      headers: { ...request.headers, "x-forwarded-host": request.headers.host, "x-forwarded-proto": "http" },
    }, (result) => {
      response.writeHead(result.statusCode ?? 502, result.headers);
      result.pipe(response);
    });
    upstream.on("error", () => response.writeHead(502).end());
    request.on("aborted", () => upstream.destroy());
    request.pipe(upstream);
  });
  server.listen(Number(api), "127.0.0.1");
}

if (command === "check-env") readEnv(args[0]);
else if (command === "env") writeEnv(...args);
else if (command === "gateway") serveGateway(...args);
