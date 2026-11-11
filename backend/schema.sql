-- Zarin Cloths production database schema.
-- Apply to a new, dedicated Supabase project after reviewing the project selection.
-- All browser-facing tables have RLS enabled and no direct browser grants.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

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

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 160),
  category text not null references public.collections(key) on delete restrict,
  description text not null default '',
  price_pkr integer not null check (price_pkr > 0),
  sale_price_pkr integer check (sale_price_pkr is null or (sale_price_pkr > 0 and sale_price_pkr < price_pkr)),
  stock integer not null default 0 check (stock >= 0),
  image_url text,
  gallery_urls text[] not null default '{}',
  sort_order integer not null default 0,
  sale_sort_order integer not null default 0,
  published boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_published_category_idx on public.products (category, created_at desc) where published = true;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (length(btrim(customer_name)) between 2 and 120),
  phone text not null check (length(phone) between 10 and 16),
  address text not null check (length(btrim(address)) between 5 and 300),
  city text not null check (length(btrim(city)) between 2 and 100),
  region text not null,
  note text not null default '',
  subtotal_pkr integer not null check (subtotal_pkr >= 0),
  delivery_pkr integer not null check (delivery_pkr >= 0),
  total_pkr integer not null check (total_pkr >= 0),
  status text not null default 'Pending stock confirmation' check (status in ('Pending stock confirmation','Confirmed','Packed','Dispatched','Delivered','Cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists orders_created_idx on public.orders (created_at desc);

create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit_price_pkr integer not null check (unit_price_pkr > 0),
  quantity integer not null check (quantity between 1 and 50)
);

create index if not exists order_items_order_idx on public.order_items (order_id);

alter table public.products enable row level security;
alter table public.collections enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

revoke all on public.products, public.collections, public.orders, public.order_items from anon, authenticated;
grant select, insert, update, delete on public.products, public.collections, public.orders, public.order_items to service_role;
grant usage, select on sequence public.order_items_id_seq to service_role;

-- Called only by the store server with a service-role secret. Every order is a
-- request pending the owner's check against the shared Shopify inventory.
create or replace function public.place_cod_order(
  p_name text, p_phone text, p_address text, p_city text,
  p_region text, p_note text, p_items jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_count integer := 0;
  v_subtotal integer := 0;
  v_delivery integer;
  v_price integer;
begin
  if length(btrim(coalesce(p_name,''))) not between 2 and 120
     or p_phone !~ '^03[0-9]{9}$'
     or length(btrim(coalesce(p_address,''))) not between 5 and 300
     or length(btrim(coalesce(p_city,''))) not between 2 and 100
     or p_region not in ('Punjab','Sindh','Khyber Pakhtunkhwa','Balochistan','Islamabad Capital Territory','Gilgit-Baltistan','Azad Jammu & Kashmir')
     or length(coalesce(p_note,'')) > 500 then
    raise exception 'Invalid delivery details';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'Invalid order items';
  end if;
  -- Lock in a stable order to avoid deadlocks on simultaneous multi-item orders.
  for v_item in select value from jsonb_array_elements(p_items) order by value->>'id' loop
    if v_item->>'id' is null or v_item->>'quantity' !~ '^[1-9][0-9]?$' then
      raise exception 'Invalid order item';
    end if;
    v_qty := (v_item->>'quantity')::integer;
    v_count := v_count + v_qty;
    if v_count > 50 then raise exception 'Too many items'; end if;
    select * into v_product from public.products
      where id = (v_item->>'id')::uuid and published = true for share;
    if not found then raise exception 'Item unavailable'; end if;
    v_price := coalesce(v_product.sale_price_pkr, v_product.price_pkr);
    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;
  -- Allow a customer phone at most three pending requests per hour. The lock
  -- keeps simultaneous submissions from passing the same count check.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_phone, 0));
  if (select count(*) from public.orders
      where phone = p_phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many order requests. Please try again later';
  end if;
  v_delivery := 250 + 50 * (v_count - 1);
  insert into public.orders (customer_name,phone,address,city,region,note,subtotal_pkr,delivery_pkr,total_pkr)
    values (btrim(p_name),btrim(p_phone),btrim(p_address),btrim(p_city),p_region,coalesce(p_note,''),v_subtotal,v_delivery,v_subtotal+v_delivery)
    returning id into v_order_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id = (v_item->>'id')::uuid;
    v_price := coalesce(v_product.sale_price_pkr, v_product.price_pkr);
    insert into public.order_items (order_id,product_id,product_name,unit_price_pkr,quantity)
      values (v_order_id,v_product.id,v_product.name,v_price,v_qty);
  end loop;
  return v_order_id;
end;
$$;

revoke all on function public.place_cod_order(text,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.place_cod_order(text,text,text,text,text,text,jsonb) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5000000, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
