create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  document text check (document ~ '^([0-9]{11}|[0-9]{14})$'),
  contact_name text check (char_length(contact_name) <= 100),
  email text check (char_length(email) <= 254),
  phone text check (char_length(phone) <= 32),
  notes text check (char_length(notes) <= 1500),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);
create unique index suppliers_organization_document_idx on public.suppliers(organization_id, document) where document is not null;
create index suppliers_organization_name_idx on public.suppliers(organization_id, name);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  supplier_id uuid not null,
  request_id uuid not null,
  number bigint generated always as identity,
  expected_on date not null,
  due_on date not null,
  total_cents bigint not null check (total_cents between 1 and 100000000000),
  status text not null default 'pending' check (status in ('pending', 'received', 'cancelled')),
  received_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'received') = (received_at is not null)),
  unique (organization_id, id),
  unique (organization_id, request_id),
  unique (organization_id, number),
  foreign key (organization_id, supplier_id) references public.suppliers(organization_id, id)
);
create index purchase_orders_organization_date_idx on public.purchase_orders(organization_id, created_at desc);
create index purchase_orders_supplier_idx on public.purchase_orders(organization_id, supplier_id);

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  purchase_order_id uuid not null,
  variant_id uuid not null,
  quantity integer not null check (quantity between 1 and 10000),
  unit_cost_cents bigint not null check (unit_cost_cents between 1 and 1000000000),
  unique (organization_id, purchase_order_id, variant_id),
  foreign key (organization_id, purchase_order_id) references public.purchase_orders(organization_id, id),
  foreign key (organization_id, variant_id) references public.product_variants(organization_id, id)
);
create index purchase_items_variant_idx on public.purchase_order_items(organization_id, variant_id);

create table public.payables (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  request_id uuid not null,
  supplier_id uuid,
  purchase_order_id uuid,
  description text not null check (char_length(btrim(description)) between 2 and 200),
  category text not null check (category in ('fixed', 'variable', 'supplier', 'operational', 'other')),
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  due_on date not null,
  paid_on date,
  payment_reference text check (char_length(payment_reference) between 2 and 100),
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  created_at timestamptz not null default now(),
  check ((status = 'paid') = (paid_on is not null)),
  unique (organization_id, request_id),
  unique (organization_id, purchase_order_id),
  foreign key (organization_id, supplier_id) references public.suppliers(organization_id, id),
  foreign key (organization_id, purchase_order_id) references public.purchase_orders(organization_id, id)
);
create index payables_organization_due_idx on public.payables(organization_id, status, due_on);
create index payables_organization_paid_idx on public.payables(organization_id, paid_on) where status = 'paid';
create index payables_supplier_idx on public.payables(organization_id, supplier_id);

alter table public.inventory_movements add column purchase_order_id uuid;
alter table public.inventory_movements add constraint inventory_movements_purchase_order_fk
  foreign key (organization_id, purchase_order_id) references public.purchase_orders(organization_id, id);
create unique index inventory_movements_purchase_variant_idx
  on public.inventory_movements(organization_id, purchase_order_id, variant_id) where purchase_order_id is not null;

alter table public.suppliers enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.payables enable row level security;

revoke all on public.suppliers, public.purchase_orders, public.purchase_order_items, public.payables from public, anon, authenticated;
grant select on public.suppliers, public.purchase_orders, public.purchase_order_items, public.payables to authenticated, service_role;
grant insert (organization_id, name, document, contact_name, email, phone, notes) on public.suppliers to authenticated;
grant update (name, document, contact_name, email, phone, notes, status) on public.suppliers to authenticated;

create policy suppliers_read on public.suppliers for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner', 'manager', 'finance', 'stock']));
create policy suppliers_create on public.suppliers for insert to authenticated
  with check (app_private.has_org_role(organization_id, array['owner', 'manager']));
create policy suppliers_update on public.suppliers for update to authenticated
  using (app_private.has_org_role(organization_id, array['owner', 'manager']))
  with check (app_private.has_org_role(organization_id, array['owner', 'manager']));
create policy purchase_orders_read on public.purchase_orders for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner', 'manager', 'finance', 'stock']));
create policy purchase_items_read on public.purchase_order_items for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner', 'manager', 'finance', 'stock']));
create policy payables_read on public.payables for select to authenticated
  using (app_private.has_org_role(organization_id, array['owner', 'manager', 'finance']));

