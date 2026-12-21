-- Temporary no-login mode (catalogue contents are publicly readable).
-- Keep RLS enabled; permit reads only and leave all write permissions revoked.
create policy catalogue_products_temporary_open_read
on public.catalogue_products for select to anon, authenticated
using (true);

grant select on public.catalogue_products to anon;
grant execute on function public.search_catalogue(text,text,integer,integer) to anon;

-- Re-enable the original access restrictions later with:
-- drop policy catalogue_products_temporary_open_read on public.catalogue_products;
-- revoke select on public.catalogue_products from anon;
-- revoke execute on function public.search_catalogue(text,text,integer,integer) from anon;
