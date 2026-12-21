-- Public news and official announcements for the Formula CLT newsroom.
create table if not exists public.news_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 5 and 140),
  category text not null default 'Comunicado'
    check (category in ('Comunicado', 'Temporada', 'Etapa', 'Bastidores', 'Escuderia')),
  excerpt text not null check (char_length(btrim(excerpt)) between 10 and 320),
  body text not null check (char_length(btrim(body)) between 20 and 8000),
  cover_image_url text null
    check (
      cover_image_url is null
      or (
        length(cover_image_url) <= 2048
        and cover_image_url ~* '^https://'
        and cover_image_url !~* '^\\s*(javascript:|data:text/html)'
        and position(chr(10) in cover_image_url) = 0
        and position(chr(13) in cover_image_url) = 0
      )
    ),
  is_published boolean not null default false,
  is_featured boolean not null default false,
  published_at timestamptz null,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint news_posts_published_at_required check (not is_published or published_at is not null)
);

create index if not exists news_posts_publication_idx
  on public.news_posts (published_at desc, created_at desc)
  where is_published = true;

alter table public.news_posts enable row level security;

drop policy if exists "Public can view published news and admins can view all" on public.news_posts;
create policy "Public can view published news and admins can view all"
  on public.news_posts for select to anon, authenticated
  using (is_published = true or (select public.is_admin()));

drop policy if exists "Admins can insert news posts" on public.news_posts;
create policy "Admins can insert news posts"
  on public.news_posts for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "Admins can update news posts" on public.news_posts;
create policy "Admins can update news posts"
  on public.news_posts for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Admins can delete news posts" on public.news_posts;
create policy "Admins can delete news posts"
  on public.news_posts for delete to authenticated
  using ((select public.is_admin()));

grant select on public.news_posts to anon, authenticated;
grant insert, update, delete on public.news_posts to authenticated;
