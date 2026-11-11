-- Apply to the existing Zarin Cloths project before deploying collection ordering.
alter table public.products add column if not exists sort_order integer not null default 0;
alter table public.products add column if not exists sale_sort_order integer not null default 0;

with ranked as (
  select id, row_number() over (partition by category order by created_at desc, id) - 1 as position
  from public.products where archived_at is null
)
update public.products p set sort_order = ranked.position from ranked where p.id = ranked.id;

with ranked as (
  select id, row_number() over (order by created_at desc, id) - 1 as position
  from public.products where archived_at is null and sale_price_pkr is not null
)
update public.products p set sale_sort_order = ranked.position from ranked where p.id = ranked.id;

create or replace function public.reorder_store_products(p_collection text, p_product_ids uuid[])
returns void language plpgsql security invoker set search_path = '' as $$
declare expected_count integer;
begin
  if (p_collection <> 'On Sale' and not exists (select 1 from public.collections where key = p_collection))
     or p_product_ids is null or cardinality(p_product_ids) > 500 then
    raise exception 'Invalid collection order';
  end if;
  select count(*) into expected_count from public.products p
  where p.archived_at is null
    and (case when p_collection = 'On Sale' then p.sale_price_pkr is not null else p.category = p_collection end);
  if expected_count <> cardinality(p_product_ids)
     or (select count(distinct id) from unnest(p_product_ids) as ids(id)) <> expected_count
     or exists (
       select 1 from unnest(p_product_ids) as ids(id)
       left join public.products p on p.id = ids.id and p.archived_at is null
         and (case when p_collection = 'On Sale' then p.sale_price_pkr is not null else p.category = p_collection end)
       where p.id is null
     ) then
    raise exception 'Invalid collection order: refresh products and try again';
  end if;
  if p_collection = 'On Sale' then
    update public.products p set sale_sort_order = ids.position - 1, updated_at = now()
    from unnest(p_product_ids) with ordinality as ids(id, position) where p.id = ids.id;
  else
    update public.products p set sort_order = ids.position - 1, updated_at = now()
    from unnest(p_product_ids) with ordinality as ids(id, position) where p.id = ids.id;
  end if;
end;
$$;
revoke all on function public.reorder_store_products(text, uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_store_products(text, uuid[]) to service_role;
