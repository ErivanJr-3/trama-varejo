create table public.integration_settings (
  organization_id uuid not null references public.organizations(id) on delete restrict,
  provider text not null check (provider in ('asaas', 'whatsapp')),
  environment text not null,
  account_id text not null,
  configuration jsonb not null default '{}',
  enabled boolean not null default false,
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, provider),
  unique (provider, environment, account_id),
  check ((provider = 'asaas' and environment in ('sandbox','production')) or (provider = 'whatsapp' and environment = 'cloud'))
);

create table public.integration_credentials (
  organization_id uuid not null,
  provider text not null,
  encrypted_data text not null,
  primary key (organization_id, provider),
  foreign key (organization_id, provider) references public.integration_settings on delete restrict
);

create table public.asaas_customers (
  organization_id uuid not null,
  customer_id uuid not null,
  remote_customer_id text,
  submission_started_at timestamptz,
  primary key (organization_id, customer_id),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id) on delete restrict
);

create table public.bank_slips (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  receivable_id uuid not null,
  remote_payment_id text,
  remote_customer_id text,
  issue_state text not null default 'queued' check (issue_state in ('queued','submitting','issued','attention','rejected','cancelled')),
  remote_status text,
  invoice_url text,
  pdf_url text,
  identification_field text,
  remote_installment_id text,
  value_cents bigint check (value_cents > 0),
  net_value_cents bigint,
  due_date date,
  paid_at timestamptz,
  available_at timestamptz,
  registration_cancelled boolean not null default false,
  error_code text,
  created_at timestamptz not null default now(),
  synced_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, receivable_id),
  unique (organization_id, remote_payment_id),
  foreign key (organization_id, receivable_id) references public.receivables(organization_id, id) on delete restrict
);

create table public.webhook_events (
  organization_id uuid not null references public.organizations(id) on delete restrict,
  provider text not null check (provider in ('asaas','whatsapp')),
  external_id text not null,
  event_type text not null,
  data jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  primary key (organization_id, provider, external_id)
);

create table public.automation_rules (
  organization_id uuid not null references public.organizations(id) on delete restrict,
  step text not null check (step in ('issued','before_3','before_1','due','after_3','after_7','paid')),
  template_name text not null check (template_name ~ '^[a-z0-9_]{1,128}$'),
  language_code text not null default 'pt_BR' check (language_code ~ '^[a-z]{2}(_[A-Z]{2})?$'),
  enabled boolean not null default false,
  primary key (organization_id, step)
);

create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  bank_slip_id uuid not null,
  step text not null check (step in ('issued','before_3','before_1','due','after_3','after_7','paid')),
  status text not null default 'scheduled' check (status in ('scheduled','sending','sent','delivered','read','failed','cancelled','attention')),
  remote_message_id text,
  scheduled_at timestamptz not null,
  sent_at timestamptz,
  error_code text,
  updated_at timestamptz not null default now(),
  unique (organization_id, bank_slip_id, step),
  unique (organization_id, remote_message_id),
  foreign key (organization_id, bank_slip_id) references public.bank_slips(organization_id, id) on delete restrict
);

create table public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  kind text not null check (kind in ('issue_boleto','sync_boleto','send_whatsapp','webhook_asaas','webhook_whatsapp')),
  target text not null,
  deduplication_key text not null,
  state text not null default 'pending' check (state in ('pending','running','done','dead','cancelled')),
  run_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  claim_id uuid,
  lease_until timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  unique (organization_id, deduplication_key)
);

create index jobs_due on public.background_jobs (run_at, id) where state = 'pending';
create index jobs_lease on public.background_jobs (lease_until, id) where state = 'running';
create index whatsapp_history on public.whatsapp_messages (organization_id, scheduled_at desc);
create index whatsapp_slip on public.whatsapp_messages (organization_id, bank_slip_id, status);
create index webhook_history on public.webhook_events (organization_id, provider, received_at desc);
create index asaas_active_slips on public.bank_slips (organization_id, synced_at) where issue_state = 'issued';

