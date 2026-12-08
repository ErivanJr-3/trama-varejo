begin;

create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role, trama_runtime;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions;
select plan(12);

select ok(pg_has_role('trama_runtime','authenticated','SET'),
  'server can assume the authenticated role in a transaction');
select ok(pg_has_role('trama_runtime','service_role','SET'),
  'server can assume the worker role in a transaction');
select ok(not pg_has_role('trama_runtime','authenticated','USAGE'),
  'server must explicitly scope requests to the authenticated role');
select ok(not pg_has_role('trama_runtime','service_role','USAGE'),
  'server must explicitly scope worker queries');
select ok(has_table_privilege('trama_runtime','public.identity_accounts','SELECT'),
  'Better Auth can check credentials using the server connection');
select ok(not has_table_privilege('trama_runtime','public.customers','SELECT'),
  'the connection has no unscoped tenant reads');
select ok(not has_table_privilege('authenticated','public.identity_accounts','SELECT'),
  'application sessions cannot read credentials');
select ok(not has_table_privilege('service_role','public.identity_accounts','SELECT'),
  'workers cannot read credentials');
select ok(not has_table_privilege('service_role','public.products','UPDATE'),
  'integration workers cannot alter the catalog');
select is((select rolbypassrls from pg_catalog.pg_roles where rolname = 'service_role'),false,
  'integration workers have table-specific policies instead of RLS bypass');

insert into public.identity_users (id,name,email,email_verified) values
  ('a1500000-0000-4000-8000-000000000001','Unverified QA','runtime-unverified@example.test',false),
  ('a1500000-0000-4000-8000-000000000002','Verified QA','runtime-verified@example.test',true);
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"a1500000-0000-4000-8000-000000000001","aal":"aal1"}';
select throws_ok($$select public.create_organization('Verification pending')$$,'42501',null,
  'unconfirmed accounts cannot onboard');
set local "request.jwt.claims" to '{"sub":"a1500000-0000-4000-8000-000000000002","aal":"aal1"}';
select lives_ok($$select public.create_organization('Verified QA store')$$,
  'a verified account can onboard');

select * from finish();
rollback;
