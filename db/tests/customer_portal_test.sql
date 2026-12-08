begin;

create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role, trama_runtime;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions;
select plan(16);

insert into public.identity_users (id,name,email,email_verified)
select id, 'QA User', id::text || '@example.test', true
from (values
  ('61500000-0000-4000-8000-000000000001'::uuid),
  ('61500000-0000-4000-8000-000000000002'::uuid),
  ('61500000-0000-4000-8000-000000000003'::uuid)
) as fixture(id);
insert into public.organizations (id,name,slug) values
  ('62500000-0000-4000-8000-000000000001','Portal A','test-portal-a'),
  ('62500000-0000-4000-8000-000000000002','Portal B','test-portal-b');
insert into public.organization_members (organization_id,user_id,role) values
  ('62500000-0000-4000-8000-000000000001','61500000-0000-4000-8000-000000000001','owner'),
  ('62500000-0000-4000-8000-000000000002','61500000-0000-4000-8000-000000000002','owner'),
  ('62500000-0000-4000-8000-000000000001','61500000-0000-4000-8000-000000000003','seller');
insert into public.customers (id,organization_id,name) values
  ('63500000-0000-4000-8000-000000000001','62500000-0000-4000-8000-000000000001','Portal Customer One'),
  ('63500000-0000-4000-8000-000000000002','62500000-0000-4000-8000-000000000001','Portal Customer Two'),
  ('63500000-0000-4000-8000-000000000003','62500000-0000-4000-8000-000000000002','Portal Customer Three');
insert into public.sales (id,organization_id,customer_id,seller_id,total_cents,discount_cents,payment_method,request_id,request_details)
values
  ('64500000-0000-4000-8000-000000000001','62500000-0000-4000-8000-000000000001',
    '63500000-0000-4000-8000-000000000001','61500000-0000-4000-8000-000000000001',12345,0,'boleto',gen_random_uuid(),'{}'),
  ('64500000-0000-4000-8000-000000000002','62500000-0000-4000-8000-000000000001',
    '63500000-0000-4000-8000-000000000002','61500000-0000-4000-8000-000000000001',98765,0,'cash',gen_random_uuid(),'{}'),
  ('64500000-0000-4000-8000-000000000003','62500000-0000-4000-8000-000000000002',
    '63500000-0000-4000-8000-000000000003','61500000-0000-4000-8000-000000000002',56400,0,'cash',gen_random_uuid(),'{}');
insert into public.receivables (organization_id,sale_id,customer_id,amount_cents,due_date,payment_method,installment_number)
values ('62500000-0000-4000-8000-000000000001','64500000-0000-4000-8000-000000000001',
  '63500000-0000-4000-8000-000000000001',12345,current_date+2,'boleto',1);

set local role anon;
select ok(not has_function_privilege(current_user,'public.redeem_customer_portal_link(text,text)','EXECUTE'),
  'the anonymous database role cannot redeem a link');
select ok(not has_function_privilege(current_user,'public.customer_portal_statement(text)','EXECUTE'),
  'the anonymous database role cannot read the portal');

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"61500000-0000-4000-8000-000000000003","aal":"aal1"}';
select throws_ok($$select public.issue_customer_portal_link(
  '62500000-0000-4000-8000-000000000001','63500000-0000-4000-8000-000000000001',repeat('a',64))$$,
  '42501',null,'a seller cannot issue customer portal links');

set local "request.jwt.claims" to '{"sub":"61500000-0000-4000-8000-000000000001","aal":"aal1"}';
select throws_ok($$select public.issue_customer_portal_link(
  '62500000-0000-4000-8000-000000000002','63500000-0000-4000-8000-000000000003',repeat('a',64))$$,
  '42501',null,'owner cannot issue a link for another organization');
select throws_ok($$select public.issue_customer_portal_link(
  '62500000-0000-4000-8000-000000000001','63500000-0000-4000-8000-000000000003',repeat('a',64))$$,
  '22023',null,'owner cannot issue a link with a foreign customer in their organization');
select ok(public.issue_customer_portal_link(
  '62500000-0000-4000-8000-000000000001','63500000-0000-4000-8000-000000000001',repeat('a',64)) > now(),
  'owner can issue an expiring link');
select throws_ok($$select * from app_private.customer_portal_links$$,
  '42501',null,'staff cannot read portal token hashes');
select ok(public.issue_customer_portal_link(
  '62500000-0000-4000-8000-000000000001','63500000-0000-4000-8000-000000000002',repeat('e',64)) > now(),
  'owner can issue a link for a second customer');

reset role;
update app_private.customer_portal_links set expires_at = now() - interval '1 second' where token_hash = repeat('e',64);

set local role service_role;
select is(public.redeem_customer_portal_link(repeat('e',64),repeat('f',64)),false,'an expired link cannot be redeemed');
select is(public.redeem_customer_portal_link(repeat('a',64),repeat('c',64)),true,'a valid link is redeemable');
select is(public.redeem_customer_portal_link(repeat('a',64),repeat('d',64)),false,'a redeemed link cannot be replayed');
select is(public.customer_portal_statement(repeat('d',64)),null::jsonb,'an unrelated session hash yields no statement');
select is(public.customer_portal_statement(repeat('c',64))->>'customer_name','Portal Customer One','session is scoped to its customer');
select is(public.customer_portal_statement(repeat('c',64))->'sales'->0->>'total_cents','12345','statement contains the matching sale');
select is(jsonb_array_length(public.customer_portal_statement(repeat('c',64))->'sales'),1,'same-store and cross-store sales stay out of the statement');
select public.end_customer_portal_session(repeat('c',64));
select is(public.customer_portal_statement(repeat('c',64)),null::jsonb,'logout invalidates the database session');

select * from finish();
rollback;
