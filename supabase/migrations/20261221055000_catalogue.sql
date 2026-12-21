-- Standalone catalogue. No commercial costs or retailer identifiers are stored.
create table public.catalogue_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
create table public.catalogue_products (
  id text primary key,
  source_sheet text not null,
  source_row integer not null check (source_row > 0),
  sku_code text not null,
  product_name text not null,
  dms_name text,
  brand text,
  business_group text,
  category text,
  subcategory text,
  variant text,
  is_active boolean not null,
  product_type text,
  pack_size text,
  pack_descriptor text,
  mrp numeric(14,2) check (mrp >= 0),
  shelf_life text,
  description text,
  highlights text,
  image_url text,
  updated_at timestamptz not null default now(),
  search_text text generated always as (lower(coalesce(product_name,'') || ' ' || coalesce(sku_code,'') || ' ' || coalesce(dms_name,'') || ' ' || coalesce(brand,'') || ' ' || coalesce(business_group,'') || ' ' || coalesce(category,'') || ' ' || coalesce(subcategory,'') || ' ' || coalesce(variant,'') || ' ' || coalesce(pack_size,'') || ' ' || coalesce(pack_descriptor,''))) stored,
  unique (source_sheet, source_row)
);
create index catalogue_products_status_name_idx on public.catalogue_products (is_active desc, product_name, id);
create index catalogue_products_code_idx on public.catalogue_products (sku_code);
alter table public.catalogue_members enable row level security;
alter table public.catalogue_products enable row level security;
revoke all on public.catalogue_members, public.catalogue_products from anon, authenticated;
grant select on public.catalogue_members, public.catalogue_products to authenticated;
create policy catalogue_member_read_self on public.catalogue_members for select to authenticated using (user_id = (select auth.uid()));
create policy catalogue_products_member_read on public.catalogue_products for select to authenticated
  using (exists (select 1 from public.catalogue_members m where m.user_id = (select auth.uid())));

-- A paginated search using all query tokens; no dynamic SQL or wildcard interpretation.
-- Active records sort first, regardless of their relevance score.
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
    select p.id, p.sku_code, p.product_name, p.brand, p.category, p.pack_size, p.mrp, p.is_active,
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
    select id, sku_code, product_name, brand, category, pack_size, mrp, is_active, relevance
    from filtered order by is_active desc, relevance asc, product_name asc, id asc
    limit (select sz from params) offset (select (pg-1)*sz from params)
  )
  select jsonb_build_object(
    'counts',jsonb_build_object('all',(select count(*) from matches),'active',(select count(*) from matches where is_active),'inactive',(select count(*) from matches where not is_active)),
    'total',(select count(*) from filtered),
    'items',coalesce((select jsonb_agg(to_jsonb(paged)-'relevance' order by is_active desc,relevance asc,product_name asc,id asc) from paged),'[]'::jsonb)
  );
$$;
revoke execute on function public.search_catalogue(text,text,integer,integer) from public, anon;
grant execute on function public.search_catalogue(text,text,integer,integer) to authenticated;
