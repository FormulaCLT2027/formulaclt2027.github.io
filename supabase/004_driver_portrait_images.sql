alter table public.drivers
  add column if not exists photo_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-photos', 'driver-photos', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload driver photos" on storage.objects;
create policy "Admins upload driver photos"
on storage.objects for insert to authenticated
with check (bucket_id = 'driver-photos' and (select private.is_admin()));

drop policy if exists "Admins update driver photos" on storage.objects;
create policy "Admins update driver photos"
on storage.objects for update to authenticated
using (bucket_id = 'driver-photos' and (select private.is_admin()))
with check (bucket_id = 'driver-photos' and (select private.is_admin()));

drop policy if exists "Admins delete driver photos" on storage.objects;
create policy "Admins delete driver photos"
on storage.objects for delete to authenticated
using (bucket_id = 'driver-photos' and (select private.is_admin()));
