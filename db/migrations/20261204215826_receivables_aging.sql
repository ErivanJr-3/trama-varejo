create index receivables_org_open_customer_idx
  on public.receivables(organization_id, customer_id, due_date) where status = 'pending';

create function public.receivables_aging(p_organization_id uuid, p_limit integer, p_offset integer, p_bucket integer)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with bounds as (
    select (now() at time zone 'America/Sao_Paulo')::date as today
    where app_private.has_org_role(p_organization_id, array['owner','manager','finance'])
  ),
  by_customer as (
    select r.customer_id, c.name, sum(r.amount_cents) as open,
      sum(r.amount_cents) filter (where r.due_date < b.today) as overdue,
      count(*) filter (where r.due_date < b.today) as installments,
      b.today - min(r.due_date) as days
    from public.receivables r
    join public.customers c on c.id = r.customer_id and c.organization_id = r.organization_id
    cross join bounds b
    where r.organization_id = p_organization_id and r.status = 'pending'
    group by r.customer_id, c.name, b.today
    having min(r.due_date) < b.today
  ),
  buckets as (
    select *, case
      when days <= 7 then 7 when days <= 15 then 15
      when days <= 30 then 30 when days <= 60 then 60 else 61 end as bucket
    from by_customer
  ),
  selected as (select * from buckets where p_bucket is null or bucket = p_bucket)
  select jsonb_build_object(
    'total', (select count(*) from selected),
    'open', (select coalesce(sum(open), 0) from selected),
    'overdue', (select coalesce(sum(overdue), 0) from selected),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(row_data) order by row_data.days desc, row_data.customer_id)
      from (
        select customer_id, name, open, overdue, installments, days from selected
        order by days desc, customer_id
        limit greatest(1, least(p_limit, 100)) offset greatest(0, least(p_offset, 1000000))
      ) row_data
    ), '[]'::jsonb)
  )
  from bounds
$$;

revoke all on function public.receivables_aging(uuid,integer,integer,integer) from public, anon, authenticated;
grant execute on function public.receivables_aging(uuid,integer,integer,integer) to authenticated;
