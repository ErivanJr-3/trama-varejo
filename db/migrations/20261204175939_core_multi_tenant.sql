-- The application scopes ordinary requests to the authenticated role.
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated, service_role;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,96}$'),
  status text not null default 'active' check (status in ('active','suspended','cancelled')),
  created_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id),
  user_id uuid not null references public.identity_users(id),
  role text not null check (role in ('owner','manager','finance','seller','stock')),
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  primary key (organization_id,user_id)
);
create index organization_members_user_idx on public.organization_members(user_id,organization_id);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  email text check (char_length(email) <= 254),
  document text check (document ~ '^([0-9]{11}|[0-9]{14})$'),
  phone text check (char_length(phone) <= 32),
  whatsapp text check (char_length(whatsapp) <= 32),
  address text check (char_length(address) <= 500),
  birth_date date,
  contact_consent boolean not null default false,
  notes text check (char_length(notes) <= 3000),
  credit_limit_cents bigint check (credit_limit_cents between 0 and 100000000000),
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  unique (organization_id,id)
);
create unique index customers_document_unique on public.customers(organization_id,document) where document is not null;
create index customers_org_name_idx on public.customers(organization_id,name);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  category text check (char_length(category) <= 100),
  subcategory text check (char_length(subcategory) <= 100),
  brand text check (char_length(brand) <= 100),
  collection text check (char_length(collection) <= 100),
  audience text check (char_length(audience) <= 100),
  description text check (char_length(description) <= 3000),
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  unique (organization_id,id)
);
create index products_org_name_idx on public.products(organization_id,name);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  product_id uuid not null,
  sku text not null check (char_length(btrim(sku)) between 1 and 100),
  barcode text check (char_length(barcode) <= 64),
  color text not null check (char_length(btrim(color)) between 1 and 64),
  size text not null check (char_length(btrim(size)) between 1 and 48),
  cost_cents bigint not null check (cost_cents between 0 and 1000000000),
  price_cents bigint not null check (price_cents between 1 and 1000000000),
  stock integer not null default 0 check (stock between 0 and 1000000000),
  minimum_stock integer not null default 0 check (minimum_stock between 0 and 1000000000),
  created_at timestamptz not null default now(),
  unique (organization_id,id),
  foreign key (organization_id,product_id) references public.products(organization_id,id)
);
create unique index product_variants_sku_idx on public.product_variants(organization_id,upper(btrim(sku)));
create unique index product_variants_barcode_idx on public.product_variants(organization_id,barcode) where barcode is not null;
create unique index product_variants_option_idx on public.product_variants(organization_id,product_id,lower(btrim(color)),lower(btrim(size)));

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  number bigint generated always as identity,
  customer_id uuid,
  seller_id uuid not null,
  total_cents bigint not null check (total_cents between 0 and 100000000000),
  discount_cents bigint not null check (discount_cents between 0 and 100000000000),
  payment_method text not null check (payment_method in ('cash','pix','credit_card','debit_card','boleto','store_credit')),
  status text not null default 'completed' check (status in ('completed','cancelled')),
  cancellation_reason text,
  request_id uuid not null,
  request_details jsonb not null,
  created_at timestamptz not null default now(),
  unique (organization_id,id),
  unique (organization_id,number),
  unique (organization_id,request_id),
  unique (organization_id,id,payment_method),
  foreign key (organization_id,customer_id) references public.customers(organization_id,id),
  foreign key (organization_id,seller_id) references public.organization_members(organization_id,user_id)
);
create index sales_org_date_idx on public.sales(organization_id,created_at desc);
create index sales_org_customer_idx on public.sales(organization_id,customer_id);
create index sales_org_seller_idx on public.sales(organization_id,seller_id);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  sale_id uuid not null,
  variant_id uuid not null,
  quantity integer not null check (quantity between 1 and 10000),
  unit_price_cents bigint not null check (unit_price_cents between 1 and 1000000000),
  unit_cost_cents bigint not null check (unit_cost_cents between 0 and 1000000000),
  unique (organization_id,sale_id,variant_id),
  foreign key (organization_id,sale_id) references public.sales(organization_id,id),
  foreign key (organization_id,variant_id) references public.product_variants(organization_id,id)
);
create index sale_items_org_variant_idx on public.sale_items(organization_id,variant_id);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  variant_id uuid not null,
  quantity integer not null check (quantity <> 0),
  kind text not null check (kind in ('entry','exit','adjustment','sale','return','loss')),
  reason text not null check (char_length(btrim(reason)) between 2 and 300),
  created_at timestamptz not null default now(),
  user_id uuid not null,
  sale_id uuid,
  foreign key (organization_id,variant_id) references public.product_variants(organization_id,id),
  foreign key (organization_id,user_id) references public.organization_members(organization_id,user_id),
  foreign key (organization_id,sale_id) references public.sales(organization_id,id)
);
create index movements_org_date_idx on public.inventory_movements(organization_id,created_at desc);
create index movements_org_variant_idx on public.inventory_movements(organization_id,variant_id);
create index movements_org_sale_idx on public.inventory_movements(organization_id,sale_id);
create index movements_org_user_idx on public.inventory_movements(organization_id,user_id);

