begin;
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role, trama_runtime;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions;
select plan(15);

insert into public.identity_users (id,name,email,email_verified)
select id, 'QA User', id::text || '@example.test', true
from (values
  ('91500000-0000-4000-8000-000000000001'::uuid),
  ('91500000-0000-4000-8000-000000000002'::uuid)
) as fixture(id);
update public.identity_users set two_factor_enabled = true where id = '91500000-0000-4000-8000-000000000001';
insert into public.identity_sessions (id,user_id,token,expires_at,mfa_verified_at) values
  ('91700000-0000-4000-8000-000000000001','91500000-0000-4000-8000-000000000001','qa-platform-token',now() + interval '1 hour',now()),
  ('91700000-0000-4000-8000-000000000003','91500000-0000-4000-8000-000000000001','qa-platform-no-mfa',now() + interval '1 hour',null);
insert into public.organizations (id,name,slug)
values ('92500000-0000-4000-8000-000000000001','Store Platform QA','store-platform-qa');
insert into public.organization_members (organization_id,user_id,role)
values ('92500000-0000-4000-8000-000000000001','91500000-0000-4000-8000-000000000002','owner');
insert into public.customers (organization_id,name)
values ('92500000-0000-4000-8000-000000000001','Private Store QA Customer');
insert into app_private.platform_admins (user_id) values ('91500000-0000-4000-8000-000000000001');

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"91500000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is(public.has_platform_access(),false,'Tenant ownership does not confer global administration');
select is(public.organization_platform_subscription('92500000-0000-4000-8000-000000000001')->>'plan','Piloto','Store owner sees their pilot plan');
select throws_ok($$select public.platform_overview(0)$$,'42501',null,'Tenant owner cannot read platform metadata');
select throws_ok($$select * from app_private.platform_admins$$,'42501',null,'Tenant owner cannot read administrator allowlist');

set local "request.jwt.claims" to '{"sub":"91500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1","session_id":"91700000-0000-4000-8000-000000000001"}';
select is(public.has_platform_access(),false,'Allowlisted operator needs an AAL2 token');
set local "request.jwt.claims" to '{"sub":"91500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"91700000-0000-4000-8000-000000000002"}';
select is(public.has_platform_access(),false,'Allowlisted operator needs a live session');
set local "request.jwt.claims" to '{"sub":"91500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"91700000-0000-4000-8000-000000000003"}';
select is(public.has_platform_access(),false,'A live session must have completed its own MFA challenge');
set local "request.jwt.claims" to '{"sub":"91500000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2","session_id":"91700000-0000-4000-8000-000000000001"}';
select is(public.has_platform_access(),true,'Allowlisted operator with session and verified TOTP can administer');
select ok(public.platform_overview(0) ? 'organizations','Platform overview returns organization metadata');
select is((select count(*) from public.customers),0::bigint,'Operator cannot read tenant business records');
select lives_ok($$select public.save_platform_plan('quality','Quality Test',30,24900,'Verified change')$$,'Operator configures plan metadata');
select lives_ok($$select public.assign_platform_plan('92500000-0000-4000-8000-000000000001','quality','Verified change')$$,'Operator assigns a plan');
select lives_ok($$select public.change_platform_organization_status('92500000-0000-4000-8000-000000000001','active','suspended','Verified change')$$,'Operator suspends a tenant');
select throws_ok($$select public.change_platform_organization_status('92500000-0000-4000-8000-000000000001','active','cancelled','Verified change')$$,'22023',null,'Stale organization status cannot overwrite a later decision');

reset role;
select is((select count(*) from app_private.platform_audit where actor_id = '91500000-0000-4000-8000-000000000001'),3::bigint,'All three operator changes recorded in audit');

select * from finish();
rollback;
