-- Restrict circuit annotations to pilots with admin-issued access codes.
create table if not exists private.driver_circuit_access (
  driver_id uuid primary key references public.drivers(id) on delete cascade,
  access_code_hash text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid null references auth.users(id) on delete set null
);
alter table private.driver_circuit_access enable row level security;
revoke all on table private.driver_circuit_access from public, anon, authenticated;

create or replace function public.set_driver_circuit_access(
  p_driver_id uuid,
  p_access_code text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $function$
begin
  if not coalesce(private.is_admin(), false) then
    raise exception 'Somente a administração pode configurar acessos de pilotos.' using errcode = '42501';
  end if;

  if p_driver_id is null or not exists (
    select 1 from public.drivers d where d.id = p_driver_id and d.active = true
  ) then
    raise exception 'Selecione um piloto ativo.' using errcode = '22023';
  end if;

  if p_access_code is null or p_access_code !~ '^[A-Za-z0-9_-]{8,24}$' then
    raise exception 'O código deve ter de 8 a 24 caracteres, usando letras, números, hífen ou sublinhado.' using errcode = '22023';
  end if;

  insert into private.driver_circuit_access (driver_id, access_code_hash, updated_at, updated_by)
  values (p_driver_id, extensions.crypt(p_access_code, extensions.gen_salt('bf')), now(), auth.uid())
  on conflict (driver_id) do update
    set access_code_hash = excluded.access_code_hash,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  return true;
end;
$function$;

revoke all on function public.set_driver_circuit_access(uuid, text) from public, anon, authenticated;
grant execute on function public.set_driver_circuit_access(uuid, text) to authenticated;

create or replace function public.verify_circuit_pilot_access(
  p_driver_id uuid,
  p_access_code text
)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public, private, extensions
as $function$
  select
    p_driver_id is not null
    and p_access_code is not null
    and exists (
      select 1
      from private.driver_circuit_access a
      join public.drivers d on d.id = a.driver_id
      where a.driver_id = p_driver_id
        and d.active = true
        and a.access_code_hash = extensions.crypt(p_access_code, a.access_code_hash)
    );
$function$;

revoke all on function public.verify_circuit_pilot_access(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_circuit_pilot_access(uuid, text) to anon, authenticated;

drop function if exists public.submit_circuit_annotation(uuid, uuid, uuid, text, numeric, numeric, text, integer);

create function public.submit_circuit_annotation(
  p_round_id uuid,
  p_driver_id uuid,
  p_access_code text,
  p_voter_key uuid,
  p_annotation_type text,
  p_x_pct numeric,
  p_y_pct numeric,
  p_description text,
  p_speed_kmh integer default null
)
returns table (
  id uuid,
  round_id uuid,
  driver_id uuid,
  annotation_type text,
  x_pct numeric,
  y_pct numeric,
  description text,
  speed_kmh integer,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $function$
declare
  v_rate_key uuid := null;
  v_description text;
begin
  if p_round_id is null or p_driver_id is null or p_voter_key is null then
    raise exception 'Entre com seu código de piloto e selecione uma etapa.' using errcode = '22023';
  end if;

  if p_access_code is null or not exists (
    select 1
    from private.driver_circuit_access a
    join public.drivers d on d.id = a.driver_id
    where a.driver_id = p_driver_id
      and d.active = true
      and a.access_code_hash = extensions.crypt(p_access_code, a.access_code_hash)
  ) then
    raise exception 'Código de piloto inválido. Entre novamente para publicar marcações.' using errcode = '42501';
  end if;

  if p_annotation_type not in ('incident', 'speed', 'overtake', 'braking', 'racing_line') then
    raise exception 'Tipo de marcação inválido.' using errcode = '22023';
  end if;

  if p_x_pct is null or p_y_pct is null
     or p_x_pct < 0 or p_x_pct > 100
     or p_y_pct < 0 or p_y_pct > 100 then
    raise exception 'Posição da marcação inválida.' using errcode = '22023';
  end if;

  v_description := btrim(coalesce(p_description, ''));
  if char_length(v_description) < 4 or char_length(v_description) > 240 then
    raise exception 'A descrição deve ter entre 4 e 240 caracteres.' using errcode = '22023';
  end if;

  if p_annotation_type = 'speed' then
    if p_speed_kmh is null or p_speed_kmh < 5 or p_speed_kmh > 150 then
      raise exception 'Informe uma velocidade entre 5 e 150 km/h.' using errcode = '22023';
    end if;
  elsif p_speed_kmh is not null then
    raise exception 'Velocidade só pode ser informada em um pico de velocidade.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.rounds r
    where r.id = p_round_id and r.circuit_image_url is not null
  ) then
    raise exception 'O mapa desta etapa ainda não foi publicado.' using errcode = '22023';
  end if;

  insert into private.circuit_annotation_rate_limits (voter_key, last_submission_at)
  values (p_voter_key, now())
  on conflict (voter_key) do update
    set last_submission_at = excluded.last_submission_at
    where private.circuit_annotation_rate_limits.last_submission_at <= now() - interval '30 seconds'
  returning voter_key into v_rate_key;

  if v_rate_key is null then
    raise exception 'Aguarde 30 segundos antes de enviar outra marcação.' using errcode = 'P0001';
  end if;

  return query
  insert into public.circuit_annotations (
    round_id, driver_id, annotation_type, x_pct, y_pct, description, speed_kmh
  )
  values (
    p_round_id, p_driver_id, p_annotation_type, p_x_pct, p_y_pct, v_description, p_speed_kmh
  )
  returning circuit_annotations.id, circuit_annotations.round_id, circuit_annotations.driver_id,
            circuit_annotations.annotation_type, circuit_annotations.x_pct, circuit_annotations.y_pct,
            circuit_annotations.description, circuit_annotations.speed_kmh, circuit_annotations.created_at;
end;
$function$;

revoke all on function public.submit_circuit_annotation(uuid, uuid, text, uuid, text, numeric, numeric, text, integer) from public, anon, authenticated;
grant execute on function public.submit_circuit_annotation(uuid, uuid, text, uuid, text, numeric, numeric, text, integer) to anon, authenticated;
