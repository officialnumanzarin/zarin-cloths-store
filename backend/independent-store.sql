-- Zarin Cloths: independent inventory, colour options and customer order links.
-- Apply once to the existing Zarin Cloths Supabase project before deploying the new Worker.
begin;

alter table public.products add column if not exists brand text not null default '';
alter table public.products drop constraint if exists products_brand_length;
alter table public.products add constraint products_brand_length check (length(brand) <= 80);
update public.products set brand = case
  when name ~* '^J[. ]' then 'J.'
  when name ~* '^Pasha' then 'Pasha'
  when name ~* '^Libas-e-yousuf' then 'Libas-e-yousuf'
  else '' end
where brand = '' and category = 'Men''s Unstitched';

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  color_name text not null check (length(btrim(color_name)) between 1 and 80),
  stock integer not null default 0 check (stock >= 0),
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (product_id, color_name)
);
create index if not exists product_variants_product_idx on public.product_variants(product_id);
alter table public.product_variants enable row level security;
revoke all on public.product_variants from anon, authenticated;
grant select, insert, update, delete on public.product_variants to service_role;

create sequence if not exists public.zarin_order_number_seq start with 1001;
alter table public.orders add column if not exists order_number bigint;
alter table public.orders alter column order_number set default nextval('public.zarin_order_number_seq'::regclass);
update public.orders set order_number = nextval('public.zarin_order_number_seq'::regclass) where order_number is null;
alter table public.orders alter column order_number set not null;
create unique index if not exists orders_order_number_key on public.orders(order_number);
grant usage, select on sequence public.zarin_order_number_seq to service_role;

alter table public.orders add column if not exists email text;
alter table public.orders add column if not exists payment_method text not null default 'COD';
alter table public.orders add column if not exists payment_status text not null default 'Due on delivery';
alter table public.orders add column if not exists public_token uuid not null default gen_random_uuid();
alter table public.orders add column if not exists tracking_url text;
alter table public.orders add column if not exists courier_name text;
alter table public.orders add column if not exists stock_reserved boolean not null default false;
create unique index if not exists orders_public_token_key on public.orders(public_token);
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in ('Pending stock confirmation','Awaiting payment','Confirmed','Packed','Dispatched','Delivered','Cancelled'));
alter table public.orders add constraint orders_payment_method_check check (payment_method in ('COD','EasyPaisa'));
alter table public.orders add constraint orders_payment_status_check check (payment_status in ('Due on delivery','Awaiting verification','Verified'));

alter table public.order_items add column if not exists variant_id uuid references public.product_variants(id) on delete set null;
alter table public.order_items add column if not exists variant_name text not null default '';