create table public.receivables (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  sale_id uuid not null,
  customer_id uuid,
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  net_amount_cents bigint check (net_amount_cents >= 0),
  due_date date not null,
  status text not null default 'pending' check (status in ('pending','confirmed','received','cancelled','refunded')),
  payment_method text not null,
  installment_number smallint not null check (installment_number between 1 and 24),
  paid_at timestamptz,
  available_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id,id),
  unique (organization_id,sale_id,installment_number),
  foreign key (organization_id,sale_id,payment_method) references public.sales(organization_id,id,payment_method),
  foreign key (organization_id,customer_id) references public.customers(organization_id,id)
);
create index receivables_org_status_due_idx on public.receivables(organization_id,status,due_date);
create index receivables_org_customer_idx on public.receivables(organization_id,customer_id);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  user_id uuid references public.identity_users(id),
  action text not null check (char_length(action) between 2 and 100),
  entity_type text not null check (char_length(entity_type) between 2 and 100),
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_org_date_idx on public.audit_logs(organization_id,created_at desc);
create index audit_logs_user_idx on public.audit_logs(user_id);

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.receivables enable row level security;
alter table public.audit_logs enable row level security;

revoke all on public.organizations, public.organization_members, public.customers, public.products,
  public.product_variants, public.sales, public.sale_items, public.inventory_movements, public.receivables,
  public.audit_logs from public, anon, authenticated;
grant select on public.organizations, public.organization_members, public.customers, public.products,
  public.product_variants, public.sales, public.sale_items, public.inventory_movements, public.receivables,
  public.audit_logs to authenticated;
grant insert (organization_id,name,email,document,phone,whatsapp,address,birth_date,contact_consent,notes,credit_limit_cents,status)
  on public.customers to authenticated;
grant update (name,email,document,phone,whatsapp,address,birth_date,contact_consent,notes,credit_limit_cents,status)
  on public.customers to authenticated;
grant update (name,category,subcategory,brand,collection,audience,description,status) on public.products to authenticated;
grant update (sku,barcode,color,size,cost_cents,price_cents,minimum_stock) on public.product_variants to authenticated;
grant select on public.organizations, public.organization_members, public.customers, public.receivables to service_role;
-- Row locks serialize messages with updates to customer consent.
grant update (contact_consent) on public.customers to service_role;
grant update (status,paid_at,due_date,net_amount_cents,available_at) on public.receivables to service_role;
revoke all on public.audit_logs from service_role;
grant select,insert on public.audit_logs to service_role;
create policy organizations_worker on public.organizations for select to service_role using (true);
create policy organization_members_worker on public.organization_members for select to service_role using (true);
create policy customers_worker on public.customers for all to service_role using (true) with check (true);
create policy receivables_worker on public.receivables for all to service_role using (true) with check (true);
create policy audit_logs_worker_read on public.audit_logs for select to service_role using (true);
create policy audit_logs_worker_insert on public.audit_logs for insert to service_role with check (true);

create function app_private.session_allowed()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.identity_users u
    where u.id = (select auth.uid())
      and u.email_verified
      and (not u.two_factor_enabled or (
        (select auth.jwt()->>'aal') = 'aal2'
        and exists (
          select 1 from public.identity_sessions s
          where s.user_id = u.id and s.id::text = (select auth.jwt()->>'session_id')
            and s.expires_at > now() and s.mfa_verified_at is not null
        )
      ))
  )
$$;

create function app_private.own_membership(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select app_private.session_allowed()) and exists (
    select 1 from public.organization_members
    where organization_id = p_organization_id and user_id = (select auth.uid())
  )
$$;

