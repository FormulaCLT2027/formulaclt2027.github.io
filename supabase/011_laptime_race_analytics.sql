-- LapTime race report imports and season performance analytics.
create table if not exists public.race_sessions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  session_name text not null check (char_length(btrim(session_name)) between 2 and 80),
  session_kind text not null check (session_kind in ('practice','qualifying','race','time_trial','other')),
  report_title text null check (report_title is null or char_length(report_title) <= 180),
  report_file_name text not null check (char_length(report_file_name) between 1 and 220),
  report_storage_path text not null,
  report_sha256 char(64) not null check (report_sha256 ~ '^[a-f0-9]{64}$'),
  imported_by uuid not null references auth.users(id) on delete restrict,
  imported_at timestamptz not null default now(),
  unique (round_id, report_sha256),
  unique (report_storage_path)
);

create table if not exists public.race_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.race_sessions(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete restrict,
  position integer not null check (position between 1 and 100),
  reported_kart_number text not null check (char_length(reported_kart_number) between 1 and 12),
  reported_driver_name text not null check (char_length(btrim(reported_driver_name)) between 2 and 100),
  best_lap_number integer null check (best_lap_number is null or best_lap_number between 1 and 500),
  best_lap_ms integer not null check (best_lap_ms between 1000 and 600000),
  laps_completed integer not null check (laps_completed between 0 and 500),
  total_time_ms bigint null check (total_time_ms is null or total_time_ms between 1000 and 86400000),
  gap_to_leader_ms bigint null check (gap_to_leader_ms is null or gap_to_leader_ms between 0 and 86400000),
  gap_to_next_ms bigint null check (gap_to_next_ms is null or gap_to_next_ms between 0 and 86400000),
  average_speed_kmh numeric(6,2) null check (average_speed_kmh is null or average_speed_kmh between 0 and 250),
  created_at timestamptz not null default now(),
  unique (session_id, driver_id)
);

create index if not exists race_sessions_round_idx
  on public.race_sessions (round_id, imported_at);
create index if not exists race_results_session_idx
  on public.race_results (session_id, position);
create index if not exists race_results_driver_idx
  on public.race_results (driver_id, session_id);

alter table public.race_sessions enable row level security;
alter table public.race_results enable row level security;

revoke all on table public.race_sessions from public, anon, authenticated;
revoke all on table public.race_results from public, anon, authenticated;
grant select on table public.race_sessions to anon, authenticated;
grant select on table public.race_results to anon, authenticated;
grant delete on table public.race_sessions to authenticated;
grant delete on table public.race_results to authenticated;

drop policy if exists "Public can read race sessions" on public.race_sessions;
create policy "Public can read race sessions"
  on public.race_sessions for select to anon, authenticated
  using (true);

drop policy if exists "Admins can delete race sessions" on public.race_sessions;
create policy "Admins can delete race sessions"
  on public.race_sessions for delete to authenticated
  using ((select private.is_admin()));

drop policy if exists "Public can read race results" on public.race_results;
create policy "Public can read race results"
  on public.race_results for select to anon, authenticated
  using (true);

