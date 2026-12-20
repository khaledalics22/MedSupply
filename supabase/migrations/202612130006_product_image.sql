begin;

alter table public.products
  add column if not exists image_url text;

alter table public.products
  drop constraint if exists products_image_url_url;
alter table public.products
  add constraint products_image_url_url check (
    image_url is null
    or btrim(image_url) = ''
    or image_url ~* '^https?://[^[:space:]]+$'
  );

commit;
