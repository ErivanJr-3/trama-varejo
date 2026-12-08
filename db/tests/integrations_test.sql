begin;
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role, trama_runtime;
create extension if not exists pgtap with schema extensions;
set local search_path = public,extensions;
select plan(37);

insert into public.identity_users (id,name,email,email_verified)
select id, 'QA User', id::text || '@example.test', true
from (values
  ('51500000-0000-4000-8000-000000000001'::uuid),
  ('51500000-0000-4000-8000-000000000002'::uuid)
) as fixture(id);
insert into public.organizations (id,name,slug) values
  ('52500000-0000-4000-8000-000000000001','Integrações A','test-integrations-a'),
  ('52500000-0000-4000-8000-000000000002','Integrações B','test-integrations-b');
insert into public.organization_members (organization_id,user_id,role) values
  ('52500000-0000-4000-8000-000000000001','51500000-0000-4000-8000-000000000001','owner'),
  ('52500000-0000-4000-8000-000000000002','51500000-0000-4000-8000-000000000002','owner');
insert into public.customers (id,organization_id,name,document,whatsapp,contact_consent) values
  ('53500000-0000-4000-8000-000000000001','52500000-0000-4000-8000-000000000001','Customer A','52998224725','11999991234',true);
insert into public.sales (id,organization_id,customer_id,seller_id,total_cents,discount_cents,payment_method,request_id,request_details)
values ('54500000-0000-4000-8000-000000000001','52500000-0000-4000-8000-000000000001',
  '53500000-0000-4000-8000-000000000001','51500000-0000-4000-8000-000000000001',10000,0,'boleto',gen_random_uuid(),'{}');
insert into public.receivables (id,organization_id,sale_id,customer_id,amount_cents,due_date,payment_method,installment_number)
values ('55500000-0000-4000-8000-000000000001','52500000-0000-4000-8000-000000000001','54500000-0000-4000-8000-000000000001',
  '53500000-0000-4000-8000-000000000001',10000,current_date+7,'boleto',1);

