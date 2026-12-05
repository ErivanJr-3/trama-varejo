#!/usr/bin/env bash
set -euo pipefail
umask 077

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
helpers="$root/scripts/local-supabase"
state="${TRAMA_SUPABASE_STATE_DIR:-$root/.supabase-slim}"
env_file="${TRAMA_SUPABASE_ENV_FILE:-$root/.env.local}"
api_port="${TRAMA_SUPABASE_PORT:-54321}"
auth_port="${TRAMA_SUPABASE_AUTH_PORT:-55411}"
rest_port="${TRAMA_SUPABASE_REST_PORT:-55412}"
app_origin="${TRAMA_SUPABASE_APP_URL:-http://127.0.0.1:3000}"
command="${1:-up}"

for port in "$api_port" "$auth_port" "$rest_port"; do
  if [[ ! "$port" =~ ^[0-9]{4,5}$ ]] || (( 10#$port > 65535 )); then
    printf 'Informe portas locais válidas.\n' >&2
    exit 2
  fi
done
if [[ ! "$app_origin" =~ ^http://(localhost|127\.0\.0\.1):[0-9]{1,5}$ ]]; then
  printf 'TRAMA_SUPABASE_APP_URL precisa ser uma origem HTTP de loopback.\n' >&2
  exit 2
fi
mkdir -p "$state"
state="$(cd "$state" && pwd)"
stack="trama-local-$(printf '%s' "$state" | openssl dgst -sha256 | awk '{print substr($NF,1,12)}')"
db="$stack-db"
auth="$stack-auth"
rest="$stack-rest"

if [[ ! -f "$state/secrets" ]]; then
  {
    printf 'DB_SECRET=%s\n' "$(openssl rand -hex 20)"
    printf 'API_SECRET=%s\n' "$(openssl rand -hex 20)"
    printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)"
    printf 'DEMO_SECRET=%s\n' "$(openssl rand -hex 24)"
  } > "$state/secrets"
fi
source "$state/secrets"

sql() {
  docker exec -i "$db" psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"
}

wait_for() {
  local attempts=60
  until "$@" >/dev/null 2>&1; do
    if (( --attempts == 0 )); then
      printf 'Um serviço local não respondeu a tempo. Consulte docker ps e os logs locais.\n' >&2
      return 1
    fi
    sleep 1
  done
}

migrate() {
  sql -c 'create schema if not exists trama_local; create table if not exists trama_local.migrations (version text primary key);'
  local file version exists
  for file in "$root"/supabase/migrations/*.sql; do
    [[ -f "$file" ]] || continue
    version="$(basename "$file")"
    [[ "$version" =~ ^[0-9]{14}_[a-zA-Z0-9_-]+\.sql$ ]] || continue
    exists="$(sql -c "select exists (select from trama_local.migrations where version = '$version')")"
    if [[ "$exists" == "f" ]]; then
      {
        printf 'begin;\n'
        cat "$file"
        printf "\ninsert into trama_local.migrations(version) values('%s');\ncommit;\n" "$version"
      } | sql > /dev/null
      printf 'Migration aplicada: %s\n' "$version"
    fi
  done
  sql -c "notify pgrst, 'reload schema';"
}

write_env() {
  local seeded
  seeded="$(sql -c "select exists(select from auth.users where email = 'marina@example.test')")"
  JWT_SECRET="$JWT_SECRET" DEMO_SECRET="$DEMO_SECRET" TRAMA_LOCAL_SEEDED="$seeded" \
    node "$helpers/runtime.mjs" env "$env_file" "$api_port"
}

running_gateway() {
  [[ -s "$state/gateway.pid" ]] &&
    ps -p "$(cat "$state/gateway.pid")" -o args= 2>/dev/null | grep -Fq "$helpers/runtime.mjs gateway $api_port $auth_port $rest_port"
}

case "$command" in
  up)
    node "$helpers/runtime.mjs" check-env "$env_file"
    docker network inspect "$stack" >/dev/null 2>&1 || docker network create "$stack" >/dev/null
    if ! docker container inspect "$db" >/dev/null 2>&1; then
      printf 'POSTGRES_PASSWORD=%s\n' "$DB_SECRET" > "$state/postgres.env"
      docker run -d --name "$db" --network "$stack" --network-alias postgres \
        --volume "$stack-postgres:/var/lib/postgresql/data" --env-file "$state/postgres.env" postgres:17-alpine >/dev/null
    else
      docker start "$db" >/dev/null
    fi
    wait_for docker exec "$db" pg_isready -U postgres -h 127.0.0.1
    sql < "$helpers/bootstrap.sql"
    printf "alter role authenticator login password '%s';\n" "$API_SECRET" | sql
    if ! docker container inspect "$auth" >/dev/null 2>&1; then
      cat > "$state/auth.env" <<ENV
API_EXTERNAL_URL=http://127.0.0.1:$api_port
GOTRUE_API_HOST=0.0.0.0
PORT=9999
GOTRUE_API_PORT=9999
GOTRUE_DB_DRIVER=postgres
GOTRUE_DB_DATABASE_URL=postgres://postgres:$DB_SECRET@postgres:5432/postgres?sslmode=disable
GOTRUE_DB_NAMESPACE=auth
GOTRUE_SITE_URL=$app_origin
GOTRUE_URI_ALLOW_LIST=$app_origin/**
GOTRUE_DISABLE_SIGNUP=false
GOTRUE_EXTERNAL_EMAIL_ENABLED=true
GOTRUE_MAILER_AUTOCONFIRM=true
GOTRUE_JWT_ADMIN_ROLES=service_role
GOTRUE_JWT_AUD=authenticated
GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated
GOTRUE_JWT_EXP=3600
GOTRUE_JWT_SECRET=$JWT_SECRET
GOTRUE_MFA_TOTP_ENROLL_ENABLED=true
GOTRUE_MFA_TOTP_VERIFY_ENABLED=true
ENV
      docker run -d --name "$auth" --network "$stack" -p "127.0.0.1:$auth_port:9999" \
        --env-file "$state/auth.env" public.ecr.aws/supabase/gotrue:v2.188.1 >/dev/null
    else
      docker start "$auth" >/dev/null
    fi
    wait_for curl -fsS "http://127.0.0.1:$auth_port/health"
    sql < "$helpers/auth-helpers.sql"
    migrate
    if ! docker container inspect "$rest" >/dev/null 2>&1; then
      cat > "$state/rest.env" <<ENV
PGRST_DB_URI=postgres://authenticator:$API_SECRET@postgres:5432/postgres?sslmode=disable
PGRST_DB_SCHEMAS=public
PGRST_DB_ANON_ROLE=anon
PGRST_JWT_SECRET=$JWT_SECRET
PGRST_DB_EXTRA_SEARCH_PATH=public,extensions
PGRST_DB_MAX_ROWS=1000
PGRST_SERVER_PORT=3000
ENV
      docker run -d --name "$rest" --network "$stack" -p "127.0.0.1:$rest_port:3000" \
        --env-file "$state/rest.env" public.ecr.aws/supabase/postgrest:v14.10 >/dev/null
    else
      docker start "$rest" >/dev/null
    fi
    if ! running_gateway; then
      nohup node "$helpers/runtime.mjs" gateway "$api_port" "$auth_port" "$rest_port" > "$state/gateway.log" 2>&1 < /dev/null &
      printf '%s\n' "$!" > "$state/gateway.pid"
    fi
    wait_for curl -fsS "http://127.0.0.1:$api_port/auth/v1/health"
    if ! running_gateway; then
      printf 'A porta da API já pode estar em uso. Consulte %s/gateway.log.\n' "$state" >&2
      exit 1
    fi
    write_env
    printf 'Supabase local disponível em http://127.0.0.1:%s. Configuração da aplicação em %s.\n' "$api_port" "$env_file"
    ;;
  migrate)
    migrate
    ;;
  seed)
    node "$helpers/runtime.mjs" check-env "$env_file"
    if [[ "$(sql -c "select exists(select from auth.users where email = 'marina@example.test')")" == "f" ]]; then
      {
        printf 'begin;\n'
        cat "$root/supabase/seed.sql"
        printf "\nupdate auth.users set encrypted_password = extensions.crypt('%s', extensions.gen_salt('bf',10)) where email = 'marina@example.test';\ncommit;\n" "$DEMO_SECRET"
      } | sql > /dev/null
    fi
    write_env
    printf 'Demonstração sintética habilitada. Abra /entrar e selecione Explorar demonstração.\n'
    ;;
  stop)
    if running_gateway; then kill "$(cat "$state/gateway.pid")"; fi
    docker stop "$rest" "$auth" "$db" >/dev/null
    printf 'Serviços locais parados. Os dados permanecem no volume Docker.\n'
    ;;
  *)
    printf 'Uso: bash scripts/local-supabase.sh [up|migrate|seed|stop]\n' >&2
    exit 2
    ;;
esac
