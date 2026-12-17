-- Fórmula CLT 2027 — schema inicial
-- Acesso público somente para leitura; todas as gravações exigem admin.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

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
  status text not null default 'upcoming'
    check (status in ('upcoming', 'completed', 'postponed')),
  created_at timestamptz not null default now()
);

create table if not exists private.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.teams enable row level security;
alter table public.drivers enable row level security;
alter table public.rounds enable row level security;
alter table private.admin_users enable row level security;

revoke all on table private.admin_users from public, anon, authenticated;

-- Esta função privilegiada fica fora do schema exposto pela API.
-- Ela só retorna verdadeiro para um usuário autenticado listado em private.admin_users.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from private.admin_users a
      where a.user_id = (select auth.uid())
    );
$$;

revoke all on function private.is_admin() from public, anon, authenticated;
grant execute on function private.is_admin() to authenticated;

-- RPC público sem privilégios elevados: delega a verificação à função privada.
create or replace function public.is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.is_admin();
$$;

revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

drop policy if exists "Public can read teams" on public.teams;
create policy "Public can read teams"
  on public.teams for select to anon, authenticated
  using (true);
drop policy if exists "Admins manage teams" on public.teams;
create policy "Admins manage teams"
  on public.teams for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Public can read drivers" on public.drivers;
create policy "Public can read drivers"
  on public.drivers for select to anon, authenticated
  using (true);
drop policy if exists "Admins manage drivers" on public.drivers;
create policy "Admins manage drivers"
  on public.drivers for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Public can read rounds" on public.rounds;
create policy "Public can read rounds"
  on public.rounds for select to anon, authenticated
  using (true);
drop policy if exists "Admins manage rounds" on public.rounds;
create policy "Admins manage rounds"
  on public.rounds for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.teams, public.drivers, public.rounds to anon, authenticated;
grant insert, update, delete on public.teams, public.drivers, public.rounds to authenticated;

insert into public.rounds (round_number, title)
values
  (1, 'Etapa 01'), (2, 'Etapa 02'), (3, 'Etapa 03'), (4, 'Etapa 04'),
  (5, 'Etapa 05'), (6, 'Etapa 06'), (7, 'Etapa 07'), (8, 'Etapa 08'),
  (9, 'Etapa 09'), (10, 'Etapa 10'), (11, 'Etapa 11'), (12, 'Etapa 12')
on conflict (round_number) do nothing;
