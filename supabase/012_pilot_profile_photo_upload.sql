-- Allow each code-verified pilot to update only their own profile photo.
create table if not exists private.driver_profile_photo_rate_limits (
  driver_id uuid primary key references public.drivers(id) on delete cascade,
  last_upload_at timestamptz not null
);
alter table private.driver_profile_photo_rate_limits enable row level security;
revoke all on table private.driver_profile_photo_rate_limits from public, anon, authenticated;

create or replace function public.update_driver_photo_profile(
  p_driver_id uuid,
  p_access_code text,
  p_photo_url text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $function$
declare
  v_rate_driver_id uuid := null;
  v_expected_prefix text;
begin
  if p_driver_id is null or p_access_code is null or p_photo_url is null then
    raise exception 'Entre com o código individual do piloto e selecione uma foto.' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from private.driver_circuit_access a
    join public.drivers d on d.id = a.driver_id
    where a.driver_id = p_driver_id
      and d.active = true
      and a.access_code_hash = extensions.crypt(p_access_code, a.access_code_hash)
  ) then
    raise exception 'Código de piloto inválido. Entre novamente para alterar a foto.' using errcode = '42501';
  end if;

  v_expected_prefix := 'https://jxyebapldburtudoojth.supabase.co/storage/v1/object/public/driver-photos/' || p_driver_id::text || '/';
  if length(p_photo_url) > 2048
     or p_photo_url not like v_expected_prefix || '%'
     or p_photo_url !~* '\\.(png|jpe?g|webp)(\\?.*)?$' then
    raise exception 'A foto deve ser um arquivo PNG, JPG ou WEBP do próprio perfil.' using errcode = '22023';
  end if;

  insert into private.driver_profile_photo_rate_limits (driver_id, last_upload_at)
  values (p_driver_id, now())
  on conflict (driver_id) do update
    set last_upload_at = excluded.last_upload_at
    where private.driver_profile_photo_rate_limits.last_upload_at <= now() - interval '45 seconds'
  returning driver_id into v_rate_driver_id;

  if v_rate_driver_id is null then
    raise exception 'Aguarde 45 segundos antes de trocar sua foto novamente.' using errcode = 'P0001';
  end if;

  update public.drivers
  set photo_url = p_photo_url,
      profile_updated_at = now()
  where id = p_driver_id
    and active = true;

  if not found then
    raise exception 'Piloto não encontrado ou inativo.' using errcode = '22023';
  end if;

  return true;
end;
$function$;

revoke all on function public.update_driver_photo_profile(uuid, text, text) from public, anon, authenticated;
grant execute on function public.update_driver_photo_profile(uuid, text, text) to anon, authenticated;
