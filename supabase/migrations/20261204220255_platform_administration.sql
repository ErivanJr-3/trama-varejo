create table app_private.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);

create table app_private.platform_plans (
  code text primary key check (code ~ '^[a-z][a-z0-9_-]{1,31}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  trial_days integer not null check (trial_days between 0 and 365),
  monthly_price_cents integer check (monthly_price_cents between 0 and 100000000)
);

insert into app_private.platform_plans (code,name,trial_days)
values ('piloto','Piloto',14);

create table app_private.platform_subscriptions (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  plan_code text not null references app_private.platform_plans(code),
  started_at timestamptz not null,
  trial_ends_at timestamptz check (trial_ends_at >= started_at)
);

create table app_private.platform_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  organization_id uuid,
  action text not null,
  reason text not null check (char_length(btrim(reason)) between 8 and 300),
  details jsonb not null,
  created_at timestamptz not null default now()
);

create index platform_audit_recent_idx on app_private.platform_audit(created_at desc,id desc);

alter table app_private.platform_admins enable row level security;
alter table app_private.platform_plans enable row level security;
alter table app_private.platform_subscriptions enable row level security;
alter table app_private.platform_audit enable row level security;
revoke all on app_private.platform_admins, app_private.platform_plans, app_private.platform_subscriptions,
  app_private.platform_audit from public, anon, authenticated, service_role;

insert into app_private.platform_subscriptions (organization_id,plan_code,started_at,trial_ends_at)
select o.id,p.code,now(),now()+make_interval(days => p.trial_days)
from public.organizations o cross join app_private.platform_plans p where p.code = 'piloto';

create function app_private.start_platform_subscription()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app_private.platform_subscriptions (organization_id,plan_code,started_at,trial_ends_at)
  select new.id,p.code,new.created_at,
    case when p.trial_days > 0 then new.created_at+make_interval(days => p.trial_days) end
  from app_private.platform_plans p where p.code = 'piloto';
  return new;
end
$$;

create trigger organization_platform_subscription after insert on public.organizations
for each row execute function app_private.start_platform_subscription();

create function app_private.has_platform_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()->>'aal') = 'aal2',false)
    and exists (
      select 1 from app_private.platform_admins p
      join auth.users u on u.id = p.user_id
      where p.user_id = (select auth.uid()) and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
    )
    and exists (
      select 1 from auth.mfa_factors
      where user_id = (select auth.uid()) and status = 'verified' and factor_type = 'totp'
    )
    and exists (
      select 1 from auth.sessions s
      where s.id::text = (select auth.jwt()->>'session_id') and s.user_id = (select auth.uid())
        and (s.not_after is null or s.not_after > now())
    )
$$;

create function app_private.platform_overview(p_offset integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_data jsonb;
begin
  if not app_private.has_platform_access() then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'total',(select count(*) from public.organizations),
    'organizations',coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at desc, o.id) from (
      select o.id,o.name,o.slug,o.status,o.created_at,s.plan_code,s.trial_ends_at
      from public.organizations o left join app_private.platform_subscriptions s on s.organization_id = o.id
      order by o.created_at desc,o.id limit 25 offset greatest(0,least(p_offset,1000000))
    ) o),'[]'::jsonb),
    'plans',coalesce((select jsonb_agg(to_jsonb(p) order by p.name) from app_private.platform_plans p),'[]'::jsonb),
    'audit',coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id desc) from (
      select a.id,a.action,a.reason,a.details,a.created_at,o.name as organization
      from app_private.platform_audit a left join public.organizations o on o.id = a.organization_id
      order by a.created_at desc,a.id desc limit 20
    ) a),'[]'::jsonb)
  ) into v_data;
  return v_data;
end
$$;

