-- Add the driver's ISO 3166-1 alpha-2 nationality code.
alter table public.drivers
  add column if not exists nationality_code text;

alter table public.drivers
  drop constraint if exists drivers_nationality_code_check;

alter table public.drivers
  add constraint drivers_nationality_code_check
  check (nationality_code is null or nationality_code ~ '^[A-Z]{2}$');

-- Pilots can update only their own nationality with their individual access code.
-- Organization admins may update any active pilot.
create or replace function public.update_driver_nationality(
  p_driver_id uuid,
  p_access_code text,
  p_nationality_code text
)
returns boolean
language plpgsql
security definer
set search_path = 'pg_catalog', 'public', 'private', 'extensions'
as $function$
declare
  v_nationality_code text := nullif(upper(btrim(coalesce(p_nationality_code, ''))), '');
begin
  if p_driver_id is null then
    raise exception 'Piloto não informado.' using errcode = '22023';
  end if;

  if not coalesce(private.is_admin(), false) then
    if p_access_code is null or not exists (
      select 1
      from private.driver_circuit_access a
      join public.drivers d on d.id = a.driver_id
      where a.driver_id = p_driver_id
        and d.active = true
        and a.access_code_hash = extensions.crypt(p_access_code, a.access_code_hash)
    ) then
      raise exception 'Código de piloto inválido. Entre novamente para editar seu perfil.' using errcode = '42501';
    end if;
  end if;

  if v_nationality_code is not null and v_nationality_code !~ '^[A-Z]{2}$' then
    raise exception 'Selecione uma nacionalidade válida.' using errcode = '22023';
  end if;

  update public.drivers
  set nationality_code = v_nationality_code,
      profile_updated_at = now()
  where id = p_driver_id
    and active = true;

  if not found then
    raise exception 'Piloto não encontrado ou inativo.' using errcode = '22023';
  end if;

  return true;
end;
$function$;

revoke all on function public.update_driver_nationality(uuid, text, text) from public;
grant execute on function public.update_driver_nationality(uuid, text, text) to anon, authenticated;