create or replace function public.place_store_order(
  p_name text, p_phone text, p_email text, p_address text, p_city text,
  p_region text, p_note text, p_payment_method text, p_items jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_variant_id uuid;
  v_order public.orders%rowtype;
  v_qty integer;
  v_count integer := 0;
  v_subtotal integer := 0;
  v_price integer;
begin
  if length(btrim(coalesce(p_name,''))) not between 2 and 120
     or coalesce(p_phone,'') !~ '^03[0-9]{9}$'
     or coalesce(p_email,'') !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
     or length(coalesce(p_email,'')) > 254
     or length(btrim(coalesce(p_address,''))) not between 5 and 300
     or length(btrim(coalesce(p_city,''))) not between 2 and 100
     or p_region not in ('Punjab','Sindh','Khyber Pakhtunkhwa','Balochistan','Islamabad Capital Territory','Gilgit-Baltistan','Azad Jammu & Kashmir')
     or length(coalesce(p_note,'')) > 500
     or p_payment_method not in ('COD','EasyPaisa') then
    raise exception 'Invalid delivery details';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'Invalid order items';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_phone, 0));
  if (select count(*) from public.orders where phone = p_phone and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Too many order requests. Please try again later';
  end if;

  -- Lock products in a stable order. Every stock decrement is part of this transaction.
  for v_item in select value from jsonb_array_elements(p_items) order by value->>'id', value->>'variant_id' loop
    if coalesce(v_item->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(v_item->>'quantity','') !~ '^[1-9][0-9]?$' then
      raise exception 'Invalid order item';
    end if;
    v_qty := (v_item->>'quantity')::integer;
    v_count := v_count + v_qty;
    if v_count > 50 then raise exception 'Too many items'; end if;
    select * into v_product from public.products where id = (v_item->>'id')::uuid and published = true for update;
    if not found then raise exception 'Item unavailable'; end if;
    if exists(select 1 from public.product_variants where product_id = v_product.id) then
      if coalesce(v_item->>'variant_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Choose a colour';
      end if;
      v_variant_id := (v_item->>'variant_id')::uuid;
      select * into v_variant from public.product_variants
        where id = v_variant_id and product_id = v_product.id and active = true for update;
      if not found or v_variant.stock < v_qty then raise exception 'Item unavailable'; end if;
      update public.product_variants set stock = stock - v_qty where id = v_variant.id;
    else
      if v_item ? 'variant_id' and v_item->>'variant_id' is not null then raise exception 'Invalid colour'; end if;
      if v_product.stock < v_qty then raise exception 'Item unavailable'; end if;
      update public.products set stock = stock - v_qty where id = v_product.id;
    end if;
    v_price := coalesce(v_product.sale_price_pkr, v_product.price_pkr);
    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;

  insert into public.orders
    (customer_name,phone,email,address,city,region,note,subtotal_pkr,delivery_pkr,total_pkr,status,payment_method,payment_status,stock_reserved)
  values
    (btrim(p_name),btrim(p_phone),lower(btrim(p_email)),btrim(p_address),btrim(p_city),p_region,coalesce(p_note,''),
     v_subtotal,250+50*(v_count-1),v_subtotal+250+50*(v_count-1),
     case when p_payment_method = 'COD' then 'Confirmed' else 'Awaiting payment' end,
     p_payment_method,case when p_payment_method = 'COD' then 'Due on delivery' else 'Awaiting verification' end,true)
  returning * into v_order;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_product from public.products where id = (v_item->>'id')::uuid;
    v_variant_id := nullif(v_item->>'variant_id','')::uuid;
    if v_variant_id is not null then
      select * into v_variant from public.product_variants where id = v_variant_id;
    end if;
    insert into public.order_items(order_id,product_id,variant_id,product_name,variant_name,unit_price_pkr,quantity)
    values (v_order.id,v_product.id,v_variant_id,v_product.name,
      case when v_variant_id is null then '' else v_variant.color_name end,
      coalesce(v_product.sale_price_pkr,v_product.price_pkr),(v_item->>'quantity')::integer);
  end loop;
  return pg_catalog.jsonb_build_object('order_id',v_order.id,'order_number',v_order.order_number,
    'public_token',v_order.public_token,'status',v_order.status,'payment_method',v_order.payment_method);
end;
$$;
revoke all on function public.place_store_order(text,text,text,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.place_store_order(text,text,text,text,text,text,text,text,jsonb) to service_role;

create or replace function public.update_store_order(
  p_order_id uuid, p_status text, p_tracking_url text, p_courier_name text
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_item public.order_items%rowtype;
begin
  if p_status not in ('Pending stock confirmation','Awaiting payment','Confirmed','Packed','Dispatched','Delivered','Cancelled')
     or length(coalesce(p_tracking_url,'')) > 1000
     or (nullif(p_tracking_url,'') is not null and p_tracking_url !~ '^https://')
     or length(coalesce(p_courier_name,'')) > 120 then
    raise exception 'Invalid order update';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status = 'Cancelled' and p_status <> 'Cancelled' then
    raise exception 'Cancelled orders cannot be reopened';
  end if;
  if v_order.payment_method = 'EasyPaisa' and p_status in ('Packed','Dispatched','Delivered') and v_order.payment_status <> 'Verified' then
    raise exception 'Verify payment before dispatch';
  end if;
  if p_status = 'Cancelled' and v_order.status <> 'Cancelled' and v_order.stock_reserved then
    for v_item in select * from public.order_items where order_id = p_order_id order by product_id, variant_id loop
      if v_item.variant_id is not null then
        update public.product_variants set stock = stock + v_item.quantity where id = v_item.variant_id;
      elsif v_item.product_id is not null then
        update public.products set stock = stock + v_item.quantity where id = v_item.product_id;
      end if;
    end loop;
  end if;
  update public.orders set status = p_status,
    payment_status = case when payment_method = 'EasyPaisa' and p_status = 'Confirmed' then 'Verified' else payment_status end,
    stock_reserved = case when p_status = 'Cancelled' then false else stock_reserved end,
    tracking_url = nullif(p_tracking_url,''), courier_name = nullif(p_courier_name,'')
  where id = p_order_id returning * into v_order;
  return pg_catalog.jsonb_build_object('id',v_order.id,'status',v_order.status,'payment_status',v_order.payment_status,
    'tracking_url',v_order.tracking_url,'courier_name',v_order.courier_name);
end;
$$;
revoke all on function public.update_store_order(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.update_store_order(uuid,text,text,text) to service_role;

commit;