create function app_private.has_org_role(p_organization_id uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select (select app_private.session_allowed()) and exists (
    select 1
    from public.organization_members as m
    join public.organizations as o on o.id = m.organization_id
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and o.status = 'active'
      and m.role = any(p_roles)
  )
$$;

create function app_private.audit_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id,details)
  values (
    new.organization_id, (select auth.uid()), lower(tg_op), tg_table_name,
    case when tg_table_name = 'organization_members' then (to_jsonb(new)->>'user_id')::uuid else (to_jsonb(new)->>'id')::uuid end,
    case
      when tg_table_name = 'organization_members' then jsonb_build_object('role',to_jsonb(new)->'role','status',to_jsonb(new)->'status')
      when tg_table_name = 'customers' then jsonb_build_object('contact_consent',to_jsonb(new)->'contact_consent')
      else '{}'::jsonb
    end
  );
  return new;
end
$$;

create trigger customers_audit after insert or update on public.customers
for each row execute function app_private.audit_row_change();
create trigger products_audit after insert or update on public.products
for each row execute function app_private.audit_row_change();
create trigger variants_audit after insert or update of sku,barcode,color,size,cost_cents,price_cents,minimum_stock on public.product_variants
for each row execute function app_private.audit_row_change();
create trigger membership_audit after insert or update on public.organization_members
for each row execute function app_private.audit_row_change();

revoke all on function app_private.session_allowed(), app_private.own_membership(uuid), app_private.has_org_role(uuid,text[]),
  app_private.audit_row_change() from public, anon, authenticated;
grant execute on function app_private.session_allowed(), app_private.own_membership(uuid), app_private.has_org_role(uuid,text[])
  to authenticated;

create policy organizations_select on public.organizations for select to authenticated
  using (app_private.own_membership(id));
create policy members_select on public.organization_members for select to authenticated
  using ((user_id = (select auth.uid()) and (select app_private.session_allowed()))
    or app_private.has_org_role(organization_id,array['owner']));
create policy customers_select on public.customers for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','finance','seller']));
create policy customers_insert on public.customers for insert to authenticated
  with check (app_private.has_org_role(organization_id,array['owner','manager','seller']));
create policy customers_update on public.customers for update to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','seller']))
  with check (app_private.has_org_role(organization_id,array['owner','manager','seller']));
create policy products_select on public.products for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','finance','seller','stock']));
create policy products_update on public.products for update to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','stock']))
  with check (app_private.has_org_role(organization_id,array['owner','manager','stock']));
create policy variants_select on public.product_variants for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','finance','seller','stock']));
create policy variants_update on public.product_variants for update to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','stock']))
  with check (app_private.has_org_role(organization_id,array['owner','manager','stock']));
create policy sales_select on public.sales for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','finance'])
    or (seller_id = (select auth.uid()) and app_private.has_org_role(organization_id,array['seller'])));
create policy sale_items_select on public.sale_items for select to authenticated
  using (exists (select 1 from public.sales as s where s.id = sale_id and s.organization_id = sale_items.organization_id));
create policy movements_select on public.inventory_movements for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','stock']));
create policy receivables_select on public.receivables for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner','manager','finance']));
create policy audit_select on public.audit_logs for select to authenticated
  using (app_private.has_org_role(organization_id,array['owner']));

