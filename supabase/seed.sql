-- Dados sintéticos para desenvolvimento local. O deploy usa apenas as migrations.
-- A conta recebe senha aleatória. Para login manual, defina a senha pelo Auth Admin local.
create extension if not exists pgcrypto with schema extensions;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token,
  email_change, email_change_token_new, email_change_token_current, reauthentication_token,
  phone_change, phone_change_token, created_at, updated_at
)
values (
  'b051c41a-b72f-4cdf-b44e-22ad36467042', '00000000-0000-0000-0000-000000000000',
  'authenticated','authenticated','marina@example.test',
  extensions.crypt(gen_random_uuid()::text,extensions.gen_salt('bf',10)),now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Marina Costa","name":"Marina Costa"}',
  '','','','','','','','',now(),now()
);
insert into auth.identities (provider_id,user_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
values (
  'b051c41a-b72f-4cdf-b44e-22ad36467042', 'b051c41a-b72f-4cdf-b44e-22ad36467042',
  '{"sub":"b051c41a-b72f-4cdf-b44e-22ad36467042","email":"marina@example.test","email_verified":true}',
  'email',now(),now(),now()
);
insert into public.organizations (id,name,slug)
values ('3a46b8b4-0e73-4eee-9d1c-72044f53261b','Ateliê Aurora','atelie-aurora');
insert into public.organization_members (organization_id,user_id,role)
values ('3a46b8b4-0e73-4eee-9d1c-72044f53261b','b051c41a-b72f-4cdf-b44e-22ad36467042','owner');

insert into public.customers (id,organization_id,name,email,status)
select md5('demo-customer-' || i)::uuid,'3a46b8b4-0e73-4eee-9d1c-72044f53261b'::uuid,
       n.name,'cliente' || i || '@example.test','active'
from unnest(array[
  'Beatriz Almeida','Lucas Martins','Camila Ferreira','Amanda Rocha','Rafael Gomes',
  'Gabriela Nunes','Juliana Ribeiro','Pedro Lima','Vitória Santos','Bruno Oliveira',
  'Isabela Monteiro','Alice Pereira','Helena Moreira','Nathália Pinto','Ana Clara Silva',
  'Sofia Carvalho','Marcela Freitas','Carolina Teixeira'
]) with ordinality as n(name,i);

insert into public.products (id,organization_id,name,category,brand)
select md5('demo-product-' || i)::uuid,'3a46b8b4-0e73-4eee-9d1c-72044f53261b'::uuid,name,category,'Aurora'
from (values
  (1,'Blazer Alfaiataria','Alfaiataria'),
  (2,'Camiseta Cotton','Camisetas'),
  (3,'Calça Wide Leg','Jeans'),
  (4,'Vestido Midi Linho','Vestidos'),
  (5,'Camisa Essencial','Camisas'),
  (6,'Saia Plissada','Saias'),
  (7,'Tricô Gola Alta','Tricô'),
  (8,'Calça Reta Alfaiataria','Alfaiataria'),
  (9,'Regata Canelada','Blusas'),
  (10,'Jaqueta Jeans','Jeans'),
  (11,'Shorts Linho','Shorts'),
  (12,'Cardigan Soft','Tricô')
) as p(i,name,category);

insert into public.product_variants (id,organization_id,product_id,sku,color,size,cost_cents,price_cents,stock,minimum_stock)
select md5('demo-variant-' || i)::uuid,'3a46b8b4-0e73-4eee-9d1c-72044f53261b'::uuid,
  md5('demo-product-' || i)::uuid,'AUR-' || lpad(i::text,3,'0'),color,size,cost,price,stock,5
from (values
  (1,'Preto','M',10500,28990,16),
  (2,'Off-white','M',3600,8990,29),
  (3,'Azul Médio','40',8900,21990,3),
  (4,'Areia','P',13000,32990,8),
  (5,'Branco','P',6500,15990,23),
  (6,'Chocolate','M',7600,18990,2),
  (7,'Cinza','G',9500,22990,11),
  (8,'Chumbo','42',9400,21990,16),
  (9,'Preto','M',2800,7990,4),
  (10,'Azul Médio','G',11800,29990,10),
  (11,'Areia','38',6700,16990,2),
  (12,'Creme','M',9800,23990,13)
) as v(i,color,size,cost,price,stock);

-- Add a second size for each style to exercise variant lookup.
insert into public.product_variants (id,organization_id,product_id,sku,color,size,cost_cents,price_cents,stock,minimum_stock)
select md5('demo-extra-variant-' || id)::uuid,organization_id,product_id,sku || '-X',color,
  case when size in ('38','40','42') then '44' else 'GG' end,cost_cents,price_cents,stock + 9,5
from public.product_variants;

do $$
declare
  org_id constant uuid := '3a46b8b4-0e73-4eee-9d1c-72044f53261b';
  owner_id constant uuid := 'b051c41a-b72f-4cdf-b44e-22ad36467042';
  today constant date := (now() at time zone 'America/Sao_Paulo')::date;
  month_start date;
  sale_time timestamptz;
  sale_id uuid;
  item_id uuid;
  buyer_id uuid;
  item_index integer;
  item_quantity integer;
  total bigint;
  method text;
  payment_status text;
  due date;
  price bigint;
  cost bigint;
  month_sales integer;
  months_ago integer;
  n integer;
begin
  -- A varied local history for working filters and charts.
  for months_ago in reverse 5..0 loop
    month_start := (date_trunc('month',today)::date - make_interval(months => months_ago))::date;
    month_sales := (array[54,88,67,110,90,124])[6 - months_ago];
    for n in 1..month_sales loop
      sale_id := md5('demo-sale-' || months_ago || '-' || n)::uuid;
      buyer_id := md5('demo-customer-' || (1 + mod(n * 5 + months_ago,18)))::uuid;
      item_index := 1 + mod(n * 11 + months_ago * 5,12);
      item_id := md5('demo-variant-' || item_index)::uuid;
      item_quantity := 1 + mod(n,3);
      sale_time := least(
        (month_start + mod(n * 17,27) + time '12:00') at time zone 'America/Sao_Paulo',
        now() - make_interval(mins => month_sales - n + 1)
      );
      select v.cost_cents,v.price_cents into cost,price from public.product_variants as v where id = item_id;
      total := item_quantity * price;
      method := (array['pix','credit_card','boleto','cash','debit_card','pix','credit_card','boleto'])[1 + mod(n,8)];
      due := case when method = 'boleto' then (sale_time at time zone 'America/Sao_Paulo')::date + 7 else sale_time::date end;
      if months_ago = 0 and method = 'boleto' and mod(n,3) = 0 then
        due := today - (1 + mod(n,15));
        sale_time := greatest((due - 7 + time '12:00') at time zone 'America/Sao_Paulo',
          (month_start + time '08:00') at time zone 'America/Sao_Paulo');
        due := greatest(due,(sale_time at time zone 'America/Sao_Paulo')::date);
      end if;
      payment_status := case
        when method = 'boleto' and (months_ago = 0 or mod(n,7) = 0) then 'pending'
        when method = 'credit_card' and months_ago = 0 and mod(n,3) = 1 then 'confirmed'
        else 'received'
      end;
      insert into public.sales
        (id,organization_id,customer_id,seller_id,total_cents,discount_cents,payment_method,request_id,request_details,created_at)
      values (sale_id,org_id,buyer_id,owner_id,total,0,method,gen_random_uuid(),'{}',sale_time);
      insert into public.sale_items
        (organization_id,sale_id,variant_id,quantity,unit_price_cents,unit_cost_cents)
      values (org_id,sale_id,item_id,item_quantity,price,cost);
      insert into public.inventory_movements (organization_id,variant_id,quantity,kind,reason,user_id,sale_id,created_at)
      values (org_id,item_id,-item_quantity,'sale','Venda de demonstração',owner_id,sale_id,sale_time);
      insert into public.receivables
        (organization_id,sale_id,customer_id,amount_cents,due_date,status,payment_method,installment_number,paid_at,available_at,created_at)
      values (org_id,sale_id,buyer_id,total,due,payment_status,method,1,
        case when payment_status in ('received','confirmed') then sale_time end,
        case when payment_status = 'received' then sale_time end,sale_time);
    end loop;
  end loop;

  -- The initial entry reconciles the movement ledger with remaining demo stock.
  insert into public.inventory_movements (organization_id,variant_id,quantity,kind,reason,user_id,created_at)
  select org_id,v.id,v.stock - coalesce(sum(m.quantity),0),'entry','Saldo inicial de demonstração',owner_id,
         (today - interval '6 months') at time zone 'America/Sao_Paulo'
  from public.product_variants as v
  left join public.inventory_movements as m on m.organization_id = v.organization_id and m.variant_id = v.id
  where v.organization_id = org_id
  group by v.id,v.stock;
end
$$;
