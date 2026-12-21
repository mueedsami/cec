-- Keep the read-only public catalogue; authorize writes for named Supabase admins only.
create table public.catalogue_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.catalogue_admins enable row level security;
revoke all on public.catalogue_admins from anon, authenticated;
grant select on public.catalogue_admins to authenticated;
create policy catalogue_admin_read_self on public.catalogue_admins for select to authenticated
using (user_id=(select auth.uid()));

create sequence public.catalogue_manual_row_seq as integer;
grant usage on sequence public.catalogue_manual_row_seq to authenticated;

-- No anonymous writes, no direct deletion permissions.
revoke insert, update, delete on public.catalogue_products from anon;
grant insert, update on public.catalogue_products to authenticated;
create policy catalogue_admin_insert on public.catalogue_products for insert to authenticated
with check (exists (select 1 from public.catalogue_admins a where a.user_id=(select auth.uid())));
create policy catalogue_admin_update on public.catalogue_products for update to authenticated
using (exists (select 1 from public.catalogue_admins a where a.user_id=(select auth.uid())))
with check (exists (select 1 from public.catalogue_admins a where a.user_id=(select auth.uid())));

-- All manual and bulk writes use one transactional RPC. Only editable fields are accepted.
-- Existing duplicate SKU codes are preserved. New duplicates and edits that introduce duplicates are rejected.
create or replace function public.catalogue_save_batch(p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  item jsonb;
  fields jsonb;
  old_row public.catalogue_products%rowtype;
  new_row public.catalogue_products%rowtype;
  record_id text;
  expected timestamptz;
  inserted integer:=0;
  updated integer:=0;
  row_index integer:=0;
  processed_ids text[]:=array[]::text[];
begin
  if not exists (select 1 from public.catalogue_admins a where a.user_id=(select auth.uid())) then
    raise exception 'Catalogue administrator access required' using errcode='42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Expected a list of product records'; end if;
  if jsonb_array_length(p_rows) not between 1 and 3000 then raise exception 'Import must contain between 1 and 3000 rows'; end if;
  perform pg_advisory_xact_lock(20261221083000::bigint);
  for item in select value from jsonb_array_elements(p_rows) loop
    row_index:=row_index+1;
    fields:=item->'fields';
    if jsonb_typeof(fields) is distinct from 'object' or fields='{}'::jsonb then raise exception 'Row % has no editable fields',row_index; end if;
    if exists (select 1 from jsonb_object_keys(fields) as k(key)
      where key not in ('sku_code','product_name','dms_name','brand','business_group','category','subcategory','variant','is_active','product_type','pack_size','pack_descriptor','mrp','shelf_life','description','highlights','image_url')) then
      raise exception 'Row % contains unsupported fields',row_index;
    end if;
    record_id:=nullif(trim(item->>'id'),'');
    old_row:=null;
    if record_id is not null then
      if record_id=any(processed_ids) then raise exception 'Row % repeats a target record',row_index; end if;
      select * into old_row from public.catalogue_products where id=record_id for update;
      if not found then raise exception 'Row %: selected product no longer exists',row_index; end if;
      expected:=nullif(item->>'expected_updated_at','')::timestamptz;
      if expected is null or old_row.updated_at is distinct from expected then
        raise exception 'Row %: product changed after preview. Reload and try again.',row_index;
      end if;
      new_row:=jsonb_populate_record(old_row,fields);
    else
      new_row:=jsonb_populate_record(null::public.catalogue_products,fields);
      new_row.id:=gen_random_uuid()::text;
      new_row.source_sheet:='Catalogue Management';
      new_row.source_row:=nextval('public.catalogue_manual_row_seq');
    end if;
    new_row.sku_code:=nullif(trim(new_row.sku_code),'');
    new_row.product_name:=nullif(trim(new_row.product_name),'');
    if new_row.sku_code is null or new_row.product_name is null or new_row.is_active is null then
      raise exception 'Row %: SKU code, product name and active/inactive status are required',row_index;
    end if;
    if length(new_row.sku_code)>120 or length(new_row.product_name)>500 then raise exception 'Row %: SKU code or product name is too long',row_index; end if;
    if new_row.mrp is not null and (new_row.mrp<0 or new_row.mrp='NaN'::numeric) then raise exception 'Row %: invalid MRP',row_index; end if;
    if record_id is null or new_row.sku_code is distinct from old_row.sku_code then
      if exists (select 1 from public.catalogue_products p where lower(p.sku_code)=lower(new_row.sku_code) and p.id is distinct from record_id) then
        raise exception 'Row %: SKU code already exists. Edit an existing record instead.',row_index;
      end if;
    end if;
    if record_id is null then
      insert into public.catalogue_products (id,source_sheet,source_row,sku_code,product_name,dms_name,brand,business_group,category,subcategory,variant,is_active,product_type,pack_size,pack_descriptor,mrp,shelf_life,description,highlights,image_url,updated_at)
      values (new_row.id,new_row.source_sheet,new_row.source_row,new_row.sku_code,new_row.product_name,new_row.dms_name,new_row.brand,new_row.business_group,new_row.category,new_row.subcategory,new_row.variant,new_row.is_active,new_row.product_type,new_row.pack_size,new_row.pack_descriptor,new_row.mrp,new_row.shelf_life,new_row.description,new_row.highlights,new_row.image_url,clock_timestamp());
      inserted:=inserted+1;
      processed_ids:=array_append(processed_ids,new_row.id);
    else
      update public.catalogue_products p set sku_code=new_row.sku_code,product_name=new_row.product_name,dms_name=new_row.dms_name,brand=new_row.brand,business_group=new_row.business_group,category=new_row.category,subcategory=new_row.subcategory,variant=new_row.variant,is_active=new_row.is_active,product_type=new_row.product_type,pack_size=new_row.pack_size,pack_descriptor=new_row.pack_descriptor,mrp=new_row.mrp,shelf_life=new_row.shelf_life,description=new_row.description,highlights=new_row.highlights,image_url=new_row.image_url,updated_at=clock_timestamp()
      where p.id=record_id;
      updated:=updated+1;
      processed_ids:=array_append(processed_ids,record_id);
    end if;
  end loop;
  return jsonb_build_object('created',inserted,'updated',updated);
end;
$$;
revoke execute on function public.catalogue_save_batch(jsonb) from public, anon;
grant execute on function public.catalogue_save_batch(jsonb) to authenticated;
