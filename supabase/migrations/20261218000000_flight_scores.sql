create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.player_scores (
  player_token_hash bytea primary key check (pg_catalog.octet_length(player_token_hash) = 32),
  name text not null check (pg_catalog.char_length(name) between 1 and 24),
  bestscore bigint not null default 0 check (bestscore between 0 and 864010000),
  country text not null check (country ~ '^[A-Z]{2}$'),
  played_at timestamptz not null default pg_catalog.clock_timestamp(),
  active_run_id uuid,
  run_started_at timestamptz,
  last_completed_run_id uuid,
  check (active_run_id is null or run_started_at is not null)
);
create index player_scores_ranking_idx
  on public.player_scores (bestscore desc, played_at, player_token_hash)
  where last_completed_run_id is not null;

create table public.game_stats (
  singleton boolean primary key default true check (singleton),
  total_plays bigint not null default 0 check (total_plays >= 0)
);
insert into public.game_stats (singleton) values (true);

alter table public.player_scores enable row level security;
alter table public.game_stats enable row level security;
-- No client policies or table privileges: even SELECT is RPC-only.
revoke all on public.player_scores, public.game_stats from public, anon, authenticated;

create function public.flight_score(
  p_action text,
  p_player_token text default null,
  p_name text default null,
  p_country text default null,
  p_run_id uuid default null,
  p_score bigint default null,
  p_active_seconds double precision default null,
  p_offset integer default 0
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash bytea;
  v_player public.player_scores%rowtype;
  v_name text;
  v_country text;
  v_now timestamptz;
  v_elapsed double precision;
  v_run_id uuid;
  v_total bigint;
begin
  if p_action is null or p_action not in ('summary', 'leaderboard', 'start', 'finish') then
    raise exception using errcode = 'PT400', message = 'Invalid action';
  end if;
  if p_player_token is not null then
    if pg_catalog.length(p_player_token) <> 64 or p_player_token !~ '^[a-f0-9]{64}$' then
      raise exception using errcode = 'PT400', message = 'Invalid player token';
    end if;
    v_hash := extensions.digest(p_player_token, 'sha256');
  end if;
  if p_action = 'summary' then
    return pg_catalog.jsonb_build_object(
      'totalPlays', (select total_plays from public.game_stats where singleton),
      'bestScore', coalesce((select bestscore from public.player_scores where player_token_hash = v_hash), 0)
    );
  end if;
  if p_action = 'leaderboard' then
    if p_offset is null or p_offset < 0 then
      raise exception using errcode = 'PT400', message = 'Invalid leaderboard offset';
    end if;
    return pg_catalog.jsonb_build_object(
      'entries', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'name', ranked.name, 'bestscore', ranked.bestscore,
          'country', ranked.country, 'played_at', ranked.played_at
        ) order by ranked.bestscore desc, ranked.played_at, ranked.player_token_hash)
        from (
          select name, bestscore, country, played_at, player_token_hash
          from public.player_scores
          where last_completed_run_id is not null
          order by bestscore desc, played_at, player_token_hash
          limit 20 offset p_offset
        ) ranked
      ), '[]'::jsonb),
      'totalPlayers', (select pg_catalog.count(*) from public.player_scores where last_completed_run_id is not null)
    );
  end if;
  if v_hash is null then
    raise exception using errcode = 'PT400', message = 'Player token required';
  end if;

  if p_action = 'start' then
    -- Trim Unicode White_Space, not just ASCII spaces; preserve the display name itself.
    v_name := pg_catalog.btrim(p_name, U&'\0009\000A\000B\000C\000D\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000');
    v_country := coalesce(p_country, 'ZZ');
    if v_name is null or pg_catalog.char_length(v_name) not between 1 and 24 or v_name ~ '[[:cntrl:]]' then
      raise exception using errcode = 'PT400', message = 'Name must contain 1 to 24 characters';
    end if;
    if v_country !~ '^[A-Z]{2}$' then
      raise exception using errcode = 'PT400', message = 'Invalid country';
    end if;
    if pg_catalog.strpos(
      ',AD,AE,AF,AG,AI,AL,AM,AO,AQ,AR,AS,AT,AU,AW,AX,AZ,BA,BB,BD,BE,BF,BG,BH,BI,BJ,BL,BM,BN,BO,BQ,BR,BS,BT,BV,BW,BY,BZ,CA,CC,CD,CF,CG,CH,CI,CK,CL,CM,CN,CO,CR,CU,CV,CW,CX,CY,CZ,DE,DJ,DK,DM,DO,DZ,EC,EE,EG,EH,ER,ES,ET,FI,FJ,FK,FM,FO,FR,GA,GB,GD,GE,GF,GG,GH,GI,GL,GM,GN,GP,GQ,GR,GS,GT,GU,GW,GY,HK,HM,HN,HR,HT,HU,ID,IE,IL,IM,IN,IO,IQ,IR,IS,IT,JE,JM,JO,JP,KE,KG,KH,KI,KM,KN,KP,KR,KW,KY,KZ,LA,LB,LC,LI,LK,LR,LS,LT,LU,LV,LY,MA,MC,MD,ME,MF,MG,MH,MK,ML,MM,MN,MO,MP,MQ,MR,MS,MT,MU,MV,MW,MX,MY,MZ,NA,NC,NE,NF,NG,NI,NL,NO,NP,NR,NU,NZ,OM,PA,PE,PF,PG,PH,PK,PL,PM,PN,PR,PS,PT,PW,PY,QA,RE,RO,RS,RU,RW,SA,SB,SC,SD,SE,SG,SH,SI,SJ,SK,SL,SM,SN,SO,SR,SS,ST,SV,SX,SY,SZ,TC,TD,TF,TG,TH,TJ,TK,TL,TM,TN,TO,TR,TT,TV,TW,TZ,UA,UG,UM,US,UY,UZ,VA,VC,VE,VG,VI,VN,VU,WF,WS,YE,YT,ZA,ZM,ZW,ZZ,', ',' || v_country || ',') = 0 then
      v_country := 'ZZ';
    end if;
    insert into public.player_scores (player_token_hash, name, country)
      values (v_hash, v_name, v_country) on conflict do nothing;
  end if;

  -- Every mutation takes the player lock first, then the singleton counter lock.
  select * into v_player from public.player_scores where player_token_hash = v_hash for update;
  if not found then
    raise exception using errcode = 'PT409', message = 'Run unavailable';
  end if;
  v_now := pg_catalog.clock_timestamp();
  if p_action = 'start' then
    if v_player.run_started_at > v_now - interval '2 seconds' then
      raise exception using errcode = 'PT429', message = 'Wait before starting another run';
    end if;
    v_run_id := pg_catalog.gen_random_uuid();
    update public.player_scores set name = v_name, country = v_country,
      active_run_id = v_run_id, run_started_at = v_now
      where player_token_hash = v_hash;
    return pg_catalog.jsonb_build_object('runId', v_run_id);
  end if;

  if p_run_id is null or p_score is null or p_active_seconds is null then
    raise exception using errcode = 'PT400', message = 'Run, score and active seconds required';
  end if;
  -- Keep the last accepted ID across starts so a lost response can safely be retried.
  if p_run_id = v_player.last_completed_run_id then
    return pg_catalog.jsonb_build_object('bestScore', v_player.bestscore,
      'totalPlays', (select total_plays from public.game_stats where singleton));
  end if;
  if v_player.active_run_id is distinct from p_run_id or
     v_player.run_started_at <= v_now - interval '24 hours' then
    raise exception using errcode = 'PT409', message = 'Run unavailable';
  end if;
  if p_score < 0 or p_active_seconds::text in ('NaN', 'Infinity', '-Infinity') or
     p_active_seconds < 0 or p_active_seconds > 86400 or
     p_score > pg_catalog.floor(10000 + 10000 * p_active_seconds) then
    raise exception using errcode = 'PT400', message = 'Invalid run or score';
  end if;
  v_elapsed := extract(epoch from (v_now - v_player.run_started_at));
  if v_elapsed < 0 or p_active_seconds > v_elapsed + 2 then
    raise exception using errcode = 'PT400', message = 'Invalid run duration';
  end if;
  update public.player_scores set bestscore = greatest(bestscore, p_score), played_at = v_now,
    active_run_id = null, last_completed_run_id = p_run_id
    where player_token_hash = v_hash returning bestscore into v_player.bestscore;
  update public.game_stats set total_plays = total_plays + 1 where singleton
    returning total_plays into v_total;
  return pg_catalog.jsonb_build_object('bestScore', v_player.bestscore, 'totalPlays', v_total);
end;
$$;
revoke all on function public.flight_score(text, text, text, text, uuid, bigint, double precision, integer) from public;
grant execute on function public.flight_score(text, text, text, text, uuid, bigint, double precision, integer) to anon, authenticated;