alter table public.integration_settings enable row level security;
alter table public.integration_credentials enable row level security;
alter table public.asaas_customers enable row level security;
alter table public.bank_slips enable row level security;
alter table public.webhook_events enable row level security;
alter table public.automation_rules enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.background_jobs enable row level security;

revoke all on public.integration_settings, public.integration_credentials, public.asaas_customers,
  public.bank_slips, public.webhook_events, public.automation_rules, public.whatsapp_messages, public.background_jobs
  from public, anon, authenticated;

grant select on public.integration_settings, public.bank_slips, public.automation_rules,
  public.whatsapp_messages, public.background_jobs, public.webhook_events to authenticated;
grant select, insert, update on public.integration_settings, public.integration_credentials, public.asaas_customers,
  public.bank_slips, public.webhook_events, public.automation_rules, public.whatsapp_messages, public.background_jobs to service_role;

create policy integration_settings_worker on public.integration_settings
  for all to service_role using (true) with check (true);
create policy integration_credentials_worker on public.integration_credentials
  for all to service_role using (true) with check (true);
create policy asaas_customers_worker on public.asaas_customers
  for all to service_role using (true) with check (true);
create policy bank_slips_worker on public.bank_slips
  for all to service_role using (true) with check (true);
create policy webhook_events_worker on public.webhook_events
  for all to service_role using (true) with check (true);
create policy automation_rules_worker on public.automation_rules
  for all to service_role using (true) with check (true);
create policy whatsapp_messages_worker on public.whatsapp_messages
  for all to service_role using (true) with check (true);
create policy background_jobs_worker on public.background_jobs
  for all to service_role using (true) with check (true);

create policy integrations_read on public.integration_settings for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner','finance']));
create policy bank_slips_read on public.bank_slips for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner','manager','finance']));
create policy automation_rules_read on public.automation_rules for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner','finance']));
create policy whatsapp_messages_read on public.whatsapp_messages for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner','finance']));
create policy integration_jobs_read on public.background_jobs for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner','finance']));
create policy webhook_events_read on public.webhook_events for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner']));

create function app_private.integration_actor_has_role(
  p_organization_id uuid, p_actor_id uuid, p_roles text[]
) returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m join public.organizations o on o.id = m.organization_id
    where m.organization_id = p_organization_id and m.user_id = p_actor_id and m.status = 'active'
      and o.status = 'active' and m.role = any(p_roles)
  );
$$;
revoke all on function app_private.integration_actor_has_role(uuid,uuid,text[]) from public, anon, authenticated;
grant execute on function app_private.integration_actor_has_role(uuid,uuid,text[]) to service_role;

create function public.save_integration(
  p_organization_id uuid, p_provider text, p_environment text, p_account_id text,
  p_configuration jsonb, p_encrypted_data text, p_actor_id uuid
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if not app_private.integration_actor_has_role(p_organization_id, p_actor_id, array['owner']) then
    raise exception 'Permissão para configurar integração indisponível';
  end if;
  insert into public.integration_settings as current_settings
    (organization_id, provider, environment, account_id, configuration, enabled)
  values (p_organization_id, p_provider, p_environment, p_account_id, p_configuration, true)
  on conflict (organization_id, provider) do update set
    configuration = excluded.configuration, enabled = true, updated_at = now(), verified_at = now()
  where current_settings.environment = excluded.environment and current_settings.account_id = excluded.account_id;
  if not found then
    raise exception 'A integração já está vinculada a outra conta ou ambiente';
  end if;
  insert into public.integration_credentials (organization_id, provider, encrypted_data)
  values (p_organization_id, p_provider, p_encrypted_data)
  on conflict (organization_id, provider) do update set encrypted_data = excluded.encrypted_data;
  insert into public.audit_logs (organization_id,user_id,action,entity_type,details)
  values (p_organization_id,p_actor_id,'integracao.credencial_atualizada','integration',
    jsonb_build_object('provider', p_provider, 'environment', p_environment));
end;
$$;

create function public.enqueue_boleto(p_organization_id uuid, p_receivable_id uuid, p_actor_id uuid) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_receivable public.receivables%rowtype;
  v_slip_id uuid;
begin
  if not app_private.integration_actor_has_role(p_organization_id, p_actor_id, array['owner','finance']) then
    raise exception 'Permissão para emitir boleto indisponível';
  end if;
  select * into v_receivable from public.receivables
    where organization_id = p_organization_id and id = p_receivable_id for update;
  if not found or v_receivable.status <> 'pending' or v_receivable.payment_method <> 'boleto'
    or v_receivable.customer_id is null or v_receivable.due_date < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Conta a receber indisponível para emissão de boleto';
  end if;
  if not exists (select 1 from public.integration_settings where organization_id = p_organization_id and provider = 'asaas' and enabled) then
    raise exception 'Integração Asaas desativada';
  end if;
  insert into public.bank_slips (organization_id, receivable_id, value_cents, due_date)
  values (p_organization_id, p_receivable_id, v_receivable.amount_cents, v_receivable.due_date)
  on conflict (organization_id, receivable_id) do nothing returning id into v_slip_id;
  if v_slip_id is null then
    select id into v_slip_id from public.bank_slips where organization_id = p_organization_id and receivable_id = p_receivable_id;
  end if;
  insert into public.background_jobs (organization_id, kind, target, deduplication_key)
  values (p_organization_id, 'issue_boleto', v_slip_id::text, 'issue:' || v_slip_id::text)
  on conflict (organization_id, deduplication_key) do nothing;
  if found then
    insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id)
    values (p_organization_id,p_actor_id,'boleto.emissao_agendada','bank_slip',v_slip_id);
  end if;
  return v_slip_id;