drop policy if exists "Admins can delete race results" on public.race_results;
create policy "Admins can delete race results"
  on public.race_results for delete to authenticated
  using ((select private.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('race-reports', 'race-reports', false, 15728640, array['application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload race reports" on storage.objects;
create policy "Admins upload race reports"
on storage.objects for insert to authenticated
with check (bucket_id = 'race-reports' and (select private.is_admin()));

drop policy if exists "Admins read race reports" on storage.objects;
create policy "Admins read race reports"
on storage.objects for select to authenticated
using (bucket_id = 'race-reports' and (select private.is_admin()));

drop policy if exists "Admins delete race reports" on storage.objects;
create policy "Admins delete race reports"
on storage.objects for delete to authenticated
using (bucket_id = 'race-reports' and (select private.is_admin()));

create or replace function public.publish_laptime_import(
  p_round_id uuid,
  p_session_name text,
  p_session_kind text,
  p_report_title text,
  p_report_file_name text,
  p_report_storage_path text,
  p_report_sha256 text,
  p_results jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_session_id uuid;
  v_result_count integer;
begin
  if auth.uid() is null or not coalesce(private.is_admin(), false) then
    raise exception 'Somente administradores podem importar relatórios LapTime.' using errcode = '42501';
  end if;

  if p_round_id is null or not exists (
    select 1 from public.rounds where id = p_round_id
  ) then
    raise exception 'Selecione uma etapa válida.' using errcode = '22023';
  end if;

  if p_session_name is null or char_length(btrim(p_session_name)) not between 2 and 80 then
    raise exception 'Informe o nome da sessão (2 a 80 caracteres).' using errcode = '22023';
  end if;

  if p_session_kind not in ('practice','qualifying','race','time_trial','other') then
    raise exception 'Tipo de sessão inválido.' using errcode = '22023';
  end if;

  if p_report_file_name is null or char_length(p_report_file_name) not between 1 and 220 then
    raise exception 'Nome do PDF inválido.' using errcode = '22023';
  end if;

  if p_report_sha256 is null or p_report_sha256 !~ '^[a-f0-9]{64}$' then
    raise exception 'Identificador SHA-256 do relatório inválido.' using errcode = '22023';
  end if;

  if p_report_storage_path is distinct from (p_round_id::text || '/' || p_report_sha256 || '.pdf') then
    raise exception 'Caminho de armazenamento do relatório inválido.' using errcode = '22023';
  end if;

  if p_results is null or jsonb_typeof(p_results) <> 'array' then
    raise exception 'Os resultados do PDF não estão em formato válido.' using errcode = '22023';
  end if;

  v_result_count := jsonb_array_length(p_results);
  if v_result_count < 1 or v_result_count > 100 then
    raise exception 'O PDF deve conter entre 1 e 100 resultados para importar.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_results) as item(
      driver_id uuid,
      position integer,
      reported_kart_number text,
      reported_driver_name text,
      best_lap_number integer,
      best_lap_ms integer,
      laps_completed integer,
      total_time_ms bigint,
      gap_to_leader_ms bigint,
      gap_to_next_ms bigint,
      average_speed_kmh numeric
    )
    left join public.drivers d on d.id = item.driver_id and d.active = true
    where d.id is null
       or item.position is null or item.position not between 1 and 100
       or item.reported_kart_number is null or char_length(item.reported_kart_number) not between 1 and 12
       or item.reported_driver_name is null or char_length(btrim(item.reported_driver_name)) not between 2 and 100
       or item.best_lap_ms is null or item.best_lap_ms not between 1000 and 600000
       or item.laps_completed is null or item.laps_completed not between 0 and 500
       or (item.best_lap_number is not null and item.best_lap_number not between 1 and 500)
       or (item.total_time_ms is not null and item.total_time_ms not between 1000 and 86400000)
       or (item.gap_to_leader_ms is not null and item.gap_to_leader_ms not between 0 and 86400000)
       or (item.gap_to_next_ms is not null and item.gap_to_next_ms not between 0 and 86400000)
       or (item.average_speed_kmh is not null and item.average_speed_kmh not between 0 and 250)
  ) then
    raise exception 'Há resultados inválidos ou pilotos não cadastrados. Revise o mapeamento antes de importar.' using errcode = '22023';
  end if;

  if (
    select count(distinct item.driver_id)
    from jsonb_to_recordset(p_results) as item(driver_id uuid)
  ) <> v_result_count then
    raise exception 'O mesmo piloto aparece mais de uma vez no relatório. Revise a importação.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.race_sessions
    where round_id = p_round_id and report_sha256 = p_report_sha256
  ) then
    raise exception 'Este PDF já foi importado para a etapa selecionada.' using errcode = '23505';
  end if;

  insert into public.race_sessions (
    round_id, session_name, session_kind, report_title,
    report_file_name, report_storage_path, report_sha256, imported_by
  )
  values (
    p_round_id, btrim(p_session_name), p_session_kind,
    nullif(btrim(coalesce(p_report_title, '')), ''),
    p_report_file_name, p_report_storage_path, p_report_sha256, auth.uid()
  )
  returning id into v_session_id;

  insert into public.race_results (
    session_id, driver_id, position, reported_kart_number, reported_driver_name,
    best_lap_number, best_lap_ms, laps_completed, total_time_ms,
    gap_to_leader_ms, gap_to_next_ms, average_speed_kmh
  )
  select
    v_session_id, item.driver_id, item.position, item.reported_kart_number,
    btrim(item.reported_driver_name), item.best_lap_number, item.best_lap_ms,
    item.laps_completed, item.total_time_ms, item.gap_to_leader_ms,
    item.gap_to_next_ms, item.average_speed_kmh
  from jsonb_to_recordset(p_results) as item(
    driver_id uuid,
    position integer,
    reported_kart_number text,
    reported_driver_name text,
    best_lap_number integer,
    best_lap_ms integer,
    laps_completed integer,
    total_time_ms bigint,
    gap_to_leader_ms bigint,
    gap_to_next_ms bigint,
    average_speed_kmh numeric
  );

  return v_session_id;
end;
$function$;

revoke all on function public.publish_laptime_import(uuid, text, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.publish_laptime_import(uuid, text, text, text, text, text, text, jsonb) to authenticated;
