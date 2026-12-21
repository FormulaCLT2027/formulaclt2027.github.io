create table if not exists public.race_gallery_media (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers(id) on delete cascade,
  media_type text not null check (media_type in ('image', 'video')),
  storage_path text not null unique,
  original_file_name text not null,
  caption text not null default '',
  content_type text not null,
  file_size_bytes bigint not null,
  created_at timestamptz not null default now(),
  constraint race_gallery_caption_length
    check (char_length(btrim(caption)) <= 180),
  constraint race_gallery_filename_length
    check (char_length(original_file_name) between 1 and 160),
  constraint race_gallery_storage_path_owner
    check (storage_path like driver_id::text || '/%'),
  constraint race_gallery_file_size
    check (
      (media_type = 'image' and file_size_bytes between 16 and 10485760)
      or
      (media_type = 'video' and file_size_bytes between 16 and 52428800)
    ),
  constraint race_gallery_content_type
    check (
      (media_type = 'image' and content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif'))
      or
      (media_type = 'video' and content_type in ('video/mp4', 'video/webm'))
    )
);

create index if not exists race_gallery_media_created_at_idx
  on public.race_gallery_media (created_at desc);

create index if not exists race_gallery_media_driver_id_idx
  on public.race_gallery_media (driver_id, created_at desc);

alter table public.race_gallery_media enable row level security;

revoke all on table public.race_gallery_media from public, anon, authenticated;
grant select on table public.race_gallery_media to anon, authenticated;

drop policy if exists "Public can view race gallery" on public.race_gallery_media;
create policy "Public can view race gallery"
  on public.race_gallery_media
  for select
  to anon, authenticated
  using (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'race-gallery',
  'race-gallery',
  true,
  52428800,
  array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