create trigger suppliers_audit after insert or update on public.suppliers
  for each row execute function app_private.audit_row_change();

create function app_private.save_payable(
  p_organization_id uuid, p_id uuid, p_request_id uuid, p_supplier_id uuid, p_description text,
  p_category text, p_amount_cents bigint, p_due_on date
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not app_private.has_org_role(p_organization_id, array['owner','finance']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_id is null then
    insert into public.payables (organization_id, request_id, supplier_id, description, category, amount_cents, due_on)
    values (p_organization_id, p_request_id, p_supplier_id, btrim(p_description), p_category, p_amount_cents, p_due_on)
    on conflict (organization_id, request_id) do nothing returning id into v_id;
    if v_id is null then
      select id into v_id from public.payables
      where organization_id = p_organization_id and request_id = p_request_id
        and supplier_id is not distinct from p_supplier_id and description = btrim(p_description)
        and category = p_category and amount_cents = p_amount_cents and due_on = p_due_on;
      if v_id is null then
        raise exception 'Referência de despesa já utilizada.' using errcode = '22023';
      end if;
      return v_id;
    end if;
  else
    update public.payables set
      supplier_id = p_supplier_id, description = btrim(p_description),
      category = p_category, amount_cents = p_amount_cents, due_on = p_due_on
    where organization_id = p_organization_id and id = p_id and status = 'pending' and purchase_order_id is null
    returning id into v_id;
    if not found then
      raise exception 'Despesa indisponível para edição.' using errcode = '22023';
    end if;
  end if;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
  values (p_organization_id, (select auth.uid()), case when p_id is null then 'create' else 'update' end, 'payables',
    v_id, jsonb_build_object('amount_cents', p_amount_cents, 'due_on', p_due_on));
  return v_id;
end;
$$;

create function app_private.close_payable(p_organization_id uuid, p_id uuid, p_paid_on date, p_reference text, p_cancel boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_payable public.payables%rowtype;
  v_status text := case when p_cancel then 'cancelled' else 'paid' end;
begin
  if not app_private.has_org_role(p_organization_id, array['owner','finance']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_cancel is null or (not p_cancel and (p_paid_on is null or p_paid_on > (now() at time zone 'America/Sao_Paulo')::date)) then
    raise exception 'Informe a data de um pagamento já realizado.' using errcode = '22023';
  end if;
  select * into v_payable from public.payables
  where organization_id = p_organization_id and id = p_id for update;
  if v_payable.status = v_status then
    return p_id;
  end if;
  if not found or v_payable.status <> 'pending' or (p_cancel and v_payable.purchase_order_id is not null) then
    raise exception 'Despesa indisponível para esta operação.' using errcode = '22023';
  end if;
  update public.payables
  set status = v_status, paid_on = case when not p_cancel then p_paid_on end,
    payment_reference = case when not p_cancel then nullif(btrim(p_reference), '') end
  where organization_id = p_organization_id and id = p_id;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
  values (p_organization_id, (select auth.uid()), v_status, 'payables', p_id,
    jsonb_build_object('amount_cents', v_payable.amount_cents, 'paid_on', case when not p_cancel then p_paid_on end));
  return p_id;
end;
$$;

create function public.save_payable(
  p_organization_id uuid, p_id uuid, p_request_id uuid, p_supplier_id uuid, p_description text,
  p_category text, p_amount_cents bigint, p_due_on date
)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.save_payable(p_organization_id, p_id, p_request_id, p_supplier_id, p_description, p_category, p_amount_cents, p_due_on);
$$;

create function public.close_payable(p_organization_id uuid, p_id uuid, p_paid_on date, p_reference text, p_cancel boolean)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.close_payable(p_organization_id, p_id, p_paid_on, p_reference, p_cancel);
$$;

create function app_private.create_purchase_order(
  p_organization_id uuid, p_request_id uuid, p_supplier_id uuid, p_expected_on date, p_due_on date, p_items jsonb
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_count integer;
  v_total bigint;
  v_items jsonb;
begin
  if not app_private.has_org_role(p_organization_id, array['owner','manager']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Selecione as variações do pedido.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'Use de 1 a 30 variações por pedido.' using errcode = '22023';
  end if;

  select count(*)::integer, coalesce(sum(x.quantity * x.unit_cost_cents), 0),
    jsonb_agg(jsonb_build_object('variant_id', x.variant_id, 'quantity', x.quantity, 'unit_cost_cents', x.unit_cost_cents) order by x.variant_id)
  into v_count, v_total, v_items
  from jsonb_to_recordset(p_items) as x(variant_id uuid, quantity integer, unit_cost_cents bigint)
  join public.product_variants v on v.organization_id = p_organization_id and v.id = x.variant_id
  where x.quantity between 1 and 10000 and x.unit_cost_cents between 1 and 1000000000;

  if v_count <> jsonb_array_length(p_items) or v_total not between 1 and 100000000000
    or v_count <> (select count(distinct x.variant_id) from jsonb_to_recordset(v_items) as x(variant_id uuid)) then
    raise exception 'Confira as variações, quantidades e custos do pedido.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_organization_id::text || '/purchase/' || p_request_id::text, 0));
  select id into v_id from public.purchase_orders where organization_id = p_organization_id and request_id = p_request_id;

  if v_id is not null then
    if not exists (
      select 1 from public.purchase_orders o
      where o.id = v_id and o.organization_id = p_organization_id and o.supplier_id = p_supplier_id
        and o.expected_on = p_expected_on and o.due_on = p_due_on and v_items = (
          select jsonb_agg(jsonb_build_object('variant_id', i.variant_id, 'quantity', i.quantity, 'unit_cost_cents', i.unit_cost_cents) order by i.variant_id)
          from public.purchase_order_items i where i.organization_id = o.organization_id and i.purchase_order_id = o.id
        )
    ) then
      raise exception 'Referência de compra já utilizada.' using errcode = '22023';
    end if;
    return v_id;
  end if;

  perform 1 from public.suppliers
  where organization_id = p_organization_id and id = p_supplier_id and status = 'active' for share;
  if not found then
    raise exception 'Fornecedor indisponível.' using errcode = '22023';
  end if;

  insert into public.purchase_orders (organization_id, request_id, supplier_id, expected_on, due_on, total_cents)
  values (p_organization_id, p_request_id, p_supplier_id, p_expected_on, p_due_on, v_total) returning id into v_id;
  insert into public.purchase_order_items (organization_id, purchase_order_id, variant_id, quantity, unit_cost_cents)
  select p_organization_id, v_id, x.variant_id, x.quantity, x.unit_cost_cents
  from jsonb_to_recordset(v_items) as x(variant_id uuid, quantity integer, unit_cost_cents bigint);
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
  values (p_organization_id, (select auth.uid()), 'create', 'purchase_orders', v_id, jsonb_build_object('total_cents', v_total));
  return v_id;
end;
$$;

create function app_private.close_purchase_order(p_organization_id uuid, p_id uuid, p_cancel boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order public.purchase_orders%rowtype;
  v_item record;
  v_status text := case when p_cancel then 'cancelled' else 'received' end;
begin
  if p_cancel is null or not app_private.has_org_role(p_organization_id,
    case when p_cancel then array['owner', 'manager'] else array['owner', 'manager', 'stock'] end) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  select * into v_order from public.purchase_orders
  where organization_id = p_organization_id and id = p_id for update;
  if v_order.status = v_status then
    return p_id;
  end if;
  if not found or v_order.status <> 'pending' then
    raise exception 'Compra indisponível para esta operação.' using errcode = '22023';
  end if;

  if not p_cancel then
    for v_item in
      select variant_id, quantity from public.purchase_order_items
      where organization_id = p_organization_id and purchase_order_id = p_id order by variant_id
    loop
      update public.product_variants set stock = stock + v_item.quantity
      where organization_id = p_organization_id and id = v_item.variant_id and stock <= 1000000000 - v_item.quantity;
      if not found then
        raise exception 'O recebimento excede o limite de estoque.' using errcode = '22023';
      end if;
      insert into public.inventory_movements (organization_id, variant_id, quantity, kind, reason, user_id, purchase_order_id)
      values (p_organization_id, v_item.variant_id, v_item.quantity, 'entry',
        'Recebimento da compra #' || v_order.number, (select auth.uid()), p_id);
    end loop;

    insert into public.payables (organization_id, request_id, supplier_id, purchase_order_id, description, category, amount_cents, due_on)
    values (p_organization_id, gen_random_uuid(), v_order.supplier_id, p_id,
      'Compra #' || v_order.number, 'supplier', v_order.total_cents, v_order.due_on);
  end if;

  update public.purchase_orders set status = v_status,
    received_at = case when not p_cancel then now() end
  where organization_id = p_organization_id and id = p_id;
  insert into public.audit_logs (organization_id, user_id, action, entity_type, entity_id, details)
  values (p_organization_id, (select auth.uid()), v_status, 'purchase_orders', p_id,
    jsonb_build_object('total_cents', v_order.total_cents));
  return p_id;
end;
$$;

create function public.create_purchase_order(
  p_organization_id uuid, p_request_id uuid, p_supplier_id uuid, p_expected_on date, p_due_on date, p_items jsonb
)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.create_purchase_order(p_organization_id, p_request_id, p_supplier_id, p_expected_on, p_due_on, p_items);
$$;

create function public.close_purchase_order(p_organization_id uuid, p_id uuid, p_cancel boolean)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.close_purchase_order(p_organization_id, p_id, p_cancel);
$$;

create function public.cash_flow_month(p_organization_id uuid, p_month date)
returns table (received_cents bigint, paid_cents bigint, expected_cents bigint, due_cents bigint)
language sql stable security invoker set search_path = '' as $$
  with dates as (
    select date_trunc('month', p_month::timestamp)::date as first_day,
      (date_trunc('month', p_month::timestamp) + interval '1 month')::date as next_month
  ),
  receivable_totals as (
    select
      coalesce(sum(coalesce(r.net_amount_cents, r.amount_cents)) filter (
        where r.status = 'received'
          and (coalesce(r.available_at, r.paid_at) at time zone 'America/Sao_Paulo')::date >= d.first_day
          and (coalesce(r.available_at, r.paid_at) at time zone 'America/Sao_Paulo')::date < d.next_month
      ), 0)::bigint received,
      coalesce(sum(coalesce(r.net_amount_cents, r.amount_cents)) filter (
        where r.status in ('pending', 'confirmed') and r.due_date >= d.first_day and r.due_date < d.next_month
      ), 0)::bigint expected
    from public.receivables r cross join dates d
    where r.organization_id = p_organization_id
  ),
  payable_totals as (
    select
      coalesce(sum(p.amount_cents) filter (where p.status = 'paid' and p.paid_on >= d.first_day and p.paid_on < d.next_month), 0)::bigint paid,
      coalesce(sum(p.amount_cents) filter (where p.status = 'pending' and p.due_on >= d.first_day and p.due_on < d.next_month), 0)::bigint due
    from public.payables p cross join dates d
    where p.organization_id = p_organization_id
  )
  select r.received, p.paid, r.expected, p.due from receivable_totals r cross join payable_totals p;
$$;

revoke all on function
  app_private.save_payable(uuid,uuid,uuid,uuid,text,text,bigint,date), public.save_payable(uuid,uuid,uuid,uuid,text,text,bigint,date),
  app_private.close_payable(uuid,uuid,date,text,boolean), public.close_payable(uuid,uuid,date,text,boolean),
  app_private.create_purchase_order(uuid,uuid,uuid,date,date,jsonb), public.create_purchase_order(uuid,uuid,uuid,date,date,jsonb),
  app_private.close_purchase_order(uuid,uuid,boolean), public.close_purchase_order(uuid,uuid,boolean),
  public.cash_flow_month(uuid,date)
  from public, anon, authenticated;
grant execute on function
  app_private.save_payable(uuid,uuid,uuid,uuid,text,text,bigint,date), public.save_payable(uuid,uuid,uuid,uuid,text,text,bigint,date),
  app_private.close_payable(uuid,uuid,date,text,boolean), public.close_payable(uuid,uuid,date,text,boolean),
  app_private.create_purchase_order(uuid,uuid,uuid,date,date,jsonb), public.create_purchase_order(uuid,uuid,uuid,date,date,jsonb),
  app_private.close_purchase_order(uuid,uuid,boolean), public.close_purchase_order(uuid,uuid,boolean),
  public.cash_flow_month(uuid,date)
  to authenticated;
