-- 002: separar as políticas de escrita administrativa das políticas de leitura pública
-- A leitura continua pública; INSERT, UPDATE e DELETE exigem public.is_admin().

drop policy if exists "Admins manage teams" on public.teams;
drop policy if exists "Admins insert teams" on public.teams;
create policy "Admins insert teams"
  on public.teams for insert to authenticated
  with check ((select public.is_admin()));
drop policy if exists "Admins update teams" on public.teams;
create policy "Admins update teams"
  on public.teams for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
drop policy if exists "Admins delete teams" on public.teams;
create policy "Admins delete teams"
  on public.teams for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins manage drivers" on public.drivers;
drop policy if exists "Admins insert drivers" on public.drivers;
create policy "Admins insert drivers"
  on public.drivers for insert to authenticated
  with check ((select public.is_admin()));
drop policy if exists "Admins update drivers" on public.drivers;
create policy "Admins update drivers"
  on public.drivers for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
drop policy if exists "Admins delete drivers" on public.drivers;
create policy "Admins delete drivers"
  on public.drivers for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins manage rounds" on public.rounds;
drop policy if exists "Admins insert rounds" on public.rounds;
create policy "Admins insert rounds"
  on public.rounds for insert to authenticated
  with check ((select public.is_admin()));
drop policy if exists "Admins update rounds" on public.rounds;
create policy "Admins update rounds"
  on public.rounds for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
drop policy if exists "Admins delete rounds" on public.rounds;
create policy "Admins delete rounds"
  on public.rounds for delete to authenticated
  using ((select public.is_admin()));
