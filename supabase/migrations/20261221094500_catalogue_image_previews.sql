-- Cache publicly accessible image references only. No image binaries or Google credentials.
create table public.catalogue_drive_image_cache (
  folder_id text primary key check(folder_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  images jsonb not null default '[]'::jsonb check(jsonb_typeof(images)='array'),
  status text not null,
  resolved_at timestamptz not null default now()
);
alter table public.catalogue_drive_image_cache enable row level security;
revoke all on public.catalogue_drive_image_cache from anon, authenticated;
grant select on public.catalogue_drive_image_cache to anon, authenticated;
create policy catalogue_image_cache_read on public.catalogue_drive_image_cache for select to anon, authenticated using (true);

create or replace function public.search_catalogue(p_query text default '', p_status text default 'all', p_page integer default 1, p_page_size integer default 30)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with params as (
    select trim(lower(coalesce(p_query,''))) as q,
           greatest(1,least(coalesce(p_page,1),10000)) as pg,
           greatest(1,least(coalesce(p_page_size,30),100)) as sz
  ),
  tokens as (
    select token from params cross join lateral regexp_split_to_table(params.q, '[[:space:]]+') token where token <> ''
  ),
  matches as (
    select p.id, p.sku_code, p.product_name, p.brand, p.category, p.pack_size, p.mrp, p.is_active, p.image_url,
      case when lower(p.sku_code) = params.q then 0
           when lower(p.product_name) = params.q then 1
           when strpos(lower(p.product_name), params.q) = 1 then 2 else 3 end as relevance
    from public.catalogue_products p cross join params
    where not exists (select 1 from tokens t where strpos(p.search_text,t.token) = 0 and strpos(replace(p.search_text,' ',''),t.token) = 0)
  ),
  filtered as (
    select * from matches where p_status = 'all' or (p_status = 'active' and is_active) or (p_status = 'inactive' and not is_active)
  ),
  paged as (
    select id, sku_code, product_name, brand, category, pack_size, mrp, is_active, image_url, relevance
    from filtered order by is_active desc, relevance asc, product_name asc, id asc
    limit (select sz from params) offset (select (pg-1)*sz from params)
  ),
  enriched as (
    select paged.*, c.images->0 as preview_image, c.status as image_status
    from paged left join public.catalogue_drive_image_cache c
      on c.folder_id=substring(paged.image_url from '^https://drive[.]google[.]com/drive/(?:u/[0-9]+/)?folders/([A-Za-z0-9_-]+)')
  )
  select jsonb_build_object(
    'counts',jsonb_build_object('all',(select count(*) from matches),'active',(select count(*) from matches where is_active),'inactive',(select count(*) from matches where not is_active)),
    'total',(select count(*) from filtered),
    'items',coalesce((select jsonb_agg(to_jsonb(enriched)-'relevance' order by is_active desc,relevance asc,product_name asc,id asc) from enriched),'[]'::jsonb)
  );
$$;

revoke execute on function public.search_catalogue(text,text,integer,integer) from public;
grant execute on function public.search_catalogue(text,text,integer,integer) to anon, authenticated;
