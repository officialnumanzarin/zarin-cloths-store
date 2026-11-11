-- Apply to the existing Zarin Cloths project before deploying collection management.
create table if not exists public.collections (
  key text primary key,
  name text not null unique check (length(btrim(name)) between 2 and 80),
  caption text not null default '' check (length(caption) <= 160),
  image_url text,
  visible boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

insert into public.collections (key, name, caption, image_url, sort_order) values
  ('Men''s Unstitched', 'Men''s Clothing', 'A considered classic', 'assets/mens-category.png', 0),
  ('Women''s Clothing', 'Women''s Clothing', 'Soft details, lovely layers', 'assets/womens-category.png', 1),
  ('Shawls', 'Shawls', 'A little warmth', 'assets/shawls-category.png', 2),
  ('Home & Accessories', 'Home & Accessories', 'Thoughtful finishing touches', 'assets/home-category.png', 3)
on conflict (key) do nothing;

alter table public.products drop constraint if exists products_category_check;
alter table public.products drop constraint if exists products_category_fkey;
alter table public.products add constraint products_category_fkey
  foreign key (category) references public.collections(key) on delete restrict;

alter table public.collections enable row level security;
revoke all on public.collections from anon, authenticated;
grant select, insert, update, delete on public.collections to service_role;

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
