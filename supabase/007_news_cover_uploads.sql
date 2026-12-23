-- Upload de capas das notícias pelo formulário administrativo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'news-covers',
  'news-covers',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload news covers" on storage.objects;
create policy "Admins upload news covers"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'news-covers'
  and (select private.is_admin())
);

drop policy if exists "Admins delete news covers" on storage.objects;
create policy "Admins delete news covers"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'news-covers'
  and (select private.is_admin())
);
