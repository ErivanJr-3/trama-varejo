begin;

create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role, trama_runtime;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions;
select plan(30);

insert into public.identity_users (id,name,email,email_verified)
select id, 'QA User', id::text || '@example.test', true
from (values
  ('41500000-0000-4000-8000-000000000001'::uuid),
  ('41500000-0000-4000-8000-000000000002'::uuid),
  ('41500000-0000-4000-8000-000000000003'::uuid)
) as fixture(id);
insert into public.organizations (id,name,slug) values
  ('42500000-0000-4000-8000-000000000001','Test Store A','test-store-a'),
  ('42500000-0000-4000-8000-000000000002','Test Store B','test-store-b');
insert into public.organization_members (organization_id,user_id,role) values
  ('42500000-0000-4000-8000-000000000001','41500000-0000-4000-8000-000000000001','owner'),
  ('42500000-0000-4000-8000-000000000002','41500000-0000-4000-8000-000000000002','owner'),
  ('42500000-0000-4000-8000-000000000001','41500000-0000-4000-8000-000000000003','seller');
insert into public.customers (id,organization_id,name) values
  ('43500000-0000-4000-8000-000000000001','42500000-0000-4000-8000-000000000001','Test Customer A'),
  ('43500000-0000-4000-8000-000000000002','42500000-0000-4000-8000-000000000002','Test Customer B');
insert into public.products (id,organization_id,name) values
  ('44500000-0000-4000-8000-000000000001','42500000-0000-4000-8000-000000000001','Test Product A'),
  ('44500000-0000-4000-8000-000000000002','42500000-0000-4000-8000-000000000002','Test Product B');
insert into public.product_variants (id,organization_id,product_id,sku,color,size,cost_cents,price_cents,stock,minimum_stock) values
  ('45500000-0000-4000-8000-000000000001','42500000-0000-4000-8000-000000000001','44500000-0000-4000-8000-000000000001','A','Preto','P',2500,5001,5,2),
  ('45500000-0000-4000-8000-000000000002','42500000-0000-4000-8000-000000000002','44500000-0000-4000-8000-000000000002','B','Branco','M',2500,5880,10,2);

set local role anon;
select throws_ok(
  $$select * from public.customers$$,
  '42501',null,
  'anonymous records cannot be read'
);
-- Check function grants directly because the Supabase image can crash on a denied EXECUTE.
-- https://github.com/supabase/supautils/issues/214
select ok(not has_function_privilege(current_user,'public.create_organization(text)','EXECUTE'),'anonymous cannot onboard');
reset role;

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"41500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is((select count(*) from public.customers),1::bigint,'owner only reads own customers');
select is((select count(*) from public.inventory_positions),1::bigint,'inventory view preserves RLS');
select is((select count(*) from public.organizations),1::bigint,'owner only reads own organization');
with changed as (
  update public.customers set name = 'Cross-tenant edit' where id = '43500000-0000-4000-8000-000000000002' returning id
)
select is(
  (select count(*) from changed),
  0::bigint,
  'owner cannot change another tenant customer'
);
select throws_ok(
  $$insert into public.customers (organization_id,name) values ('42500000-0000-4000-8000-000000000002','Wrong tenant')$$,
  '42501',null,'cross-tenant insert is blocked'
);
select throws_ok(
  $$update public.customers set organization_id = '42500000-0000-4000-8000-000000000002'$$,
  '42501',null,'tenant reassignment is blocked'
);
select throws_ok(
  $$update public.product_variants set stock = 1000$$,
  '42501',null,'stock cannot bypass transactional movement'
);
select throws_ok(
  $$select public.adjust_inventory('42500000-0000-4000-8000-000000000001','45500000-0000-4000-8000-000000000002',10,'Cross-tenant edit')$$,
  '22023',null,'cross-tenant inventory RPC cannot adjust known foreign UUID'
);
select throws_ok(
  $$select public.add_product_variant('42500000-0000-4000-8000-000000000001','44500000-0000-4000-8000-000000000002','MAL','', 'Blue','M',1,1,1,0)$$,
  '23503',null,'variant foreign key rejects product from another tenant'
);
select throws_ok(
  $$select public.record_sale('42500000-0000-4000-8000-000000000001','43500000-0000-4000-8000-000000000002','[{"variant_id":"45500000-0000-4000-8000-000000000001","quantity":2}]'::jsonb,'pix',0,null,1,gen_random_uuid())$$,
  '22023',null,'cannot link a sale to another tenant customer'
);
select throws_ok(
  $$select public.record_sale('42500000-0000-4000-8000-000000000001','43500000-0000-4000-8000-000000000001','[{"variant_id":"45500000-0000-4000-8000-000000000001","quantity":6}]'::jsonb,'pix',0,null,1,gen_random_uuid())$$,
  '22023',null,'insufficient stock leaves no confirmed sale'
);
select is((select count(*) from public.sales),0::bigint,'failed checkout writes no sale');

