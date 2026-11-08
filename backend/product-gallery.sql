-- Apply once to the existing Zarin Cloths Supabase project before deploying the gallery UI.
alter table public.products add column if not exists gallery_urls text[] not null default '{}';
update public.products set gallery_urls = array[image_url] where image_url is not null and cardinality(gallery_urls) = 0;
