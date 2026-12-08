begin;
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role, trama_runtime;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions;
select plan(6);

insert into public.identity_users (id,name,email,email_verified)
select id, 'QA User', id::text || '@example.test', true
from (values
  ('81500000-0000-4000-8000-000000000001'::uuid),
  ('81500000-0000-4000-8000-000000000002'::uuid)
) as fixture(id);
insert into public.organizations (id,name,slug) values
  ('82500000-0000-4000-8000-000000000001','Relatórios QA','reports-qa'),
  ('82500000-0000-4000-8000-000000000002','Outra Loja QA','reports-other-qa');
insert into public.organization_members (organization_id,user_id,role) values
  ('82500000-0000-4000-8000-000000000001','81500000-0000-4000-8000-000000000001','owner'),
  ('82500000-0000-4000-8000-000000000001','81500000-0000-4000-8000-000000000002','stock');
insert into public.customers (id,organization_id,name) values
  ('83500000-0000-4000-8000-000000000001','82500000-0000-4000-8000-000000000001','Cliente QA');
insert into public.sales (id,organization_id,customer_id,seller_id,total_cents,discount_cents,payment_method,request_id,request_details)
values ('84500000-0000-4000-8000-000000000001','82500000-0000-4000-8000-000000000001','83500000-0000-4000-8000-000000000001',
  '81500000-0000-4000-8000-000000000001',3000,0,'store_credit',gen_random_uuid(),'{}');
insert into public.receivables (organization_id,sale_id,customer_id,amount_cents,due_date,payment_method,installment_number)
values
  ('82500000-0000-4000-8000-000000000001','84500000-0000-4000-8000-000000000001','83500000-0000-4000-8000-000000000001',
   1500,(now() at time zone 'America/Sao_Paulo')::date-9,'store_credit',1),
  ('82500000-0000-4000-8000-000000000001','84500000-0000-4000-8000-000000000001','83500000-0000-4000-8000-000000000001',
   1500,(now() at time zone 'America/Sao_Paulo')::date+20,'store_credit',2);

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"81500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is((public.dashboard_overview('82500000-0000-4000-8000-000000000001',7)#>>'{sales,value}')::integer,
  3000, 'Dashboard sums actual tenant sales');
select is(public.dashboard_overview('82500000-0000-4000-8000-000000000002',7),
  null::jsonb, 'Dashboard does not expose non-member organization aggregates');
select is((public.receivables_aging('82500000-0000-4000-8000-000000000001',25,0,15)->>'overdue')::integer,
  1500, 'Aging allocates the oldest installment to the 8–15 day band');
select is((public.receivables_aging('82500000-0000-4000-8000-000000000001',25,0,15)->>'open')::integer,
  3000, 'Aging includes future installments only in total open');
select is((public.receivables_aging('82500000-0000-4000-8000-000000000001',25,0,7)->>'total')::integer,
  0, 'Aging omits customers outside selected band');
set local "request.jwt.claims" to '{"sub":"81500000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is(public.receivables_aging('82500000-0000-4000-8000-000000000001',25,0,null),
  null::jsonb, 'Stock staff is not authorized to inspect arrears');

select * from finish();
rollback;
