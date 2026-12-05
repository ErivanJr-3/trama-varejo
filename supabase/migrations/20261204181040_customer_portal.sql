create table app_private.customer_portal_links (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  organization_id uuid not null,
  customer_id uuid not null,
  issued_by uuid not null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  consumed_at timestamptz,
  foreign key (organization_id, customer_id) references public.customers(organization_id, id),
  foreign key (organization_id, issued_by) references public.organization_members(organization_id, user_id)
);

create index customer_portal_links_issuance_idx
  on app_private.customer_portal_links (organization_id, customer_id, issued_at);
create index customer_portal_links_expiry_idx
  on app_private.customer_portal_links (expires_at);

create table app_private.customer_portal_sessions (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  organization_id uuid not null,
  customer_id uuid not null,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  foreign key (organization_id, customer_id) references public.customers(organization_id, id)
);

create index customer_portal_sessions_expiry_idx
  on app_private.customer_portal_sessions (expires_at);

revoke all on app_private.customer_portal_links, app_private.customer_portal_sessions
  from public, anon, authenticated, service_role;

create function app_private.issue_customer_portal_link(
  p_organization_id uuid, p_customer_id uuid, p_token_hash text
)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  v_expiry timestamptz;
begin
  if not app_private.has_org_role(p_organization_id, array['owner','manager','finance']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.customers
    where organization_id = p_organization_id and id = p_customer_id and status = 'active'
  ) then
    raise exception 'Cliente indisponível.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('portal:' || p_organization_id::text || ':' || p_customer_id::text, 0));
  if (
    select count(*) from app_private.customer_portal_links
    where organization_id = p_organization_id and customer_id = p_customer_id
      and issued_at > now() - interval '1 hour'
  ) >= 6 then
    raise exception 'Muitos links emitidos. Aguarde antes de emitir outro.' using errcode = '22023';
  end if;
  insert into app_private.customer_portal_links (token_hash,organization_id,customer_id,issued_by)
  values (p_token_hash,p_organization_id,p_customer_id,(select auth.uid()))
  returning expires_at into v_expiry;
  insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id)
  values (p_organization_id,(select auth.uid()),'issue_portal_link','customers',p_customer_id);
  return v_expiry;
end
$$;

create function public.issue_customer_portal_link(p_organization_id uuid, p_customer_id uuid, p_token_hash text)
returns timestamptz language sql security invoker set search_path = '' as $$
  select app_private.issue_customer_portal_link(p_organization_id,p_customer_id,p_token_hash)
$$;

create function app_private.redeem_customer_portal_link(p_token_hash text, p_session_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_organization_id uuid;
  v_customer_id uuid;
begin
  -- Only the first unexpired redemption can update this row.
  update app_private.customer_portal_links as link set consumed_at = now()
  from public.customers as c, public.organizations as o
  where link.token_hash = p_token_hash and link.expires_at > now() and link.consumed_at is null
    and c.organization_id = link.organization_id and c.id = link.customer_id and c.status = 'active'
    and o.id = link.organization_id and o.status = 'active'
  returning link.organization_id, link.customer_id into v_organization_id,v_customer_id;
  if not found then return false; end if;

  insert into app_private.customer_portal_sessions (token_hash,organization_id,customer_id)
  values (p_session_hash,v_organization_id,v_customer_id);
  insert into public.audit_logs (organization_id,action,entity_type,entity_id)
  values (v_organization_id,'redeem_portal_link','customers',v_customer_id);
  return true;
end
$$;

create function public.redeem_customer_portal_link(p_token_hash text,p_session_hash text)
returns boolean language sql security invoker set search_path = '' as $$
  select app_private.redeem_customer_portal_link(p_token_hash,p_session_hash)
$$;

create function app_private.customer_portal_statement(p_session_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'store_name',o.name,
    'customer_name',c.name,
    'sales',coalesce((
      select jsonb_agg(to_jsonb(recent) order by recent.created_at desc,recent.number desc)
      from (
        select s.number,s.total_cents,s.status,s.created_at
        from public.sales as s
        where s.organization_id = c.organization_id and s.customer_id = c.id
        order by s.created_at desc,s.number desc limit 100
      ) as recent
    ),'[]'::jsonb),
    'receivables',coalesce((
      select jsonb_agg(to_jsonb(recent) order by recent.sort_order,recent.due_date,recent.number desc,recent.installment_number)
      from (
        select
          s.number,r.installment_number,r.amount_cents,r.due_date,r.status,r.payment_method,r.paid_at,
          case when r.status = 'pending' then 0 else 1 end as sort_order,
          b.invoice_url,b.pdf_url,b.identification_field
        from public.receivables as r
        join public.sales as s on s.organization_id = r.organization_id and s.id = r.sale_id and s.customer_id = r.customer_id
        left join public.bank_slips as b on b.organization_id = r.organization_id and b.receivable_id = r.id
          and r.status = 'pending' and b.issue_state = 'issued' and b.remote_status in ('PENDING','OVERDUE')
          and not b.registration_cancelled
        where r.organization_id = c.organization_id and r.customer_id = c.id
        order by sort_order,r.due_date,r.created_at desc limit 100
      ) as recent
    ),'[]'::jsonb)
  )
  from app_private.customer_portal_sessions as session
  join public.customers as c on c.organization_id = session.organization_id and c.id = session.customer_id
  join public.organizations as o on o.id = c.organization_id
  where session.token_hash = p_session_hash and session.expires_at > now()
    and c.status = 'active' and o.status = 'active'
$$;

create function public.customer_portal_statement(p_session_hash text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select app_private.customer_portal_statement(p_session_hash)
$$;

create function app_private.end_customer_portal_session(p_session_hash text)
returns void language sql security definer set search_path = '' as $$
  delete from app_private.customer_portal_sessions where token_hash = p_session_hash
$$;

create function public.end_customer_portal_session(p_session_hash text)
returns void language sql security invoker set search_path = '' as $$
  select app_private.end_customer_portal_session(p_session_hash)
$$;

revoke all on function
  app_private.issue_customer_portal_link(uuid,uuid,text),
  public.issue_customer_portal_link(uuid,uuid,text),
  app_private.redeem_customer_portal_link(text,text), public.redeem_customer_portal_link(text,text),
  app_private.customer_portal_statement(text), public.customer_portal_statement(text),
  app_private.end_customer_portal_session(text), public.end_customer_portal_session(text)
  from public, anon, authenticated, service_role;

grant execute on function app_private.issue_customer_portal_link(uuid,uuid,text),
  public.issue_customer_portal_link(uuid,uuid,text) to authenticated;
grant execute on function
  app_private.redeem_customer_portal_link(text,text), public.redeem_customer_portal_link(text,text),
  app_private.customer_portal_statement(text), public.customer_portal_statement(text),
  app_private.end_customer_portal_session(text), public.end_customer_portal_session(text)
  to service_role;
