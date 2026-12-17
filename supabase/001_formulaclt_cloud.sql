-- Fórmula CLT 2027 — schema inicial
-- Execute este arquivo no SQL Editor do seu projeto Supabase.

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default '#e52d3b',
  created_at timestamptz not null default now()
);

create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  kart_number text not null,
  team_id uuid references public.teams(id) on delete set null,
  points integer not null default 0 check (points >= 0),
  wins integer not null default 0 check (wins >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  round_number integer not null unique check (round_number between 1 and 12),
  title text not null,
  race_date date,
  venue text,
  status text not null default 'upcoming' check (status in ('upcoming', 'completed', 'postponed')),
  created_at timestamptz not null default now()
);

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

alter table public.teams enable row level security;
alter table public.drivers enable row level security;
alter table public.rounds enable row level security;
alter table public.admin_users enable row level security;

drop policy if exists "Public can read teams" on public.teams;
create policy "Public can read teams" on public.teams for select to anon, authenticated using (true);
drop policy if exists "Admins manage teams" on public.teams;
create policy "Admins manage teams" on public.teams for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public can read drivers" on public.drivers;
create policy "Public can read drivers" on public.drivers for select to anon, authenticated using (true);
drop policy if exists "Admins manage drivers" on public.drivers;
create policy "Admins manage drivers" on public.drivers for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public can read rounds" on public.rounds;
create policy "Public can read rounds" on public.rounds for select to anon, authenticated using (true);
drop policy if exists "Admins manage rounds" on public.rounds;
create policy "Admins manage rounds" on public.rounds for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins can read their own admin grant" on public.admin_users;
create policy "Admins can read their own admin grant" on public.admin_users for select to authenticated using (user_id = auth.uid());

grant select on public.teams, public.drivers, public.rounds to anon, authenticated;
grant insert, update, delete on public.teams, public.drivers, public.rounds to authenticated;
grant select on public.admin_users to authenticated;

insert into public.rounds (round_number, title)
values
  (1, 'Etapa 01'), (2, 'Etapa 02'), (3, 'Etapa 03'), (4, 'Etapa 04'),
  (5, 'Etapa 05'), (6, 'Etapa 06'), (7, 'Etapa 07'), (8, 'Etapa 08'),
  (9, 'Etapa 09'), (10, 'Etapa 10'), (11, 'Etapa 11'), (12, 'Etapa 12')
on conflict (round_number) do nothing;