set local role service_role;
select throws_ok($$select public.save_integration(
  '52500000-0000-4000-8000-000000000001','asaas','sandbox','test-wallet',
  '{}','test-ciphertext','51500000-0000-4000-8000-000000000002'
)$$,'P0001',null,'foreign organization owner cannot save integration');
select lives_ok($$select public.save_integration(
  '52500000-0000-4000-8000-000000000001','asaas','sandbox','test-wallet',
  '{}','test-ciphertext','51500000-0000-4000-8000-000000000001'
)$$,'owner can connect a verified Asaas wallet');
select lives_ok($$select public.save_integration(
  '52500000-0000-4000-8000-000000000001','whatsapp','cloud','test-number',
  '{}','test-ciphertext','51500000-0000-4000-8000-000000000001'
)$$,'owner can connect a verified WhatsApp number');
select throws_ok($$select public.save_integration(
  '52500000-0000-4000-8000-000000000002','asaas','sandbox','test-wallet',
  '{}','other-ciphertext','51500000-0000-4000-8000-000000000002'
)$$,'23505',null,'another organization cannot bind the same provider wallet');
select throws_ok($$select public.enqueue_boleto(
  '52500000-0000-4000-8000-000000000001','55500000-0000-4000-8000-000000000001',
  '51500000-0000-4000-8000-000000000002'
)$$,'P0001',null,'foreign user cannot enqueue a boleto');
select lives_ok($$select public.enqueue_boleto(
  '52500000-0000-4000-8000-000000000001','55500000-0000-4000-8000-000000000001',
  '51500000-0000-4000-8000-000000000001'
)$$,'authorized user schedules boleto issuance');
select is(public.enqueue_boleto(
  '52500000-0000-4000-8000-000000000001','55500000-0000-4000-8000-000000000001',
  '51500000-0000-4000-8000-000000000001'
),(select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
  'repeated issuance returns the original boleto');
select is((select count(*) from public.background_jobs where organization_id='52500000-0000-4000-8000-000000000001' and kind='issue_boleto'),
  1::bigint,'repeated issuance creates one durable job');
select throws_ok($$select public.set_integration_enabled(
  '52500000-0000-4000-8000-000000000001','asaas',false,'51500000-0000-4000-8000-000000000002'
)$$,'P0001',null,'foreign organization owner cannot pause outbound requests');
select lives_ok($$select public.set_integration_enabled(
  '52500000-0000-4000-8000-000000000001','asaas',false,'51500000-0000-4000-8000-000000000001'
)$$,'owner can pause outbound Asaas requests');
select ok(not public.reserve_boleto_submission('52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),'remote-customer'),
  'paused integration cannot reserve a remote POST attempt');
select lives_ok($$select public.set_integration_enabled(
  '52500000-0000-4000-8000-000000000001','asaas',true,'51500000-0000-4000-8000-000000000001'
)$$,'owner can resume outbound Asaas requests');
select ok(public.reserve_boleto_submission('52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),'remote-customer'),
  'first worker reserves the one remote POST attempt');
select ok(not public.reserve_boleto_submission('52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),'remote-customer'),
  'another worker cannot repeat the external payment attempt');
select throws_ok($$update public.receivables set status='cancelled' where id='55500000-0000-4000-8000-000000000001'$$,
  'P0001',null,'in-flight boleto blocks independent cancellation');

select throws_ok($$select public.set_automation_rule(
  '52500000-0000-4000-8000-000000000001','issued','boleto_emitido','pt_BR',true,'51500000-0000-4000-8000-000000000002'
)$$,'P0001',null,'foreign organization owner cannot write automation rules');
select lives_ok($$select public.set_automation_rule(
  '52500000-0000-4000-8000-000000000001','issued','boleto_emitido','pt_BR',true,'51500000-0000-4000-8000-000000000001'
)$$,'authorized owner configures the template');
insert into public.automation_rules (organization_id,step,template_name,enabled) values
  ('52500000-0000-4000-8000-000000000001','due','boleto_vence_hoje',true),
  ('52500000-0000-4000-8000-000000000001','paid','boleto_pago',true);
select throws_ok($$select public.apply_boleto_snapshot(
  '52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
  'remote-payment','wrong-customer','PENDING',false,10000,9900,current_date+7,null,null,
  'https://sandbox.asaas.com/i/fixture',null,null,null,now(),false
)$$,'P0001',null,'remote customer mismatches fail closed');
select lives_ok($$select public.apply_boleto_snapshot(
  '52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
  'remote-payment','remote-customer','PENDING',false,10000,9900,current_date+7,null,null,
  'https://sandbox.asaas.com/i/fixture',null,null,null,now(),false
)$$,'validated provider snapshot records the boleto and schedules follow-up');
select is((select count(*) from public.whatsapp_messages where organization_id='52500000-0000-4000-8000-000000000001' and status='scheduled'),
  2::bigint,'pending receivable schedules issuance and due date messages');
do $$begin
  perform public.ingest_integration_event('52500000-0000-4000-8000-000000000001','asaas','event-one','PAYMENT_RECEIVED','{}');
  perform public.ingest_integration_event('52500000-0000-4000-8000-000000000001','asaas','event-one','PAYMENT_RECEIVED','{}');
end$$;
select is((select count(*) from public.webhook_events where organization_id='52500000-0000-4000-8000-000000000001'),
  1::bigint,'duplicate provider event is persisted once');
select is((select count(*) from public.background_jobs where organization_id='52500000-0000-4000-8000-000000000001' and kind='webhook_asaas'),
  1::bigint,'duplicate provider event enqueues one worker job');
select lives_ok($$select public.apply_boleto_snapshot(
  '52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
  'remote-payment','remote-customer','RECEIVED',false,10000,9900,current_date+7,now(),now(),
  'https://sandbox.asaas.com/i/fixture',null,null,null,now()+interval '1 second',false
)$$,'canonical provider receipt updates the receivable and scheduling transactionally');
select is((select status from public.receivables where id='55500000-0000-4000-8000-000000000001'),'received',
  'provider receipt changes receivable status');
select is((select count(*) from public.whatsapp_messages where organization_id='52500000-0000-4000-8000-000000000001' and status='cancelled'),
  2::bigint,'paid boleto cancels incompatible reminders');
select is((select count(*) from public.whatsapp_messages where organization_id='52500000-0000-4000-8000-000000000001' and status='scheduled' and step='paid'),
  1::bigint,'payment queues one confirmation');
select lives_ok($$select public.apply_boleto_snapshot(
  '52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
  'remote-payment','remote-customer','PENDING',false,10000,9900,current_date+7,null,null,
  'https://sandbox.asaas.com/i/fixture',null,null,null,now()-interval '1 second',false
)$$,'a late pending snapshot exits idempotently');
select is((select remote_status from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
  'RECEIVED','a late pending snapshot cannot downgrade canonical status');
select throws_ok($$select public.schedule_boleto_reconciliation(
  '52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
  '51500000-0000-4000-8000-000000000002'
)$$,'P0001',null,'foreign organization owner cannot queue manual reconciliation');
select lives_ok($$select public.schedule_boleto_reconciliation(
  '52500000-0000-4000-8000-000000000001',
  (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
  '51500000-0000-4000-8000-000000000001'
)$$,'authorized owner schedules an explicit reconciliation');
do $$begin
  perform public.schedule_boleto_reconciliation(
    '52500000-0000-4000-8000-000000000001',
    (select id from public.bank_slips where receivable_id='55500000-0000-4000-8000-000000000001'),
    '51500000-0000-4000-8000-000000000001');
end$$;
select is((select count(*) from public.background_jobs where organization_id='52500000-0000-4000-8000-000000000001' and kind='sync_boleto'),
  1::bigint,'repeated reconciliation within one interval enqueues one job');
select throws_ok($$select public.cancel_automation_message(
  '52500000-0000-4000-8000-000000000001',
  (select id from public.whatsapp_messages where organization_id='52500000-0000-4000-8000-000000000001' and step='paid'),
  '51500000-0000-4000-8000-000000000002'
)$$,'P0001',null,'foreign organization owner cannot cancel the confirmation message');
select lives_ok($$select public.cancel_automation_message(
  '52500000-0000-4000-8000-000000000001',
  (select id from public.whatsapp_messages where organization_id='52500000-0000-4000-8000-000000000001' and step='paid'),
  '51500000-0000-4000-8000-000000000001'
)$$,'authorized owner cancels the scheduled confirmation message');
select is((select count(*) from public.background_jobs where organization_id='52500000-0000-4000-8000-000000000001'
  and kind='send_whatsapp' and state='pending'),0::bigint,'cancelled messages are removed from the pending queue');

reset role;
set local "request.jwt.claims" to '{"sub":"51500000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is((select count(*) from public.bank_slips),0::bigint,'foreign tenant cannot access financial documents');
select throws_ok($$select encrypted_data from public.integration_credentials$$,'42501',null,'ordinary users cannot read ciphertext');
select ok(not has_function_privilege(current_user,'public.claim_integration_jobs(integer)','EXECUTE'),
  'ordinary users cannot claim worker jobs');

reset role;
select * from finish();
rollback;
