-- Public pilot profile fields; only code-verified pilots may edit them.
alter table public.drivers
  add column if not exists nickname text,
  add column if not exists bio text,
  add column if not exists instagram_handle text,
  add column if not exists profile_updated_at timestamptz;

alter table public.drivers
  drop constraint if exists chk_driver_nickname_length;
alter table public.drivers
  add constraint chk_driver_nickname_length
  check (nickname is null or char_length(btrim(nickname)) between 2 and 24);

alter table public.drivers
  drop constraint if exists chk_driver_bio_length;
alter table public.drivers
  add constraint chk_driver_bio_length
  check (bio is null or char_length(bio) <= 500);

alter table public.drivers
  drop constraint if exists chk_driver_instagram_handle;
alter table public.drivers
  add constraint chk_driver_instagram_handle
  check (instagram_handle is null or instagram_handle ~ '^[A-Za-z0-9._]{1,30}$');

create or replace function public.update_driver_public_profile(
  p_driver_id uuid,
  p_access_code text,
  p_nickname text,
  p_bio text,
  p_instagram_handle text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $function$
declare
  v_nickname text := nullif(btrim(coalesce(p_nickname, '')), '');
  v_bio text := nullif(btrim(coalesce(p_bio, '')), '');
  v_instagram text := nullif(regexp_replace(btrim(coalesce(p_instagram_handle, '')), '^@', ''), '');
begin
  if p_driver_id is null or p_access_code is null then
    raise exception 'Entre com o código individual do piloto.' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from private.driver_circuit_access a
    join public.drivers d on d.id = a.driver_id
    where a.driver_id = p_driver_id
      and d.active = true
      and a.access_code_hash = extensions.crypt(p_access_code, a.access_code_hash)
  ) then
    raise exception 'Código de piloto inválido. Entre novamente para editar o perfil.' using errcode = '42501';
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
  set nickname = v_nickname,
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

revoke all on function public.update_driver_public_profile(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.update_driver_public_profile(uuid, text, text, text, text) to anon, authenticated;
