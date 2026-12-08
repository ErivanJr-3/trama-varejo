create or replace function public.cash_flow_month(p_organization_id uuid, p_month date)
returns table (received_cents bigint, paid_cents bigint, expected_cents bigint, due_cents bigint)
language sql stable security invoker set search_path = '' as $$
  with dates as (
    select date_trunc('month', p_month::timestamp)::date as first_day,
      (date_trunc('month', p_month::timestamp) + interval '1 month')::date as next_month
  ),
  projected_receipts as (
    select r.status, coalesce(r.net_amount_cents, r.amount_cents) as amount,
      case when r.status = 'received' then coalesce(r.available_at, r.paid_at) end as released_at,
      case when r.status in ('received', 'confirmed')
        then coalesce((coalesce(r.available_at, case when r.status = 'received' then r.paid_at end)
          at time zone 'America/Sao_Paulo')::date, r.due_date)
        else r.due_date end as report_date
    from public.receivables r
    where r.organization_id = p_organization_id and r.status in ('received', 'pending', 'confirmed')
  ),
  receivable_totals as (
    select
      coalesce(sum(r.amount) filter (where r.released_at <= now()), 0)::bigint received,
      coalesce(sum(r.amount) filter (where r.released_at is null or r.released_at > now()), 0)::bigint expected
    from projected_receipts r cross join dates d
    where r.report_date >= d.first_day and r.report_date < d.next_month
  ),
  payable_totals as (
    select
      coalesce(sum(p.amount_cents) filter (where p.status = 'paid' and p.paid_on >= d.first_day and p.paid_on < d.next_month), 0)::bigint paid,
      coalesce(sum(p.amount_cents) filter (where p.status = 'pending' and p.due_on >= d.first_day and p.due_on < d.next_month), 0)::bigint due
    from public.payables p cross join dates d
    where p.organization_id = p_organization_id
  )
  select r.received, p.paid, r.expected, p.due
  from receivable_totals r cross join payable_totals p
  where app_private.has_org_role(p_organization_id, array['owner', 'manager', 'finance']);
$$;
