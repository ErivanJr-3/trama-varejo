begin;

create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role, trama_runtime;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

set local role anon;
select ok(
  not has_function_privilege(current_user, 'public.register_demo_request(text,text,text)', 'EXECUTE'),
  'anonymous users cannot call the request RPC'
);
reset role;

set local role authenticated;
select throws_ok(
  $$select * from public.demo_requests$$,
  '42501', null, 'authenticated users cannot read demo request contacts'
);
reset role;

set local role service_role;
select ok(public.register_demo_request(' First@Example.Test ', 'Loja', repeat('f', 64)), 'request is registered');
select ok(public.register_demo_request('first@example.test', 'Loja', repeat('c', 64)), 'repeated request is idempotent');
select is((select count(*) from public.demo_requests where email = 'first@example.test'), 1::bigint, 'contact is normalized and unique');
select ok(not public.register_demo_request('invalid@example.test', 'Loja', 'invalid'), 'invalid fingerprint is rejected');
select is((
  select count(*) from generate_series(1, 7) as request(index)
  where public.register_demo_request('demo-test-' || index || '@example.test', 'Loja', repeat('f', 64))
), 7::bigint, 'up to eight new contacts can be registered in an hour per fingerprint');
select ok(not public.register_demo_request('limited@example.test', 'Loja', repeat('f', 64)), 'rate applies across different email addresses');
reset role;

select * from finish();
rollback;