create function app_private.change_platform_organization_status(
  p_organization_id uuid,p_expected_status text,p_status text,p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_reason text := btrim(p_reason);
begin
  if not app_private.has_platform_access() then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('active','suspended','cancelled')
    or v_reason is null or char_length(v_reason) not between 8 and 300
  then raise exception 'Informe um status e uma justificativa válidos.' using errcode = '22023'; end if;

  select status into v_status from public.organizations where id = p_organization_id for update;
  if not found then raise exception 'Organização indisponível.' using errcode = '22023'; end if;
  if v_status is distinct from p_expected_status then
    raise exception 'O status mudou. Recarregue a página e confira a alteração.' using errcode = '22023';
  end if;
  if v_status = p_status then return; end if;

  update public.organizations set status = p_status where id = p_organization_id;
  insert into app_private.platform_audit (actor_id,organization_id,action,reason,details)
  values ((select auth.uid()),p_organization_id,'organization_status',v_reason,
    jsonb_build_object('from',v_status,'to',p_status));
end
$$;

create function app_private.save_platform_plan(
  p_code text,p_name text,p_trial_days integer,p_monthly_price_cents integer,p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := btrim(p_reason);
begin
  if not app_private.has_platform_access() then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  if p_code is null or p_code !~ '^[a-z][a-z0-9_-]{1,31}$' or p_name is null
    or char_length(btrim(p_name)) not between 2 and 80
    or p_trial_days is null or p_trial_days not between 0 and 365
    or p_monthly_price_cents not between 0 and 100000000
    or v_reason is null or char_length(v_reason) not between 8 and 300
  then raise exception 'Informe um plano e uma justificativa válidos.' using errcode = '22023'; end if;

  insert into app_private.platform_plans (code,name,trial_days,monthly_price_cents)
  values (p_code,btrim(p_name),p_trial_days,p_monthly_price_cents)
  on conflict (code) do update set name = excluded.name,trial_days = excluded.trial_days,
    monthly_price_cents = excluded.monthly_price_cents;
  insert into app_private.platform_audit (actor_id,action,reason,details)
  values ((select auth.uid()),'save_plan',v_reason,jsonb_build_object('code',p_code,'trial_days',p_trial_days));
end
$$;

create function app_private.assign_platform_plan(p_organization_id uuid,p_plan_code text,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_current text;
  v_trial integer;
  v_reason text := btrim(p_reason);
begin
  if not app_private.has_platform_access() then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  if v_reason is null or char_length(v_reason) not between 8 and 300
  then raise exception 'Informe uma justificativa válida.' using errcode = '22023'; end if;

  select trial_days into v_trial from app_private.platform_plans where code = p_plan_code;
  if not found then raise exception 'Plano indisponível.' using errcode = '22023'; end if;
  select id into v_org from public.organizations where id = p_organization_id for update;
  if not found then raise exception 'Organização indisponível.' using errcode = '22023'; end if;
  select plan_code into v_current from app_private.platform_subscriptions where organization_id = v_org;
  if v_current = p_plan_code then return; end if;

  insert into app_private.platform_subscriptions (organization_id,plan_code,started_at,trial_ends_at)
  values (v_org,p_plan_code,now(),case when v_trial > 0 then now()+make_interval(days => v_trial) end)
  on conflict (organization_id) do update set plan_code=excluded.plan_code,started_at=excluded.started_at,
    trial_ends_at=excluded.trial_ends_at;
  insert into app_private.platform_audit (actor_id,organization_id,action,reason,details)
  values ((select auth.uid()),v_org,'assign_plan',v_reason,
    jsonb_build_object('from',v_current,'to',p_plan_code));
end
$$;

create function app_private.organization_platform_subscription(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('plan',p.name,'monthly_price_cents',p.monthly_price_cents,
    'started_at',s.started_at,'trial_ends_at',s.trial_ends_at)
  from app_private.platform_subscriptions s join app_private.platform_plans p on p.code = s.plan_code
  where s.organization_id = p_organization_id and app_private.has_org_role(p_organization_id,array['owner'])
$$;

revoke all on function app_private.start_platform_subscription(),app_private.has_platform_access(),
  app_private.platform_overview(integer),app_private.change_platform_organization_status(uuid,text,text,text),
  app_private.save_platform_plan(text,text,integer,integer,text),app_private.assign_platform_plan(uuid,text,text),
  app_private.organization_platform_subscription(uuid) from public,anon,authenticated,service_role;

grant execute on function app_private.has_platform_access(),app_private.platform_overview(integer),
  app_private.change_platform_organization_status(uuid,text,text,text),
  app_private.save_platform_plan(text,text,integer,integer,text),app_private.assign_platform_plan(uuid,text,text),
  app_private.organization_platform_subscription(uuid) to authenticated;

create function public.has_platform_access()
returns boolean language sql stable security invoker set search_path = '' as $$
  select app_private.has_platform_access()
$$;

create function public.platform_overview(p_offset integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select app_private.platform_overview(p_offset)
$$;

create function public.change_platform_organization_status(p_organization_id uuid,p_expected_status text,p_status text,p_reason text)
returns void language sql security invoker set search_path = '' as $$
  select app_private.change_platform_organization_status(p_organization_id,p_expected_status,p_status,p_reason)
$$;

create function public.save_platform_plan(p_code text,p_name text,p_trial_days integer,p_monthly_price_cents integer,p_reason text)
returns void language sql security invoker set search_path = '' as $$
  select app_private.save_platform_plan(p_code,p_name,p_trial_days,p_monthly_price_cents,p_reason)
$$;

create function public.assign_platform_plan(p_organization_id uuid,p_plan_code text,p_reason text)
returns void language sql security invoker set search_path = '' as $$
  select app_private.assign_platform_plan(p_organization_id,p_plan_code,p_reason)
$$;

create function public.organization_platform_subscription(p_organization_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select app_private.organization_platform_subscription(p_organization_id)
$$;

revoke all on function public.has_platform_access(),public.platform_overview(integer),
  public.change_platform_organization_status(uuid,text,text,text),public.save_platform_plan(text,text,integer,integer,text),
  public.assign_platform_plan(uuid,text,text),public.organization_platform_subscription(uuid) from public,anon,authenticated,service_role;
grant execute on function public.has_platform_access(),public.platform_overview(integer),
  public.change_platform_organization_status(uuid,text,text,text),public.save_platform_plan(text,text,integer,integer,text),
  public.assign_platform_plan(uuid,text,text),public.organization_platform_subscription(uuid) to authenticated;
