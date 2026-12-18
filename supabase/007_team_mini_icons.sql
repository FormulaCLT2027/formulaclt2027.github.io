alter table public.teams
  add column if not exists icon_url text;

alter table public.teams
  drop constraint if exists chk_teams_icon_url_safe;

alter table public.teams
  add constraint chk_teams_icon_url_safe
  check (
    icon_url is null
    or (
      length(icon_url) <= 2048
      and icon_url !~* '^\\s*(javascript:|data:text/html)'
      and position(chr(10) in icon_url) = 0
      and position(chr(13) in icon_url) = 0
    )
  );
