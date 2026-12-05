create index receivables_org_sale_idx on public.receivables(organization_id, sale_id);
create index variants_org_low_stock_idx on public.product_variants(organization_id, stock)
  where stock <= minimum_stock;

create function public.dashboard_overview(p_organization_id uuid, p_days integer default 30)
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  with bounds as (
    select
      (now() at time zone 'America/Sao_Paulo')::date today,
      case when p_days in (7, 30, 90) then p_days else 30 end days
    where app_private.has_org_role(p_organization_id, array['owner','manager','finance','seller','stock'])
  ),
  sales_window as materialized (
    select s.id, s.number, s.customer_id, s.total_cents, s.payment_method, s.status, s.created_at,
      (s.created_at at time zone 'America/Sao_Paulo')::date local_day
    from public.sales s cross join bounds b
    where s.organization_id = p_organization_id
      and s.created_at >= ((b.today + 1 - b.days * 2)::timestamp at time zone 'America/Sao_Paulo')
      and s.created_at < ((b.today + 1)::timestamp at time zone 'America/Sao_Paulo')
  ),
  current_sales as materialized (
    select s.* from sales_window s cross join bounds b where s.local_day > b.today - b.days
  ),
  daily as (
    select local_day, sum(total_cents) cents
    from sales_window where status = 'completed' group by local_day
  ),
  receipt_state as (
    select r.*, case
      when r.status = 'pending' and r.due_date < b.today then 'overdue'
      else r.status end display_status
    from public.receivables r cross join bounds b
    join current_sales s on s.id = r.sale_id
    where r.organization_id = p_organization_id and s.status = 'completed'
  ),
  low_stock as (
    select v.id, v.product_id, v.color, v.size, v.stock, v.minimum_stock, p.name
    from public.product_variants v
    join public.products p on p.organization_id = v.organization_id and p.id = v.product_id
    where v.organization_id = p_organization_id and p.status = 'active' and v.stock <= v.minimum_stock
  )
  select jsonb_build_object(
    'today', b.today,
    'days', b.days,
    'sales', jsonb_build_object(
      'count', (select count(*) from current_sales where status = 'completed'),
      'value', (select coalesce(sum(total_cents), 0) from current_sales where status = 'completed'),
      'previous_count', (select count(*) from sales_window where status = 'completed' and local_day <= b.today - b.days),
      'previous_value', (select coalesce(sum(total_cents), 0) from sales_window where status = 'completed' and local_day <= b.today - b.days),
      'cost', (select coalesce(sum(i.unit_cost_cents * i.quantity),0)
        from public.sale_items i join current_sales s on s.id = i.sale_id
        where i.organization_id = p_organization_id and s.status = 'completed')
    ),
    'receivables', (select jsonb_build_object(
      'received', coalesce(sum(amount_cents) filter (where display_status = 'received'),0),
      'available', coalesce(sum(coalesce(net_amount_cents,amount_cents))
        filter (where display_status = 'received' and available_at <= now()),0),
      'confirmed', coalesce(sum(amount_cents) filter (where display_status = 'confirmed'),0),
      'pending', coalesce(sum(amount_cents) filter (where display_status = 'pending'),0),
      'overdue', coalesce(sum(amount_cents) filter (where display_status = 'overdue'),0),
      'open_count', count(*) filter (where display_status in ('pending','overdue')),
      'late_count', count(*) filter (where display_status = 'overdue')
    ) from receipt_state),
    'customers', (select count(*) from public.customers where organization_id = p_organization_id and status = 'active'),
    'products', (select count(*) from public.products where organization_id = p_organization_id and status = 'active'),
    'low_stock_count', (select count(*) from low_stock),
    'low_stock', coalesce((select jsonb_agg(to_jsonb(v)) from (
      select * from low_stock order by stock, name, id limit 4
    ) v), '[]'::jsonb),
    'series', coalesce((select jsonb_agg(jsonb_build_object(
      'date', b.today - b.days + i, 'current', coalesce(c.cents, 0), 'previous', coalesce(p.cents, 0)
    ) order by i)
    from generate_series(1, b.days) i
    left join daily c on c.local_day = b.today - b.days + i
    left join daily p on p.local_day = b.today - b.days * 2 + i
    ), '[]'::jsonb),
    'payment_methods', coalesce((select jsonb_agg(to_jsonb(m) order by m.value desc)
      from (select payment_method method, count(*) count, sum(total_cents) value
        from current_sales where status = 'completed' group by payment_method) m), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id)
      from (select s.id, s.number, c.name customer, s.total_cents, s.payment_method, s.status, s.created_at
        from current_sales s left join public.customers c on c.organization_id = p_organization_id and c.id = s.customer_id
        order by s.created_at desc, s.id limit 6) r), '[]'::jsonb)
  )
  from bounds b
$$;

revoke all on function public.dashboard_overview(uuid,integer) from public, anon, authenticated;
grant execute on function public.dashboard_overview(uuid,integer) to authenticated;
