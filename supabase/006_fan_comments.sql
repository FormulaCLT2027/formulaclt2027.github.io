-- Public comments for the Fórmula CLT 2027 fan area.
-- Names are structurally validated, raw visitor keys remain private,
-- and public visitors can submit only through a rate-limited RPC.

create table public.fan_comments (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers(id) on delete cascade,
  display_name text not null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint fan_comments_display_name_length check (char_length(display_name) between 4 and 60),
  constraint fan_comments_body_length check (char_length(body) between 4 and 400)
);

create index fan_comments_created_at_idx
  on public.fan_comments (created_at desc);
create index fan_comments_driver_created_at_idx
  on public.fan_comments (driver_id, created_at desc);

alter table public.fan_comments enable row level security;
revoke all on table public.fan_comments from public, anon, authenticated;
grant select on table public.fan_comments to anon, authenticated;
grant delete on table public.fan_comments to authenticated;

create policy "Public can read fan comments"
  on public.fan_comments for select to anon, authenticated using (true);

create policy "Admins can delete fan comments"
  on public.fan_comments for delete to authenticated
  using ((select public.is_admin()));

create table private.fan_comment_rate_limits (
  voter_key uuid primary key,
  last_comment_at timestamptz not null
);
alter table private.fan_comment_rate_limits enable row level security;
revoke all on table private.fan_comment_rate_limits from public, anon, authenticated;

create or replace function public.submit_fan_comment(
  p_driver_id uuid,
  p_voter_key uuid,
  p_display_name text,
  p_body text
)
returns table (
  id uuid,
  driver_id uuid,
  display_name text,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_display_name text;
  v_words text[];
  v_word text;
  v_rate_key uuid := null;
  v_body text;
begin
  if p_driver_id is null or p_voter_key is null then
    raise exception 'Identifique seu navegador e escolha um piloto.' using errcode = '22023';
  end if;
  if p_display_name is null then
    raise exception 'Informe seu nome e sobrenome.' using errcode = '22023';
  end if;

  v_display_name := regexp_replace(btrim(p_display_name), '[[:space:]]+', ' ', 'g');
  if char_length(v_display_name) < 4 or char_length(v_display_name) > 60 then
    raise exception 'O nome deve ter entre 4 e 60 caracteres.' using errcode = '22023';
  end if;
  if v_display_name !~ '^[[:alpha:]][[:alpha:]''’-]{1,}( [[:alpha:]][[:alpha:]''’-]{1,})+$' then
    raise exception 'Use nome e sobrenome, somente com letras. Números, apelidos e palavras soltas não são aceitos.' using errcode = '22023';
  end if;

  v_words := regexp_split_to_array(lower(v_display_name), ' ');
  foreach v_word in array v_words loop
    if v_word = any (array[
      'teste', 'test', 'anonimo', 'anônimo', 'anonima', 'anônima',
      'anonymous', 'torcida', 'torcedor', 'torcedora', 'visitante',
      'usuario', 'usuário', 'admin', 'administrador', 'administradora',
      'name', 'nome', 'semnome', 'apelido', 'fan', 'fã', 'fa', 'user',
      'guest', 'bot', 'robot', 'qwerty', 'asdf', 'kkkk', 'hahaha',
      'haha', 'lol', 'abc', 'abcdef', '123'
    ]) then
      raise exception 'Digite seu nome e sobrenome, não palavras genéricas.' using errcode = '22023';
    end if;
  end loop;

  if p_body is null then
    raise exception 'Escreva seu comentário antes de publicar.' using errcode = '22023';
  end if;
  v_body := btrim(p_body);
  if char_length(v_body) < 4 or char_length(v_body) > 400 then
    raise exception 'O comentário deve ter entre 4 e 400 caracteres.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.drivers d
    where d.id = p_driver_id and d.active = true
  ) then
    raise exception 'Piloto não encontrado ou inativo.' using errcode = '22023';
  end if;

  insert into private.fan_comment_rate_limits (voter_key, last_comment_at)
  values (p_voter_key, now())
  on conflict (voter_key) do update
    set last_comment_at = excluded.last_comment_at
    where private.fan_comment_rate_limits.last_comment_at <= now() - interval '30 seconds'
  returning voter_key into v_rate_key;

  if v_rate_key is null then
    raise exception 'Aguarde 30 segundos antes de publicar outro comentário.' using errcode = 'P0001';
  end if;

  return query
  insert into public.fan_comments (driver_id, display_name, body)
  values (p_driver_id, v_display_name, v_body)
  returning fan_comments.id, fan_comments.driver_id, fan_comments.display_name,
            fan_comments.body, fan_comments.created_at;
end;
$function$;

revoke all on function public.submit_fan_comment(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.submit_fan_comment(uuid, uuid, text, text) to anon, authenticated;
