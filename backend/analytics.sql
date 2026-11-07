-- Product purchase cost is private. The order-line cost is captured when an order is placed.
begin;

alter table public.products add column if not exists cost_pkr integer;
alter table public.products add constraint products_cost_pkr_check check (cost_pkr >= 0);

alter table public.order_items add column if not exists unit_cost_pkr integer;
alter table public.order_items add constraint order_items_unit_cost_pkr_check check (unit_cost_pkr >= 0);

create or replace function public.capture_order_item_cost()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.unit_cost_pkr is null and new.product_id is not null then
    select p.cost_pkr into new.unit_cost_pkr
    from public.products p where p.id = new.product_id;
  end if;
  return new;
end;
$$;

create trigger capture_order_item_cost before insert on public.order_items
for each row execute function public.capture_order_item_cost();
revoke all on function public.capture_order_item_cost() from public, anon, authenticated;
grant execute on function public.capture_order_item_cost() to service_role;

commit;
