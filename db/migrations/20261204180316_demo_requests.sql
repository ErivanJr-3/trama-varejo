create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and length(email) between 3 and 254),
  store_name text not null check (length(btrim(store_name)) between 2 and 120),
  fingerprint text check (fingerprint ~ '^[a-f0-9]{64}$'),
  requested_at timestamptz not null default now(),
  consent_version text not null default 'demonstracao-v1'
);

create index demo_requests_rate_idx on public.demo_requests (fingerprint, requested_at)
  where fingerprint is not null;
create index demo_requests_requested_at_idx on public.demo_requests (requested_at);

alter table public.demo_requests enable row level security;
revoke all on table public.demo_requests from public, anon, authenticated;
grant select, insert, update on table public.demo_requests to service_role;
create policy demo_requests_worker on public.demo_requests
  for all to service_role using (true) with check (true);

create function public.register_demo_request(p_email text, p_store_name text, p_fingerprint text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('trama:demo_requests', 0));

  if exists (select 1 from public.demo_requests where email = lower(btrim(p_email))) then
    return true;
  end if;

  if (
    select count(*) from public.demo_requests
    where fingerprint = p_fingerprint and requested_at > now() - interval '1 hour'
  ) >= 8 or (
    select count(*) from public.demo_requests where requested_at > now() - interval '1 day'
  ) >= 500 then
    return false;
  end if;

  update public.demo_requests
  set fingerprint = null
  where fingerprint is not null and requested_at < now() - interval '2 days';

  insert into public.demo_requests(email, store_name, fingerprint)
  values (lower(btrim(p_email)), btrim(p_store_name), p_fingerprint);
  return true;
end;
$$;

revoke all on function public.register_demo_request(text, text, text) from public, anon, authenticated;
grant execute on function public.register_demo_request(text, text, text) to service_role;
