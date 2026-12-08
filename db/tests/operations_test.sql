begin;

create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role, trama_runtime;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions;
select plan(17);

insert into public.identity_users (id,name,email,email_verified)
select id, 'QA User', id::text || '@example.test', true
from (values
  ('81500000-0000-4000-8000-000000000001'::uuid),
  ('81500000-0000-4000-8000-000000000002'::uuid),
  ('81500000-0000-4000-8000-000000000003'::uuid)
) as fixture(id);
insert into public.organizations (id,name,slug) values
  ('82500000-0000-4000-8000-000000000001','Operations Store A','operations-store-a'),
  ('82500000-0000-4000-8000-000000000002','Operations Store B','operations-store-b');
insert into public.organization_members (organization_id,user_id,role) values
  ('82500000-0000-4000-8000-000000000001','81500000-0000-4000-8000-000000000001','owner'),
  ('82500000-0000-4000-8000-000000000001','81500000-0000-4000-8000-000000000002','stock'),
  ('82500000-0000-4000-8000-000000000002','81500000-0000-4000-8000-000000000003','owner');
insert into public.products (id,organization_id,name) values
  ('84500000-0000-4000-8000-000000000001','82500000-0000-4000-8000-000000000001','Jaqueta Teste');
insert into public.product_variants (id,organization_id,product_id,sku,color,size,cost_cents,price_cents,stock,minimum_stock) values
  ('85500000-0000-4000-8000-000000000001','82500000-0000-4000-8000-000000000001','84500000-0000-4000-8000-000000000001','OPS-JQ','Preto','P',2500,5001,5,2);
insert into public.suppliers (id,organization_id,name) values
  ('86500000-0000-4000-8000-000000000001','82500000-0000-4000-8000-000000000001','Fornecedor Teste A'),
  ('86500000-0000-4000-8000-000000000002','82500000-0000-4000-8000-000000000002','Fornecedor Teste B');

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"81500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';

select is((select count(*) from public.suppliers),1::bigint,'supplier list observes tenant RLS');
select throws_ok($$select public.create_purchase_order(
  '82500000-0000-4000-8000-000000000001','87500000-0000-4000-8000-000000000001',
  '86500000-0000-4000-8000-000000000002', current_date, current_date,
  '[{"variant_id":"85500000-0000-4000-8000-000000000001","quantity":3,"unit_cost_cents":2499}]'
)$$,'22023',null,'purchase cannot link a supplier from another tenant');
select lives_ok($$select public.create_purchase_order(
  '82500000-0000-4000-8000-000000000001','87500000-0000-4000-8000-000000000001',
  '86500000-0000-4000-8000-000000000001', current_date, current_date,
  '[{"variant_id":"85500000-0000-4000-8000-000000000001","quantity":3,"unit_cost_cents":2499}]'
)$$,'purchase creates a pending order');
select is((select stock from public.product_variants where sku = 'OPS-JQ'),5,'pending purchase keeps original stock');
select is((select count(*) from public.payables),0::bigint,'pending purchase creates no payable yet');

set local "request.jwt.claims" to '{"sub":"81500000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select throws_ok($$select public.close_purchase_order(
  '82500000-0000-4000-8000-000000000001',(select id from public.purchase_orders),true
)$$,'42501',null,'stock role may not cancel purchase');
select lives_ok($$select public.close_purchase_order(
  '82500000-0000-4000-8000-000000000001',(select id from public.purchase_orders),false
)$$,'stock role can receive purchase');
select lives_ok($$select public.close_purchase_order(
  '82500000-0000-4000-8000-000000000001',(select id from public.purchase_orders),false
)$$,'receiving the same order is idempotent');
select is((select count(*) from public.payables),0::bigint,'stock role may not read purchase-related payables');

set local "request.jwt.claims" to '{"sub":"81500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is((select stock from public.product_variants where sku = 'OPS-JQ'),8,'stock incremented exactly once');
select is((select amount_cents from public.payables),7497::bigint,'linked expense matches purchase total in cents');
select is((select count(*) from public.inventory_movements where purchase_order_id is not null),1::bigint,'purchase has one inventory movement per variation');
select throws_ok($$select public.close_payable(
  '82500000-0000-4000-8000-000000000001',(select id from public.payables),null,null,true
)$$,'22023',null,'payable tied to received goods cannot be cancelled separately');
select lives_ok($$select public.close_payable(
  '82500000-0000-4000-8000-000000000001',(select id from public.payables),
  (now() at time zone 'America/Sao_Paulo')::date,'Referência local',false
)$$,'confirmed payment updates the store ledger');
select is((select paid_cents from public.cash_flow_month('82500000-0000-4000-8000-000000000001',(now() at time zone 'America/Sao_Paulo')::date)),
  7497::bigint,'cash flow includes expenses paid in São Paulo reporting month');

do $$
begin
  perform public.record_sale('82500000-0000-4000-8000-000000000001',null,
    '[{"variant_id":"85500000-0000-4000-8000-000000000001","quantity":1}]',
    'pix',0,null,1,'87500000-0000-4000-8000-000000000002');
end $$;
reset role;
update public.receivables set available_at = now() + interval '1 month', net_amount_cents = 4900
where organization_id = '82500000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select received_cents from public.cash_flow_month('82500000-0000-4000-8000-000000000001',
    ((now() + interval '1 month') at time zone 'America/Sao_Paulo')::date)),
  0::bigint,'unreleased funds are not a realized receipt');
select is((select expected_cents from public.cash_flow_month('82500000-0000-4000-8000-000000000001',
    ((now() + interval '1 month') at time zone 'America/Sao_Paulo')::date)),
  4900::bigint,'unreleased funds contribute net value in their expected payout month');

select * from finish();
rollback;
