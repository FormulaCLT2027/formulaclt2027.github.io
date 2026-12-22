-- Centralized, public-read / admin-write configuration for the 2027 season.
create table if not exists public.season_setup (
  season_year integer primary key check (season_year between 2020 and 2100),
  teams_duos_confirmed boolean not null default false,
  kart_numbers_confirmed boolean not null default false,
  calendar_confirmed boolean not null default false,
  scoring_system text not null default '' check (char_length(scoring_system) <= 3000),
  regulations text not null default '' check (char_length(regulations) <= 12000),
  tiebreakers text not null default '' check (char_length(tiebreakers) <= 3000),
  meeting_notes text not null default '' check (char_length(meeting_notes) <= 6000),
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.season_setup enable row level security;

drop policy if exists "Public can view season setup" on public.season_setup;
create policy "Public can view season setup"
  on public.season_setup for select to anon, authenticated
  using (true);

drop policy if exists "Admins can insert season setup" on public.season_setup;
create policy "Admins can insert season setup"
  on public.season_setup for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "Admins can update season setup" on public.season_setup;
create policy "Admins can update season setup"
  on public.season_setup for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.season_setup to anon, authenticated;
grant insert, update on public.season_setup to authenticated;

insert into public.season_setup (season_year)
values (2027)
on conflict (season_year) do nothing;