select lives_ok(
  $$select public.record_sale(
      '42500000-0000-4000-8000-000000000001','43500000-0000-4000-8000-000000000001',
      '[{"variant_id":"45500000-0000-4000-8000-000000000001","quantity":2}]'::jsonb,
      'boleto',1,current_date+1,3,'46500000-0000-4000-8000-000000000001'
    )$$,
  'installment sale writes stock and payment obligations atomically'
);
select lives_ok(
  $$select public.record_sale(
      '42500000-0000-4000-8000-000000000001','43500000-0000-4000-8000-000000000001',
      '[{"variant_id":"45500000-0000-4000-8000-000000000001","quantity":1},{"variant_id":"45500000-0000-4000-8000-000000000001","quantity":1}]'::jsonb,
      'boleto',1,current_date+1,3,'46500000-0000-4000-8000-000000000001'
    )$$,
  'equivalent repeated sale uses normalized idempotency key'
);
select throws_ok(
  $$select public.record_sale(
      '42500000-0000-4000-8000-000000000001','43500000-0000-4000-8000-000000000001',
      '[{"variant_id":"45500000-0000-4000-8000-000000000001","quantity":1}]'::jsonb,
      'boleto',1,current_date+1,3,'46500000-0000-4000-8000-000000000001'
    )$$,
  '22023',null,'different payload on same key is rejected'
);
select is((select stock from public.product_variants where sku = 'A'),3,'stock debited only once');
select is(
  (select array_agg(amount_cents order by installment_number) from public.receivables),
  array[3334,3334,3333]::bigint[],
  'installment cents sum precisely to sale total'
);
select throws_ok(
  $$select public.settle_receivable('42500000-0000-4000-8000-000000000001',(select id from public.receivables limit 1))$$,
  '22023',null,'manual payment confirmation cannot settle boleto'
);
select lives_ok(
  $$select public.cancel_sale('42500000-0000-4000-8000-000000000001',(select id from public.sales limit 1),'Cancelamento local')$$,
  'offline boleto draft can be cancelled safely'
);
select is((select stock from public.product_variants where sku = 'A'),5,'cancelled sale restores stock');
select is((select count(*) from public.receivables where status = 'cancelled'),3::bigint,'cancellation also updates pending installments');
select throws_ok($$update public.audit_logs set details = '{}'::jsonb$$,'42501',null,'authenticated users cannot rewrite audit');
set local "request.jwt.claims" to '{"sub":"41500000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1","user_metadata":{"role":"owner"}}';
select is((select count(*) from public.sales),0::bigint,'seller cannot access another seller sales');
select throws_ok(
  $$select public.adjust_inventory('42500000-0000-4000-8000-000000000001','45500000-0000-4000-8000-000000000001',2,'Por ajuste')$$,
  '42501',null,'seller cannot elevate permissions with user metadata'
);

reset role;
update public.identity_users set two_factor_enabled = true where id = '41500000-0000-4000-8000-000000000001';
insert into public.identity_sessions (id,user_id,token,expires_at,mfa_verified_at)
values ('47500000-0000-4000-8000-000000000001','41500000-0000-4000-8000-000000000001',
  'qa-core-mfa-session',now() + interval '1 hour',now());
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"41500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is((select count(*) from public.customers),0::bigint,'AAL1 session cannot bypass verified MFA in database queries');
select throws_ok(
  $$select public.create_organization('Test unverified MFA')$$,'42501',null,
  'AAL1 session cannot access a protected RPC when MFA is verified'
);
set local "request.jwt.claims" to '{"sub":"41500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"47500000-0000-4000-8000-000000000001"}';
select is((select count(*) from public.customers),1::bigint,'AAL2 session restores authorized access');
reset role;
update public.organization_members set status = 'inactive'
where organization_id = '42500000-0000-4000-8000-000000000001' and user_id = '41500000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*) from public.customers),0::bigint,'inactive membership takes effect with an existing session');

select * from finish();
rollback;
