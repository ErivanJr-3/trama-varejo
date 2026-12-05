create table public.organization_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  accent_color text not null default '#6552D9' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at timestamptz not null default now()
);

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' and char_length(email) <= 254),
  role text not null check (role in ('manager','finance','seller','stock')),
  token_digest bytea not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '48 hours'),
  accepted_at timestamptz,
  revoked_at timestamptz
);

create index organization_invitations_org_date_idx on public.organization_invitations(organization_id,created_at desc);
create unique index organization_invitations_open_idx on public.organization_invitations(organization_id,email)
  where accepted_at is null and revoked_at is null;

alter table public.organization_settings enable row level security;
alter table public.organization_invitations enable row level security;
revoke all on public.organization_settings, public.organization_invitations from public, anon, authenticated;
grant select on public.organization_settings to authenticated;
grant select (id,organization_id,email,role,created_at,expires_at,accepted_at,revoked_at)
  on public.organization_invitations to authenticated;

create policy organization_settings_read on public.organization_settings for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','finance','seller','stock']));
create policy organization_invitations_read on public.organization_invitations for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner']));

create function app_private.update_organization_settings(p_organization_id uuid,p_name text,p_accent_color text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.has_org_role(p_organization_id,array['owner']) then
    raise exception 'insufficient permissions' using errcode = '42501';
  end if;

  update public.organizations set name = btrim(p_name) where id = p_organization_id;
  insert into public.organization_settings(organization_id,accent_color)
    values(p_organization_id,upper(p_accent_color))
    on conflict (organization_id) do update set accent_color = excluded.accent_color, updated_at = now();

  insert into public.audit_logs(organization_id,user_id,action,entity_type,entity_id)
    values(p_organization_id,auth.uid(),'organization.settings_updated','organizations',p_organization_id);
end;
$$;

create function app_private.list_organization_members(p_organization_id uuid)
returns table(user_id uuid,email text,name text,role text,status text,created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.has_org_role(p_organization_id,array['owner']) then
    raise exception 'insufficient permissions' using errcode = '42501';
  end if;

  return query
    select m.user_id,u.email::text,left(u.raw_user_meta_data->>'display_name',100),m.role,m.status,m.created_at
    from public.organization_members as m
    join auth.users as u on u.id = m.user_id
    where m.organization_id = p_organization_id
    order by (m.role = 'owner') desc,m.status,m.created_at
    limit 250;
end;
$$;

create function app_private.update_organization_member(p_organization_id uuid,p_user_id uuid,p_role text,p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.has_org_role(p_organization_id,array['owner']) then
    raise exception 'insufficient permissions' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('manager','finance','seller','stock') then
    raise exception 'invalid role' using errcode = '22023';
  end if;

  update public.organization_members
    set role=p_role,status=p_status
    where organization_id=p_organization_id and user_id=p_user_id and role <> 'owner';
  if not found then
    raise exception 'member not available' using errcode = '22023';
  end if;
end;
$$;

create function app_private.create_organization_invitation(p_organization_id uuid,p_email text,p_role text,p_token uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(p_email));
  v_id uuid;
begin
  if not app_private.has_org_role(p_organization_id,array['owner']) then
    raise exception 'insufficient permissions' using errcode = '42501';
  end if;

  perform 1 from public.organizations where id = p_organization_id for update;
  if not app_private.has_org_role(p_organization_id,array['owner']) then
    raise exception 'insufficient permissions' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.organization_members as m
    join auth.users as u on u.id=m.user_id
    where m.organization_id=p_organization_id and lower(u.email)=v_email
  ) then
    raise exception 'existing membership' using errcode = '23505';
  end if;

  update public.organization_invitations
    set revoked_at=now()
    where organization_id=p_organization_id and email=v_email and accepted_at is null and revoked_at is null;

  insert into public.organization_invitations(organization_id,email,role,token_digest,created_by)
    values(p_organization_id,v_email,p_role,sha256(convert_to(p_token::text,'UTF8')),auth.uid())
    returning id into v_id;
  insert into public.audit_logs(organization_id,user_id,action,entity_type,entity_id)
    values(p_organization_id,auth.uid(),'invitation.created','organization_invitations',v_id);
  return v_id;
end;
$$;

create function app_private.revoke_organization_invitation(p_organization_id uuid,p_invitation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.has_org_role(p_organization_id,array['owner']) then
    raise exception 'insufficient permissions' using errcode = '42501';
  end if;
  update public.organization_invitations
    set revoked_at=now()
    where organization_id=p_organization_id and id=p_invitation_id and accepted_at is null and revoked_at is null;
  if found then
    insert into public.audit_logs(organization_id,user_id,action,entity_type,entity_id)
      values(p_organization_id,auth.uid(),'invitation.revoked','organization_invitations',p_invitation_id);
  end if;
end;
$$;

create function app_private.accept_organization_invitation(p_token uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_organization_id uuid;
  v_invitation public.organization_invitations;
begin
  if not app_private.session_allowed() then
    raise exception 'insufficient permissions' using errcode = '42501';
  end if;
  select lower(email) into v_email from auth.users where id=v_user and email_confirmed_at is not null;
  if v_email is null then
    raise exception 'verified address required' using errcode = '42501';
  end if;

  select organization_id into v_organization_id
    from public.organization_invitations where token_digest=sha256(convert_to(p_token::text,'UTF8')) and email=v_email;
  perform 1 from public.organizations where id=v_organization_id and status='active' for update;
  if not found then
    raise exception 'invitation unavailable' using errcode = '22023';
  end if;

  select * into v_invitation
    from public.organization_invitations
    where token_digest=sha256(convert_to(p_token::text,'UTF8'))
      and organization_id=v_organization_id and email=v_email
      and accepted_at is null and revoked_at is null and expires_at > now()
    for update;
  if not found then
    raise exception 'invitation unavailable' using errcode = '22023';
  end if;

  insert into public.organization_members(organization_id,user_id,role)
    values(v_invitation.organization_id,v_user,v_invitation.role);
  update public.organization_invitations set accepted_at=now() where id=v_invitation.id;
  insert into public.audit_logs(organization_id,user_id,action,entity_type,entity_id)
    values(v_invitation.organization_id,v_user,'invitation.accepted','organization_invitations',v_invitation.id);
  return v_invitation.organization_id;
end;
$$;

create function app_private.list_my_sessions()
returns table(is_current boolean,user_agent text,started_at timestamptz,last_seen_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id::text=auth.jwt()->>'session_id', left(s.user_agent,250), s.created_at, s.updated_at
    from auth.sessions as s
    where s.user_id=(select auth.uid()) and (select app_private.session_allowed())
      and (s.not_after is null or s.not_after > now())
    order by s.updated_at desc
    limit 20;
$$;

create function public.update_organization_settings(p_organization_id uuid,p_name text,p_accent_color text)
returns void language sql security invoker set search_path = '' as $$
  select app_private.update_organization_settings(p_organization_id,p_name,p_accent_color);
$$;
create function public.list_organization_members(p_organization_id uuid)
returns table(user_id uuid,email text,name text,role text,status text,created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from app_private.list_organization_members(p_organization_id);
$$;
create function public.update_organization_member(p_organization_id uuid,p_user_id uuid,p_role text,p_status text)
returns void language sql security invoker set search_path = '' as $$
  select app_private.update_organization_member(p_organization_id,p_user_id,p_role,p_status);
$$;
create function public.create_organization_invitation(p_organization_id uuid,p_email text,p_role text,p_token uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.create_organization_invitation(p_organization_id,p_email,p_role,p_token);
$$;
create function public.revoke_organization_invitation(p_organization_id uuid,p_invitation_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select app_private.revoke_organization_invitation(p_organization_id,p_invitation_id);
$$;
create function public.accept_organization_invitation(p_token uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.accept_organization_invitation(p_token);
$$;
create function public.list_my_sessions()
returns table(is_current boolean,user_agent text,started_at timestamptz,last_seen_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from app_private.list_my_sessions();
$$;

revoke all on function
  app_private.update_organization_settings(uuid,text,text),app_private.list_organization_members(uuid),
  app_private.update_organization_member(uuid,uuid,text,text),app_private.create_organization_invitation(uuid,text,text,uuid),
  app_private.revoke_organization_invitation(uuid,uuid),app_private.accept_organization_invitation(uuid),app_private.list_my_sessions(),
  public.update_organization_settings(uuid,text,text),public.list_organization_members(uuid),
  public.update_organization_member(uuid,uuid,text,text),public.create_organization_invitation(uuid,text,text,uuid),
  public.revoke_organization_invitation(uuid,uuid),public.accept_organization_invitation(uuid),public.list_my_sessions()
  from public, anon, authenticated;
grant execute on function
  app_private.update_organization_settings(uuid,text,text),app_private.list_organization_members(uuid),
  app_private.update_organization_member(uuid,uuid,text,text),app_private.create_organization_invitation(uuid,text,text,uuid),
  app_private.revoke_organization_invitation(uuid,uuid),app_private.accept_organization_invitation(uuid),app_private.list_my_sessions(),
  public.update_organization_settings(uuid,text,text),public.list_organization_members(uuid),
  public.update_organization_member(uuid,uuid,text,text),public.create_organization_invitation(uuid,text,text,uuid),
  public.revoke_organization_invitation(uuid,uuid),public.accept_organization_invitation(uuid),public.list_my_sessions()
  to authenticated;
