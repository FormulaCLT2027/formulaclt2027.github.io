-- Interactive circuit maps and crowd-sourced driver notes.
alter table public.rounds
  add column if not exists circuit_image_url text,
  add column if not exists circuit_path jsonb not null default '[]'::jsonb;

alter table public.rounds
  drop constraint if exists chk_rounds_circuit_path_array;

alter table public.rounds
  add constraint chk_rounds_circuit_path_array
  check (jsonb_typeof(circuit_path) = 'array' and jsonb_array_length(circuit_path) <= 1000);

alter table public.rounds
  drop constraint if exists chk_rounds_circuit_image_url_safe;

alter table public.rounds
  add constraint chk_rounds_circuit_image_url_safe
  check (
    circuit_image_url is null
    or (
      length(circuit_image_url) <= 2048
      and circuit_image_url ~* '^https://'
      and circuit_image_url !~* '^\\s*(javascript:|data:text/html)'
      and position(chr(10) in circuit_image_url) = 0
      and position(chr(13) in circuit_image_url) = 0
    )
  );

create table if not exists public.circuit_annotations (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  annotation_type text not null
    check (annotation_type in ('incident', 'speed', 'overtake', 'braking', 'racing_line')),
  x_pct numeric(6,3) not null check (x_pct >= 0 and x_pct <= 100),
  y_pct numeric(6,3) not null check (y_pct >= 0 and y_pct <= 100),
  description text not null check (char_length(description) between 4 and 240),
  speed_kmh integer null check (speed_kmh is null or speed_kmh between 5 and 150),
  created_at timestamptz not null default now(),
  constraint chk_circuit_annotation_speed
    check (
      (annotation_type = 'speed' and speed_kmh is not null)
      or (annotation_type <> 'speed' and speed_kmh is null)
    )
);

create index if not exists circuit_annotations_round_created_idx
  on public.circuit_annotations (round_id, created_at desc);
create index if not exists circuit_annotations_driver_idx
  on public.circuit_annotations (driver_id, created_at desc);

alter table public.circuit_annotations enable row level security;
revoke all on table public.circuit_annotations from public, anon, authenticated;
grant select on table public.circuit_annotations to anon, authenticated;
grant delete on table public.circuit_annotations to authenticated;

drop policy if exists "Public can read circuit annotations" on public.circuit_annotations;
create policy "Public can read circuit annotations"
  on public.circuit_annotations for select to anon, authenticated
  using (true);

drop policy if exists "Admins can delete circuit annotations" on public.circuit_annotations;
create policy "Admins can delete circuit annotations"
  on public.circuit_annotations for delete to authenticated
  using ((select private.is_admin()));

create table if not exists private.circuit_annotation_rate_limits (
  voter_key uuid primary key,
  last_submission_at timestamptz not null
);
alter table private.circuit_annotation_rate_limits enable row level security;
revoke all on table private.circuit_annotation_rate_limits from public, anon, authenticated;

create or replace function public.submit_circuit_annotation(
  p_round_id uuid,
  p_driver_id uuid,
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
set search_path = pg_catalog, public, private
as $function$
declare
  v_rate_key uuid := null;
  v_description text;
begin
  if p_round_id is null or p_driver_id is null or p_voter_key is null then
    raise exception 'Selecione a etapa e o piloto antes de enviar.' using errcode = '22023';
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

  if not exists (
    select 1 from public.drivers d
    where d.id = p_driver_id and d.active = true
  ) then
    raise exception 'Piloto não encontrado ou inativo.' using errcode = '22023';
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

revoke all on function public.submit_circuit_annotation(uuid, uuid, uuid, text, numeric, numeric, text, integer) from public, anon, authenticated;
grant execute on function public.submit_circuit_annotation(uuid, uuid, uuid, text, numeric, numeric, text, integer) to anon, authenticated;
