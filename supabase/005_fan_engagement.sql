-- Public fan participation for Fórmula CLT 2027.
-- Raw vote identities stay in the private schema; the public API exposes
-- only per-driver totals and the current browser's own reaction state.

create table private.driver_fan_votes (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers(id) on delete cascade,
  voter_key uuid not null,
  reaction text not null check (reaction in ('like', 'favorite')),
  created_at timestamptz not null default now(),
  constraint driver_fan_votes_unique_reaction unique (driver_id, voter_key, reaction)
);

create index driver_fan_votes_driver_reaction_idx
  on private.driver_fan_votes (driver_id, reaction);

alter table private.driver_fan_votes enable row level security;
revoke all on table private.driver_fan_votes from public, anon, authenticated;

create or replace function public.toggle_driver_fan_vote(
  p_driver_id uuid,
  p_voter_key uuid,
  p_reaction text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_removed_id uuid := null;
  v_inserted_id uuid := null;
begin
  if p_driver_id is null or p_voter_key is null then
    raise exception 'Piloto e identificador da torcida são obrigatórios.' using errcode = '22023';
  end if;
  if p_reaction is null or p_reaction not in ('like', 'favorite') then
    raise exception 'Tipo de reação inválido.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.drivers d
    where d.id = p_driver_id and d.active = true
  ) then
    raise exception 'Piloto não encontrado ou inativo.' using errcode = '22023';
  end if;

  delete from private.driver_fan_votes v
  where v.driver_id = p_driver_id
    and v.voter_key = p_voter_key
    and v.reaction = p_reaction
  returning v.id into v_removed_id;
  if v_removed_id is not null then
    return false;
  end if;

  insert into private.driver_fan_votes (driver_id, voter_key, reaction)
  values (p_driver_id, p_voter_key, p_reaction)
  on conflict (driver_id, voter_key, reaction) do nothing
  returning id into v_inserted_id;
  return v_inserted_id is not null;
end;
$function$;

create or replace function public.get_driver_fan_stats(p_voter_key uuid)
returns table (
  driver_id uuid,
  likes bigint,
  favorites bigint,
  viewer_liked boolean,
  viewer_favorited boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public, private
as $function$
  select
    d.id as driver_id,
    count(v.id) filter (where v.reaction = 'like')::bigint as likes,
    count(v.id) filter (where v.reaction = 'favorite')::bigint as favorites,
    exists (
      select 1 from private.driver_fan_votes own_like
      where own_like.driver_id = d.id
        and own_like.voter_key = p_voter_key
        and own_like.reaction = 'like'
    ) as viewer_liked,
    exists (
      select 1 from private.driver_fan_votes own_favorite
      where own_favorite.driver_id = d.id
        and own_favorite.voter_key = p_voter_key
        and own_favorite.reaction = 'favorite'
    ) as viewer_favorited
  from public.drivers d
  left join private.driver_fan_votes v on v.driver_id = d.id
  where d.active = true
  group by d.id;
$function$;

-- These SECURITY DEFINER RPCs are intentional public endpoints. They return
-- only aggregate totals / toggle a single validated reaction, never raw votes.
revoke all on function public.toggle_driver_fan_vote(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.get_driver_fan_stats(uuid) from public, anon, authenticated;
grant execute on function public.toggle_driver_fan_vote(uuid, uuid, text) to anon, authenticated;
grant execute on function public.get_driver_fan_stats(uuid) to anon, authenticated;