end;
$$;

create function public.ingest_integration_event(
  p_organization_id uuid, p_provider text, p_external_id text, p_event_type text, p_data jsonb
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.webhook_events (organization_id, provider, external_id, event_type, data)
  values (p_organization_id, p_provider, p_external_id, p_event_type, p_data)
  on conflict do nothing;
  if found then
    insert into public.background_jobs (organization_id, kind, target, deduplication_key)
    values (p_organization_id, 'webhook_' || p_provider, p_external_id, 'webhook:' || p_provider || ':' || p_external_id)
    on conflict (organization_id, deduplication_key) do nothing;
  end if;
end;
$$;

create function public.claim_integration_jobs(p_limit integer) returns setof public.background_jobs
language sql security invoker set search_path = ''
as $$
  with expired as (
    update public.background_jobs set state = 'dead', claim_id = null, lease_until = null,
      error_code = 'lease_exhausted'
    where state = 'running' and lease_until < now() and attempts >= 8
    returning id
  ), picked as (
    select id from public.background_jobs
    where attempts < 8 and ((state = 'pending' and run_at <= now()) or (state = 'running' and lease_until < now()))
    order by run_at, id
    limit greatest(1, least(p_limit, 6))
    for update skip locked
  )
  update public.background_jobs j set state = 'running', lease_until = now() + interval '2 minutes',
    claim_id = gen_random_uuid(), attempts = j.attempts + 1
  from picked where j.id = picked.id
  returning j.*;
$$;

create function public.plan_whatsapp_messages(p_organization_id uuid, p_slip_id uuid)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_slip public.bank_slips%rowtype;
  v_eligibility record;
begin
  select * into v_slip from public.bank_slips
    where organization_id = p_organization_id and id = p_slip_id;
  if not found or v_slip.issue_state <> 'issued' or not exists (
    select 1 from public.integration_settings where organization_id = p_organization_id and provider = 'whatsapp' and enabled
  ) then return; end if;
  select r.status, c.status customer_status, c.contact_consent, c.whatsapp
  into v_eligibility
  from public.receivables r join public.customers c
    on c.organization_id = r.organization_id and c.id = r.customer_id
  where r.organization_id = p_organization_id and r.id = v_slip.receivable_id;
  if not found or not v_eligibility.contact_consent or v_eligibility.customer_status <> 'active'
    or v_eligibility.whatsapp is null then return; end if;
  with eligible as (
    select step, case step
      when 'issued' then now()
      when 'before_3' then (v_slip.due_date - 3 + time '10:00') at time zone 'America/Sao_Paulo'
      when 'before_1' then (v_slip.due_date - 1 + time '10:00') at time zone 'America/Sao_Paulo'
      when 'due' then (v_slip.due_date + time '10:00') at time zone 'America/Sao_Paulo'
      when 'after_3' then (v_slip.due_date + 3 + time '10:00') at time zone 'America/Sao_Paulo'
      when 'after_7' then (v_slip.due_date + 7 + time '10:00') at time zone 'America/Sao_Paulo'
      when 'paid' then now()
    end as send_at
    from public.automation_rules
    where organization_id = p_organization_id and enabled and (
      (step = 'paid' and v_eligibility.status in ('confirmed','received')) or
      (step <> 'paid' and v_eligibility.status = 'pending' and not v_slip.registration_cancelled
        and v_slip.remote_status in ('PENDING','OVERDUE'))
    )
  ), messages as (
    insert into public.whatsapp_messages (organization_id, bank_slip_id, step, scheduled_at)
    select p_organization_id, p_slip_id, step, send_at from eligible where send_at >= now()
    on conflict (organization_id, bank_slip_id, step) do nothing returning id, scheduled_at
  )
  insert into public.background_jobs (organization_id, kind, target, deduplication_key, run_at)
  select p_organization_id, 'send_whatsapp', id::text, 'whatsapp:' || id::text, scheduled_at from messages;
end;
$$;

create function public.apply_boleto_snapshot(
  p_organization_id uuid, p_slip_id uuid, p_supplier_id text, p_customer_id text,
  p_status text, p_deleted boolean, p_value_cents bigint, p_net_value_cents bigint,
  p_due_date date, p_paid_at timestamptz, p_available_at timestamptz, p_invoice_url text,
  p_pdf_url text, p_line text, p_installment text, p_captured_at timestamptz, p_registration_cancelled boolean
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_slip public.bank_slips%rowtype;
  v_receivable_status text;
begin
  select * into v_slip from public.bank_slips where organization_id = p_organization_id and id = p_slip_id for update;
  if not found then raise exception 'Boleto não localizado'; end if;
  if (v_slip.remote_payment_id is not null and v_slip.remote_payment_id <> p_supplier_id)
    or (v_slip.remote_customer_id is not null and v_slip.remote_customer_id <> p_customer_id) then
    raise exception 'Referência externa não corresponde ao boleto';
  end if;
  if v_slip.synced_at is not null and v_slip.synced_at >= p_captured_at then return; end if;
  v_receivable_status := case
    when p_status = 'REFUNDED' then 'refunded'
    when p_deleted then 'cancelled'
    when p_status = 'CONFIRMED' then 'confirmed'
    when p_status = 'RECEIVED' then 'received'
    when p_status = 'RECEIVED_IN_CASH' then 'confirmed'
    when p_status in ('PENDING','OVERDUE') then 'pending'
    else null
  end;
  update public.bank_slips set
    issue_state = 'issued', remote_payment_id = p_supplier_id, remote_customer_id = p_customer_id,
    remote_status = case when p_deleted then 'DELETED' else p_status end, value_cents = p_value_cents,
    net_value_cents = p_net_value_cents, due_date = p_due_date, paid_at = p_paid_at, available_at = p_available_at,
    invoice_url = p_invoice_url, pdf_url = p_pdf_url,
    identification_field = coalesce(p_line, identification_field), remote_installment_id = p_installment,
    synced_at = p_captured_at, error_code = null,
    registration_cancelled = registration_cancelled or p_registration_cancelled
  where organization_id = p_organization_id and id = p_slip_id;
  if v_receivable_status is not null then
    update public.receivables set status = v_receivable_status,
      paid_at = case when v_receivable_status in ('confirmed','received') then coalesce(p_paid_at, paid_at, p_captured_at) else null end,
      due_date = p_due_date, net_amount_cents = p_net_value_cents, available_at = p_available_at
    where organization_id = p_organization_id and id = v_slip.receivable_id
      and (status not in ('cancelled','refunded') or status = v_receivable_status)
      and (status not in ('confirmed','received') or v_receivable_status in ('confirmed','received','refunded'))
      and (status <> 'received' or v_receivable_status <> 'confirmed');
  end if;
  if v_slip.remote_status is distinct from (case when p_deleted then 'DELETED' else p_status end) then
    insert into public.audit_logs (organization_id, action, entity_type, entity_id, details)
    values (p_organization_id, 'boleto.sincronizado', 'bank_slip', p_slip_id,
      jsonb_build_object('from', v_slip.remote_status, 'to', case when p_deleted then 'DELETED' else p_status end));
  end if;
  if p_deleted or p_registration_cancelled or p_status not in ('PENDING','OVERDUE') then
    update public.whatsapp_messages set status = 'cancelled', updated_at = now()
    where organization_id = p_organization_id and bank_slip_id = p_slip_id and status = 'scheduled' and step <> 'paid';
    update public.background_jobs set state = 'cancelled'
    where organization_id = p_organization_id and kind = 'send_whatsapp' and state = 'pending' and target in (
      select id::text from public.whatsapp_messages where organization_id = p_organization_id and bank_slip_id = p_slip_id and status = 'cancelled'
    );
  end if;
  perform public.plan_whatsapp_messages(p_organization_id, p_slip_id);
end;
$$;

revoke all on function public.save_integration(uuid,text,text,text,jsonb,text,uuid),
  public.enqueue_boleto(uuid,uuid,uuid), public.ingest_integration_event(uuid,text,text,text,jsonb),
  public.claim_integration_jobs(integer), public.plan_whatsapp_messages(uuid,uuid),
  public.apply_boleto_snapshot(uuid,uuid,text,text,text,boolean,bigint,bigint,date,timestamptz,timestamptz,text,text,text,text,timestamptz,boolean)
  from public, anon, authenticated;
grant execute on function public.save_integration(uuid,text,text,text,jsonb,text,uuid),
  public.enqueue_boleto(uuid,uuid,uuid), public.ingest_integration_event(uuid,text,text,text,jsonb),
  public.claim_integration_jobs(integer), public.plan_whatsapp_messages(uuid,uuid),
  public.apply_boleto_snapshot(uuid,uuid,text,text,text,boolean,bigint,bigint,date,timestamptz,timestamptz,text,text,text,text,timestamptz,boolean)
  to service_role;

create function public.reserve_boleto_submission(p_organization_id uuid, p_slip_id uuid, p_remote_customer text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_receivable public.receivables%rowtype;
begin
  perform 1 from public.integration_settings s
  join public.organizations o on o.id = s.organization_id and o.status = 'active'
  where s.organization_id = p_organization_id and s.provider = 'asaas' and s.enabled
  for share of s;
  if not found then return false; end if;
  select r.* into v_receivable from public.receivables r
  join public.bank_slips b on b.organization_id = r.organization_id and b.receivable_id = r.id
  where b.organization_id = p_organization_id and b.id = p_slip_id
  for update of r;
  if not found or v_receivable.status <> 'pending' or v_receivable.payment_method <> 'boleto' then return false; end if;
  update public.bank_slips set issue_state = 'submitting', remote_customer_id = p_remote_customer
  where organization_id = p_organization_id and id = p_slip_id and issue_state = 'queued';
  return found;
end;
$$;

create function app_private.protect_external_receivable()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status <> old.status and new.status in ('cancelled','refunded') and exists (
    select 1 from public.bank_slips
    where organization_id = old.organization_id and receivable_id = old.id
      and issue_state in ('submitting','issued','attention')
      and coalesce(remote_status, '') not in ('DELETED','REFUNDED')
  ) then
    raise exception 'Confira o cancelamento ou o estorno da cobrança no Asaas antes de alterar a venda';
  end if;
  return new;
end;
$$;
create trigger protect_external_receivable before update of status on public.receivables
for each row execute function app_private.protect_external_receivable();
revoke all on function public.reserve_boleto_submission(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.reserve_boleto_submission(uuid,uuid,text) to service_role;

revoke all on function app_private.protect_external_receivable() from public, anon, authenticated;

create function public.enqueue_boleto_reconciliation() returns void
language sql security invoker set search_path = ''
as $$
  insert into public.background_jobs (organization_id, kind, target, deduplication_key)
  select b.organization_id, 'sync_boleto', b.id::text,
    'reconcile:' || b.id::text || ':' || to_char(current_date, 'YYYY-MM-DD')
  from public.bank_slips b
  join public.integration_settings s on s.organization_id = b.organization_id and s.provider = 'asaas'
  where b.issue_state = 'issued' and b.remote_status in ('PENDING','OVERDUE','CONFIRMED','REFUND_REQUESTED','REFUND_IN_PROGRESS')
    and b.synced_at < now() - interval '1 day'
    and b.due_date > current_date - 120
  order by b.synced_at limit 100
  on conflict (organization_id, deduplication_key) do nothing;
$$;
revoke all on function public.enqueue_boleto_reconciliation() from public, anon, authenticated;
grant execute on function public.enqueue_boleto_reconciliation() to service_role;

create function public.reserve_whatsapp_submission(p_organization_id uuid, p_message_id uuid)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_customer_id uuid;
  v_step text;
begin
  perform 1 from public.integration_settings s
  where s.organization_id = p_organization_id and s.provider = 'whatsapp' and s.enabled
  for share of s;
  if not found then return false; end if;
  select r.customer_id, m.step into v_customer_id, v_step
  from public.whatsapp_messages m join public.bank_slips b
    on b.organization_id = m.organization_id and b.id = m.bank_slip_id
  join public.receivables r
    on r.organization_id = b.organization_id and r.id = b.receivable_id
  where m.organization_id = p_organization_id and m.id = p_message_id and m.status = 'scheduled';
  if not found or v_customer_id is null then return false; end if;
  perform 1 from public.customers where organization_id = p_organization_id and id = v_customer_id for update;
  if not exists (select 1 from public.whatsapp_messages m
    join public.automation_rules a on a.organization_id = m.organization_id and a.step = m.step and a.enabled
    join public.organizations o on o.id = m.organization_id and o.status = 'active'
    join public.bank_slips b on b.organization_id = m.organization_id and b.id = m.bank_slip_id
    join public.receivables r on r.organization_id = b.organization_id and r.id = b.receivable_id
    join public.customers c on c.organization_id = r.organization_id and c.id = r.customer_id
    where m.organization_id = p_organization_id and m.id = p_message_id and m.status = 'scheduled'
      and c.contact_consent and c.status = 'active'
      and ((m.step = 'paid' and r.status in ('confirmed','received') and b.remote_status in ('CONFIRMED','RECEIVED','RECEIVED_IN_CASH'))
        or (m.step <> 'paid' and r.status = 'pending' and not b.registration_cancelled and b.remote_status in ('PENDING','OVERDUE')))
  ) then return false; end if;
  if v_step <> 'paid' and exists (
    select 1 from public.whatsapp_messages outgoing
    join public.bank_slips b on b.organization_id = outgoing.organization_id and b.id = outgoing.bank_slip_id
    join public.receivables r on r.organization_id = b.organization_id and r.id = b.receivable_id
    where outgoing.organization_id = p_organization_id and r.customer_id = v_customer_id
      and outgoing.id <> p_message_id and outgoing.updated_at > now() - interval '18 hours'
      and outgoing.status in ('sending','sent','delivered','read','attention')
  ) then
    update public.whatsapp_messages set status = 'cancelled', error_code = 'whatsapp_frequency_limit', updated_at = now()
    where organization_id = p_organization_id and id = p_message_id and status = 'scheduled';
    return false;
  end if;
  update public.whatsapp_messages set status = 'sending', updated_at = now()
  where organization_id = p_organization_id and id = p_message_id and status = 'scheduled';
  return found;
end;
$$;
revoke all on function public.reserve_whatsapp_submission(uuid,uuid) from public, anon, authenticated;
grant execute on function public.reserve_whatsapp_submission(uuid,uuid) to service_role;

create function public.set_integration_enabled(
  p_organization_id uuid, p_provider text, p_enabled boolean, p_actor_id uuid
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if not app_private.integration_actor_has_role(p_organization_id, p_actor_id, array['owner']) then
    raise exception 'Permissão para configurar integração indisponível';
  end if;
  update public.integration_settings set enabled = p_enabled, updated_at = now()
  where organization_id = p_organization_id and provider = p_provider
    and exists (select 1 from public.integration_credentials c
      where c.organization_id = p_organization_id and c.provider = p_provider);
  if not found then raise exception 'Integração não configurada'; end if;
  insert into public.audit_logs (organization_id,user_id,action,entity_type,details)
  values (p_organization_id,p_actor_id,'integracao.alterada','integration',
    jsonb_build_object('provider', p_provider, 'enabled', p_enabled));
end;
$$;
revoke all on function public.set_integration_enabled(uuid,text,boolean,uuid) from public, anon, authenticated;
grant execute on function public.set_integration_enabled(uuid,text,boolean,uuid) to service_role;

create function public.set_automation_rule(
  p_organization_id uuid, p_step text, p_template_name text,
  p_language_code text, p_enabled boolean, p_actor_id uuid
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if not app_private.integration_actor_has_role(p_organization_id, p_actor_id, array['owner']) then
    raise exception 'Permissão para configurar automação indisponível';
  end if;
  insert into public.automation_rules (organization_id,step,template_name,language_code,enabled)
  values (p_organization_id,p_step,p_template_name,p_language_code,p_enabled)
  on conflict (organization_id,step) do update set template_name = excluded.template_name,
    language_code = excluded.language_code, enabled = excluded.enabled;
  insert into public.audit_logs (organization_id,user_id,action,entity_type,details)
  values (p_organization_id,p_actor_id,'whatsapp.regra_alterada','automation_rule',
    jsonb_build_object('step', p_step, 'enabled', p_enabled));
end;
$$;

create function public.cancel_automation_message(
  p_organization_id uuid, p_message_id uuid, p_actor_id uuid
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if not app_private.integration_actor_has_role(p_organization_id, p_actor_id, array['owner','finance']) then
    raise exception 'Permissão para cancelar mensagem indisponível';
  end if;
  update public.whatsapp_messages set status = 'cancelled', updated_at = now()
  where organization_id = p_organization_id and id = p_message_id and status = 'scheduled';
  if not found then raise exception 'Mensagem agendada não encontrada'; end if;
  update public.background_jobs set state = 'cancelled'
  where organization_id = p_organization_id and kind = 'send_whatsapp' and state = 'pending'
    and target = p_message_id::text;
  insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id)
  values (p_organization_id,p_actor_id,'whatsapp.envio_cancelado','whatsapp_message',p_message_id);
end;
$$;

create function public.schedule_boleto_reconciliation(
  p_organization_id uuid, p_slip_id uuid, p_actor_id uuid
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_kind text;
begin
  if not app_private.integration_actor_has_role(p_organization_id, p_actor_id, array['owner','finance']) then
    raise exception 'Permissão para conciliar boleto indisponível';
  end if;
  select case when issue_state = 'issued' then 'sync_boleto' else 'issue_boleto' end into v_kind
  from public.bank_slips where organization_id = p_organization_id and id = p_slip_id
    and (issue_state = 'issued' or (issue_state = 'attention' and remote_customer_id is not null));
  if not found then raise exception 'Boleto indisponível para conciliação'; end if;
  insert into public.background_jobs (organization_id,kind,target,deduplication_key)
  values (p_organization_id,v_kind,p_slip_id::text,
    'manual:' || v_kind || ':' || p_slip_id::text || ':' || floor(extract(epoch from now()) / 300)::text)
  on conflict (organization_id,deduplication_key) do nothing;
  if found then
    insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id)
    values (p_organization_id,p_actor_id,'boleto.conciliacao_agendada','bank_slip',p_slip_id);
  end if;
end;
$$;

revoke all on function public.set_automation_rule(uuid,text,text,text,boolean,uuid),
  public.cancel_automation_message(uuid,uuid,uuid), public.schedule_boleto_reconciliation(uuid,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.set_automation_rule(uuid,text,text,text,boolean,uuid),
  public.cancel_automation_message(uuid,uuid,uuid), public.schedule_boleto_reconciliation(uuid,uuid,uuid)
  to service_role;
