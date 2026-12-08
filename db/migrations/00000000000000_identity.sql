-- These three NOLOGIN roles scope database access to the application and its workers.
do $$
begin
  if not exists (select from pg_catalog.pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select from pg_catalog.pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select from pg_catalog.pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
  if not exists (select from pg_catalog.pg_roles where rolname = 'trama_runtime') then
    create role trama_runtime nologin;
  end if;
end
$$;

grant authenticated, service_role to trama_runtime with inherit false;
revoke create on schema public from public;
grant usage on schema public to authenticated, service_role, trama_runtime;

-- The server sets this context with SET LOCAL after validating a Better Auth session.
create schema auth;
revoke all on schema auth from public;
grant usage on schema auth to authenticated, service_role;

create function auth.jwt()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(nullif(pg_catalog.current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create function auth.uid()
returns uuid language sql stable set search_path = '' as $$
  select nullif(auth.jwt()->>'sub', '')::uuid
$$;

revoke all on function auth.jwt(), auth.uid() from public;
grant execute on function auth.jwt(), auth.uid() to authenticated, service_role;

-- Better Auth reads these tables as trama_runtime without assuming a data-access role.
create table public.identity_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  email_verified boolean not null default false,
  image text,
  two_factor_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index identity_users_email_case_idx on public.identity_users(lower(email));

create table public.identity_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.identity_users(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null,
  ip_address text,
  user_agent text,
  mfa_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index identity_sessions_user_idx on public.identity_sessions(user_id);

create table public.identity_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.identity_users(id) on delete cascade,
  account_id text not null,
  provider_id text not null,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, account_id)
);
create index identity_accounts_user_idx on public.identity_accounts(user_id);

create table public.identity_verifications (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index identity_verifications_identifier_idx on public.identity_verifications(identifier);

create table public.identity_two_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.identity_users(id) on delete cascade,
  secret text not null,
  backup_codes text not null,
  verified boolean not null default false,
  failed_verification_count integer not null default 0,
  locked_until timestamptz
);
create index identity_two_factors_user_idx on public.identity_two_factors(user_id);

create table public.identity_rate_limits (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  count integer not null,
  last_request bigint not null
);

revoke all on public.identity_users, public.identity_sessions, public.identity_accounts,
  public.identity_verifications, public.identity_two_factors, public.identity_rate_limits
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.identity_users, public.identity_sessions, public.identity_accounts,
  public.identity_verifications, public.identity_two_factors, public.identity_rate_limits
  to trama_runtime;
