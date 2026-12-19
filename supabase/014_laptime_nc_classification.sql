alter table public.race_results
  add column if not exists is_classified boolean not null default true;

comment on column public.race_results.is_classified is
  'Whether the LapTime report marks this participant with an official numeric finishing position. NC rows remain available for lap and speed metrics.';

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
      is_classified boolean,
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
    raise exception 'O mesmo piloto aparece mais de uma vez no relatório. Revise o mapeamento.' using errcode = '22023';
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
    session_id, driver_id, position, is_classified, reported_kart_number, reported_driver_name,
    best_lap_number, best_lap_ms, laps_completed, total_time_ms,
    gap_to_leader_ms, gap_to_next_ms, average_speed_kmh
  )
  select
    v_session_id, item.driver_id, item.position, coalesce(item.is_classified, true), item.reported_kart_number,
    btrim(item.reported_driver_name), item.best_lap_number, item.best_lap_ms,
    item.laps_completed, item.total_time_ms, item.gap_to_leader_ms,
    item.gap_to_next_ms, item.average_speed_kmh
  from jsonb_to_recordset(p_results) as item(
    driver_id uuid,
    position integer,
    is_classified boolean,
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