create function app_private.create_organization(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_name text := btrim(p_name);
  v_slug text := trim(both '-' from regexp_replace(lower(left(v_name,70)),'[^a-z0-9]+','-','g'));
begin
  if not coalesce(app_private.session_allowed(),false) then
    raise exception 'Autenticação necessária.' using errcode = '42501';
  end if;
  if v_name is null or char_length(v_name) not between 2 and 120 then
    raise exception 'Informe um nome entre 2 e 120 caracteres.' using errcode = '22023';
  end if;
  insert into public.organizations (id,name,slug)
  values (v_id,v_name,coalesce(nullif(v_slug,''),'loja') || '-' || substr(v_id::text,1,8));
  insert into public.organization_members (organization_id,user_id,role)
  values (v_id,(select auth.uid()),'owner');
  return v_id;
end
$$;

create function public.create_organization(p_name text)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.create_organization(p_name)
$$;

create function app_private.adjust_inventory(
  p_organization_id uuid, p_variant_id uuid, p_quantity integer, p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not app_private.has_org_role(p_organization_id,array['owner','manager','stock']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity = 0 or char_length(btrim(p_reason)) not between 2 and 300 or p_reason is null then
    raise exception 'Informe uma quantidade diferente de zero e o motivo.' using errcode = '22023';
  end if;
  update public.product_variants
  set stock = (stock::bigint + p_quantity)::integer
  where organization_id = p_organization_id and id = p_variant_id
    and stock::bigint + p_quantity between 0 and 1000000000;
  if not found then
    raise exception 'Variação indisponível ou saldo inválido.' using errcode = '22023';
  end if;
  insert into public.inventory_movements (organization_id,variant_id,quantity,kind,reason,user_id)
  values (p_organization_id,p_variant_id,p_quantity,'adjustment',btrim(p_reason),(select auth.uid()))
  returning id into v_id;
  insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id,details)
  values (p_organization_id,(select auth.uid()),'adjustment','inventory_movements',v_id,jsonb_build_object('quantity',p_quantity));
  return v_id;
end
$$;

create function public.adjust_inventory(p_organization_id uuid, p_variant_id uuid, p_quantity integer, p_reason text)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.adjust_inventory(p_organization_id,p_variant_id,p_quantity,p_reason)
$$;

create function app_private.add_product_variant(
  p_organization_id uuid, p_product_id uuid, p_sku text, p_barcode text, p_color text, p_size text,
  p_cost_cents bigint, p_price_cents bigint, p_stock integer, p_minimum_stock integer
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not app_private.has_org_role(p_organization_id,array['owner','manager','stock']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  insert into public.product_variants (
    organization_id,product_id,sku,barcode,color,size,cost_cents,price_cents,stock,minimum_stock
  )
  values (
    p_organization_id,p_product_id,btrim(p_sku),nullif(btrim(p_barcode),''),btrim(p_color),btrim(p_size),
    p_cost_cents,p_price_cents,p_stock,p_minimum_stock
  )
  returning id into v_id;
  if p_stock > 0 then
    insert into public.inventory_movements (organization_id,variant_id,quantity,kind,reason,user_id)
    values (p_organization_id,v_id,p_stock,'entry','Saldo inicial',(select auth.uid()));
  end if;
  return v_id;
end
$$;

create function public.add_product_variant(
  p_organization_id uuid, p_product_id uuid, p_sku text, p_barcode text, p_color text, p_size text,
  p_cost_cents bigint, p_price_cents bigint, p_stock integer, p_minimum_stock integer
)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.add_product_variant(p_organization_id,p_product_id,p_sku,p_barcode,p_color,p_size,
    p_cost_cents,p_price_cents,p_stock,p_minimum_stock)
$$;

create function app_private.create_product_with_variant(
  p_organization_id uuid, p_name text, p_category text, p_brand text, p_description text,
  p_sku text, p_barcode text, p_color text, p_size text, p_cost_cents bigint, p_price_cents bigint,
  p_stock integer, p_minimum_stock integer
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not app_private.has_org_role(p_organization_id,array['owner','manager','stock']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  insert into public.products (organization_id,name,category,brand,description)
  values (p_organization_id,btrim(p_name),nullif(btrim(p_category),''),nullif(btrim(p_brand),''),nullif(btrim(p_description),''))
  returning id into v_id;
  perform app_private.add_product_variant(p_organization_id,v_id,p_sku,p_barcode,p_color,p_size,
    p_cost_cents,p_price_cents,p_stock,p_minimum_stock);
  return v_id;
end
$$;

create function public.create_product_with_variant(
  p_organization_id uuid, p_name text, p_category text, p_brand text, p_description text,
  p_sku text, p_barcode text, p_color text, p_size text, p_cost_cents bigint, p_price_cents bigint,
  p_stock integer, p_minimum_stock integer
)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.create_product_with_variant(p_organization_id,p_name,p_category,p_brand,p_description,
    p_sku,p_barcode,p_color,p_size,p_cost_cents,p_price_cents,p_stock,p_minimum_stock)
$$;

create function app_private.record_sale(
  p_organization_id uuid, p_customer_id uuid, p_items jsonb, p_payment_method text,
  p_discount_cents bigint, p_first_due_date date, p_installments integer, p_request_id uuid
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_sale_id uuid;
  v_total bigint := 0;
  v_first_due_date date;
  v_items jsonb;
  v_request jsonb;
  v_existing public.sales%rowtype;
  v_item record;
  v_variant public.product_variants%rowtype;
  v_status text;
begin
  if not app_private.has_org_role(p_organization_id,array['owner','manager','seller']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_request_id is null or p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Itens ou identificador da venda inválidos.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) not between 1 and 100
    or p_installments is null or p_installments not between 1 and 24
    or p_discount_cents is null or p_discount_cents < 0
    or p_payment_method is null
    or p_payment_method not in ('cash','pix','credit_card','debit_card','boleto','store_credit') then
    raise exception 'Condições da venda inválidas.' using errcode = '22023';
  end if;
  if p_payment_method in ('cash','pix','debit_card') and p_installments <> 1 then
    raise exception 'A forma de pagamento selecionada exige pagamento à vista.' using errcode = '22023';
  end if;
  if p_payment_method in ('boleto','store_credit') and
    (p_customer_id is null or p_first_due_date is null or p_first_due_date < v_today) then
    raise exception 'Informe o cliente e uma data de vencimento válida.' using errcode = '22023';
  end if;
  if p_discount_cents > 0 and not app_private.has_org_role(p_organization_id,array['owner','manager']) then
    raise exception 'O desconto precisa ser autorizado por um gerente.' using errcode = '42501';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items) as item(variant_id uuid, quantity integer)
    where item.variant_id is null or item.quantity is null or item.quantity not between 1 and 10000
  ) then
    raise exception 'A variação e a quantidade devem ser válidas.' using errcode = '22023';
  end if;
  select jsonb_agg(to_jsonb(item) order by item.variant_id) into v_items
  from (
    select source.variant_id, sum(source.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as source(variant_id uuid, quantity integer)
    group by source.variant_id
  ) as item;
  if exists (
    select 1 from jsonb_to_recordset(v_items) as item(variant_id uuid, quantity integer)
    where item.quantity > 10000
  ) then
    raise exception 'Quantidade acima do limite por variação.' using errcode = '22023';
  end if;
  v_request := jsonb_build_object(
    'items',v_items,'customer',p_customer_id,'method',p_payment_method,
    'discount',p_discount_cents,'first_due_date',p_first_due_date,'installments',p_installments
  );

  -- Concurrent retries share the same transaction lock and can only confirm once.
  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':' || p_request_id::text, 0));
  select * into v_existing from public.sales
    where organization_id = p_organization_id and request_id = p_request_id;
  if found then
    if v_existing.seller_id <> v_user_id or v_existing.request_details <> v_request then
      raise exception 'O identificador já pertence a outra operação.' using errcode = '22023';
    end if;
    return v_existing.id;
  end if;

  if p_customer_id is not null then
    perform 1 from public.customers
    where organization_id = p_organization_id and id = p_customer_id and status = 'active'
    for share;
    if not found then
      raise exception 'Cliente indisponível.' using errcode = '22023';
    end if;
  end if;
  -- Lock in a stable order so overlapping carts serialize stock changes.
  for v_item in
    select * from jsonb_to_recordset(v_items) as i(variant_id uuid,quantity integer) order by i.variant_id
  loop
    select v.* into v_variant from public.product_variants as v
    join public.products as p on p.organization_id = v.organization_id and p.id = v.product_id
    where v.organization_id = p_organization_id and v.id = v_item.variant_id and p.status = 'active'
    for update of v for share of p;
    if not found or v_variant.stock < v_item.quantity then
      raise exception 'Estoque insuficiente ou variação indisponível.' using errcode = '22023';
    end if;
    v_total := v_total + v_variant.price_cents * v_item.quantity;
  end loop;
  if p_discount_cents > v_total then
    raise exception 'O desconto excede o valor dos itens.' using errcode = '22023';
  end if;
  v_total := v_total - p_discount_cents;
  if v_total > 100000000000 or (v_total > 0 and v_total < p_installments)
    or (v_total = 0 and (p_installments > 1 or p_payment_method in ('boleto','store_credit'))) then
    raise exception 'O total da venda e o número de parcelas são incompatíveis.' using errcode = '22023';
  end if;

  insert into public.sales (
    organization_id,customer_id,seller_id,total_cents,discount_cents,payment_method,request_id,request_details
  )
  values (
    p_organization_id,p_customer_id,v_user_id,v_total,p_discount_cents,p_payment_method,p_request_id,v_request
  )
  returning id into v_sale_id;
  insert into public.sale_items (organization_id,sale_id,variant_id,quantity,unit_price_cents,unit_cost_cents)
  select p_organization_id,v_sale_id,v.id,item.quantity,v.price_cents,v.cost_cents
  from jsonb_to_recordset(v_items) as item(variant_id uuid,quantity integer)
  join public.product_variants as v on v.organization_id = p_organization_id and v.id = item.variant_id;
  update public.product_variants as v
  set stock = v.stock - item.quantity
  from jsonb_to_recordset(v_items) as item(variant_id uuid,quantity integer)
  where v.organization_id = p_organization_id and v.id = item.variant_id;
  insert into public.inventory_movements (organization_id,variant_id,quantity,kind,reason,user_id,sale_id)
  select p_organization_id,item.variant_id,-item.quantity,'sale','Venda confirmada',v_user_id,v_sale_id
  from jsonb_to_recordset(v_items) as item(variant_id uuid,quantity integer);

  if v_total > 0 then
    v_status := case
      when p_payment_method in ('cash','pix') then 'received'
      when p_payment_method in ('credit_card','debit_card') then 'confirmed'
      else 'pending'
    end;
    v_first_due_date := case
      when p_payment_method in ('cash','pix') then v_today
      else coalesce(p_first_due_date,v_today)
    end;
    insert into public.receivables (
      organization_id,sale_id,customer_id,amount_cents,due_date,payment_method,status,installment_number,paid_at,available_at
    )
    select p_organization_id,v_sale_id,p_customer_id,
      v_total / p_installments + case when i <= mod(v_total,p_installments) then 1 else 0 end,
      (v_first_due_date + make_interval(months => i - 1))::date,
      p_payment_method,v_status,i,
      case when v_status in ('received','confirmed') then now() end,
      case when v_status = 'received' then now() end
    from generate_series(1,p_installments) as i;
  end if;

  insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id,details)
  values (p_organization_id,v_user_id,'record','sales',v_sale_id,
    jsonb_build_object('total_cents',v_total,'discount_cents',p_discount_cents,'payment_method',p_payment_method));
  return v_sale_id;
end
$$;

create function public.record_sale(
  p_organization_id uuid, p_customer_id uuid, p_items jsonb, p_payment_method text, p_discount_cents bigint,
  p_first_due_date date, p_installments integer, p_request_id uuid
)
returns uuid language sql security invoker set search_path = '' as $$
  select app_private.record_sale(p_organization_id,p_customer_id,p_items,p_payment_method,p_discount_cents,
    p_first_due_date,p_installments,p_request_id)
$$;

create function app_private.cancel_sale(p_organization_id uuid, p_sale_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_sale public.sales%rowtype;
  v_item record;
begin
  if not app_private.has_org_role(p_organization_id,array['owner','manager']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 2 and 300 then
    raise exception 'Informe o motivo do cancelamento.' using errcode = '22023';
  end if;
  select * into v_sale from public.sales where organization_id = p_organization_id and id = p_sale_id for update;
  if not found then
    raise exception 'Venda indisponível.' using errcode = '22023';
  end if;
  if v_sale.status = 'cancelled' then
    return;
  end if;
  perform 1 from public.receivables where organization_id = p_organization_id and sale_id = p_sale_id
    order by id for update;
  if v_sale.payment_method = 'boleto' and exists (
    select 1 from public.receivables
    where organization_id = p_organization_id and sale_id = p_sale_id and status <> 'pending'
  ) then
    raise exception 'Concilie a cobrança do boleto antes de cancelar a venda.' using errcode = '22023';
  end if;

  update public.receivables
  set status = case when status in ('confirmed','received') then 'refunded' else 'cancelled' end
  where organization_id = p_organization_id and sale_id = p_sale_id and status in ('pending','confirmed','received');

  for v_item in
    select variant_id,quantity from public.sale_items
    where organization_id = p_organization_id and sale_id = p_sale_id order by variant_id
  loop
    update public.product_variants set stock = stock + v_item.quantity
    where organization_id = p_organization_id and id = v_item.variant_id;
    insert into public.inventory_movements (organization_id,variant_id,quantity,kind,reason,user_id,sale_id)
    values (p_organization_id,v_item.variant_id,v_item.quantity,'return','Cancelamento da venda',(select auth.uid()),p_sale_id);
  end loop;
  update public.sales set status = 'cancelled', cancellation_reason = btrim(p_reason)
  where organization_id = p_organization_id and id = p_sale_id;
  insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id)
  values (p_organization_id,(select auth.uid()),'cancel','sales',p_sale_id);
end
$$;

create function public.cancel_sale(p_organization_id uuid, p_sale_id uuid, p_reason text)
returns void language sql security invoker set search_path = '' as $$
  select app_private.cancel_sale(p_organization_id,p_sale_id,p_reason)
$$;

create function app_private.settle_receivable(p_organization_id uuid, p_receivable_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.has_org_role(p_organization_id,array['owner','manager','finance']) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  update public.receivables
  set status = 'received', paid_at = coalesce(paid_at,now()), available_at = now()
  where organization_id = p_organization_id and id = p_receivable_id
    and payment_method <> 'boleto' and status in ('pending','confirmed');
  if not found then
    raise exception 'Parcela indisponível para baixa manual.' using errcode = '22023';
  end if;
  insert into public.audit_logs (organization_id,user_id,action,entity_type,entity_id)
  values (p_organization_id,(select auth.uid()),'settle','receivables',p_receivable_id);
end
$$;

create function public.settle_receivable(p_organization_id uuid, p_receivable_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select app_private.settle_receivable(p_organization_id,p_receivable_id)
$$;

revoke all on function
  app_private.create_organization(text), app_private.adjust_inventory(uuid,uuid,integer,text),
  app_private.add_product_variant(uuid,uuid,text,text,text,text,bigint,bigint,integer,integer),
  app_private.create_product_with_variant(uuid,text,text,text,text,text,text,text,text,bigint,bigint,integer,integer),
  app_private.record_sale(uuid,uuid,jsonb,text,bigint,date,integer,uuid),
  app_private.cancel_sale(uuid,uuid,text), app_private.settle_receivable(uuid,uuid),
  public.create_organization(text), public.adjust_inventory(uuid,uuid,integer,text),
  public.add_product_variant(uuid,uuid,text,text,text,text,bigint,bigint,integer,integer),
  public.create_product_with_variant(uuid,text,text,text,text,text,text,text,text,bigint,bigint,integer,integer),
  public.record_sale(uuid,uuid,jsonb,text,bigint,date,integer,uuid),
  public.cancel_sale(uuid,uuid,text), public.settle_receivable(uuid,uuid)
  from public, anon, authenticated;
grant execute on function
  app_private.create_organization(text), app_private.adjust_inventory(uuid,uuid,integer,text),
  app_private.add_product_variant(uuid,uuid,text,text,text,text,bigint,bigint,integer,integer),
  app_private.create_product_with_variant(uuid,text,text,text,text,text,text,text,text,bigint,bigint,integer,integer),
  app_private.record_sale(uuid,uuid,jsonb,text,bigint,date,integer,uuid),
  app_private.cancel_sale(uuid,uuid,text), app_private.settle_receivable(uuid,uuid),
  public.create_organization(text), public.adjust_inventory(uuid,uuid,integer,text),
  public.add_product_variant(uuid,uuid,text,text,text,text,bigint,bigint,integer,integer),
  public.create_product_with_variant(uuid,text,text,text,text,text,text,text,text,bigint,bigint,integer,integer),
  public.record_sale(uuid,uuid,jsonb,text,bigint,date,integer,uuid),
  public.cancel_sale(uuid,uuid,text), public.settle_receivable(uuid,uuid)
  to authenticated;

create view public.inventory_positions with (security_invoker = true) as
select variant.*, variant.stock <= variant.minimum_stock as low_stock
from public.product_variants as variant;
revoke all on public.inventory_positions from public, anon, authenticated;
grant select on public.inventory_positions to authenticated;

create function public.finance_totals(p_organization_id uuid)
returns table (pending_cents bigint, overdue_cents bigint, confirmed_cents bigint, received_cents bigint)
language sql stable security invoker set search_path = '' as $$
  select
    coalesce(sum(amount_cents) filter (where status = 'pending' and due_date >= (now() at time zone 'America/Sao_Paulo')::date),0)::bigint,
    coalesce(sum(amount_cents) filter (where status = 'pending' and due_date < (now() at time zone 'America/Sao_Paulo')::date),0)::bigint,
    coalesce(sum(amount_cents) filter (where status = 'confirmed'),0)::bigint,
    coalesce(sum(amount_cents) filter (where status = 'received'),0)::bigint
  from public.receivables
  where organization_id = p_organization_id
$$;
revoke all on function public.finance_totals(uuid) from public, anon, authenticated;
grant execute on function public.finance_totals(uuid) to authenticated;
