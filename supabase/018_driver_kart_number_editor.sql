-- Allow administrators and verified individual pilots to update the kart number.
-- The pilot's individual access code is checked inside the database function.
-- '00' remains a shared provisional number until the grid is finalized.

create or replace function public.update_driver_profile_with_kart(
  p_driver_id uuid,
  p_access_code text,
  p_kart_number text,
  p_nickname text,
  p_bio text,
  p_instagram_handle text
)
returns boolean
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'extensions'
as $function$
declare
  v_kart_number text := btrim(coalesce(p_kart_number, ''));
  v_nickname text := nullif(btrim(coalesce(p_nickname, '')), '');
  v_bio text := nullif(btrim(coalesce(p_bio, '')), '');
  v_instagram text := nullif(regexp_replace(btrim(coalesce(p_instagram_handle, '')), '^@', ''), '');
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

  if not exists (
    select 1 from public.drivers d
    where d.id = p_driver_id and d.active = true
  ) then
    raise exception 'Piloto não encontrado ou inativo.' using errcode = '22023';
  end if;

  if v_kart_number !~ '^[0-9]{1,3}$' then
    raise exception 'O número do kart deve conter de 1 a 3 dígitos.' using errcode = '22023';
  end if;

  if v_kart_number <> '00' and exists (
    select 1
    from public.drivers d
    where d.id <> p_driver_id
      and d.active = true
      and d.kart_number <> '00'
      and d.kart_number ~ '^[0-9]{1,3}$'
      and d.kart_number::integer = v_kart_number::integer
  ) then
    raise exception 'Esse número já está atribuído a outro piloto. Escolha outro número.' using errcode = '23505';
  end if;

  if v_nickname is not null and char_length(v_nickname) not between 2 and 24 then
    raise exception 'O apelido deve ter de 2 a 24 caracteres.' using errcode = '22023';
  end if;

  if v_bio is not null and char_length(v_bio) > 500 then
    raise exception 'A biografia pode ter no máximo 500 caracteres.' using errcode = '22023';
  end if;

  if v_instagram is not null and v_instagram !~ '^[A-Za-z0-9._]{1,30}$' then
    raise exception 'Informe somente o usuário do Instagram, sem URL.' using errcode = '22023';
  end if;

  update public.drivers
  set kart_number = v_kart_number,
      nickname = v_nickname,
      bio = v_bio,
      instagram_handle = v_instagram,
      profile_updated_at = now()
  where id = p_driver_id
    and active = true;

  if not found then
    raise exception 'Piloto não encontrado ou inativo.' using errcode = '22023';
  end if;

  return true;
end;
$function$;

revoke all on function public.update_driver_profile_with_kart(uuid, text, text, text, text, text) from public;
grant execute on function public.update_driver_profile_with_kart(uuid, text, text, text, text, text) to anon, authenticated;
