-- Sonara: restore favourite music source after 0007 and make survey schema safe
-- to run whether or not 0007 was already applied.
-- Run after 0007_sonara_survey_wishes.sql in Supabase Dashboard -> SQL Editor.

alter table public.survey_responses
  add column if not exists add_text text not null default '',
  add column if not exists remove_features text[] not null default '{}',
  add column if not exists remove_text text not null default '',
  add column if not exists change_features text[] not null default '{}',
  add column if not exists change_text text not null default '',
  add column if not exists favorite_source text;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'survey_responses'
      and column_name = 'wishlist_text'
  ) then
    execute $sql$
      update public.survey_responses
      set add_text = left(trim(wishlist_text), 500)
      where add_text = ''
        and wishlist_text is not null
        and trim(wishlist_text) <> ''
    $sql$;
  end if;
end;
$$;

update public.survey_responses
set favorite_source = 'soundcloud'
where favorite_source is null
   or favorite_source not in ('soundcloud', 'youtube', 'deezer', 'yandex');

alter table public.survey_responses
  alter column favorite_source set default 'soundcloud',
  alter column favorite_source set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.survey_responses'::regclass
      and conname = 'survey_responses_favorite_source_check'
  ) then
    alter table public.survey_responses
      add constraint survey_responses_favorite_source_check
      check (favorite_source in ('soundcloud', 'youtube', 'deezer', 'yandex'));
  end if;
end;
$$;

create index if not exists survey_responses_source_idx on public.survey_responses (favorite_source);

drop function if exists public.submit_sonara_survey(text, text, text, text[], text, text, text);
drop function if exists public.submit_sonara_survey(text, text, text, text[], text, text[], text, text, text);
drop function if exists public.submit_sonara_survey(text, text, text, text, text[], text, text[], text, text, text);
drop function if exists public.get_sonara_stats();

create or replace function public.submit_sonara_survey(
  p_client_key text,
  p_region text,
  p_favorite_source text,
  p_add_text text default '',
  p_remove_features text[] default '{}',
  p_remove_text text default '',
  p_change_features text[] default '{}',
  p_change_text text default '',
  p_app_version text default '',
  p_platform text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key text := trim(coalesce(p_client_key, ''));
  v_region text := upper(trim(coalesce(p_region, 'GLOBAL')));
  v_allowed text[] := array[
    'sources', 'search', 'wave', 'daylist', 'recommendations', 'playlists',
    'queue', 'downloads', 'lyrics', 'equalizer', 'speed', 'censor',
    'crossfade', 'cast', 'together', 'artists', 'stats', 'appearance',
    'island', 'newyear', 'desktop', 'account', 'bypass'
  ];
  v_remove text[];
  v_change text[];
begin
  if length(v_key) < 8 or length(v_key) > 128 then
    raise exception 'invalid client_key' using errcode = '22023';
  end if;
  if p_favorite_source not in ('soundcloud', 'youtube', 'deezer', 'yandex') then
    raise exception 'invalid favorite_source' using errcode = '22023';
  end if;
  if coalesce(array_length(p_remove_features, 1), 0) > 40
     or coalesce(array_length(p_change_features, 1), 0) > 40 then
    raise exception 'too many selected features' using errcode = '22023';
  end if;
  if length(v_region) = 0 or length(v_region) > 16 then
    v_region := 'GLOBAL';
  end if;

  select coalesce(array_agg(distinct f order by f), '{}'::text[])
  into v_remove
  from unnest(coalesce(p_remove_features, '{}'::text[])) as u(f)
  where f = any(v_allowed);

  select coalesce(array_agg(distinct f order by f), '{}'::text[])
  into v_change
  from unnest(coalesce(p_change_features, '{}'::text[])) as u(f)
  where f = any(v_allowed);

  insert into public.survey_responses (
    user_id, client_key, region, favorite_source, add_text, remove_features, remove_text,
    change_features, change_text, app_version, platform, updated_at
  )
  values (
    v_uid,
    v_key,
    v_region,
    p_favorite_source,
    left(trim(coalesce(p_add_text, '')), 500),
    v_remove,
    left(trim(coalesce(p_remove_text, '')), 500),
    v_change,
    left(trim(coalesce(p_change_text, '')), 500),
    left(coalesce(p_app_version, ''), 32),
    left(coalesce(p_platform, ''), 32),
    now()
  )
  on conflict (client_key) do update set
    user_id = coalesce(public.survey_responses.user_id, excluded.user_id),
    region = excluded.region,
    favorite_source = excluded.favorite_source,
    add_text = excluded.add_text,
    remove_features = excluded.remove_features,
    remove_text = excluded.remove_text,
    change_features = excluded.change_features,
    change_text = excluded.change_text,
    app_version = excluded.app_version,
    platform = excluded.platform,
    updated_at = now()
  where public.survey_responses.user_id is null
     or (v_uid is not null and public.survey_responses.user_id = v_uid);
end;
$$;

revoke all on function public.submit_sonara_survey(text, text, text, text, text[], text, text[], text, text, text) from public;
grant execute on function public.submit_sonara_survey(text, text, text, text, text[], text, text[], text, text, text) to anon, authenticated;

create or replace function public.get_sonara_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  is_dev boolean;
  result jsonb;
begin
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and lower(p.username) = 'bash'
  ) into is_dev;

  if not coalesce(is_dev, false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total_users', (select count(*)::int from public.profiles),
    'total_responses', (select count(*)::int from public.survey_responses),
    'add_ideas', (
      select count(*)::int
      from public.survey_responses
      where length(trim(add_text)) > 0
    ),
    'remove_responses', (
      select count(*)::int
      from public.survey_responses
      where cardinality(remove_features) > 0 or length(trim(remove_text)) > 0
    ),
    'change_responses', (
      select count(*)::int
      from public.survey_responses
      where cardinality(change_features) > 0 or length(trim(change_text)) > 0
    ),
    'remove_picks', (
      select coalesce(sum(cardinality(remove_features)), 0)::int
      from public.survey_responses
    ),
    'change_picks', (
      select coalesce(sum(cardinality(change_features)), 0)::int
      from public.survey_responses
    ),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object('key', region, 'count', cnt) order by cnt desc, region)
      from (
        select region, count(*)::int as cnt
        from public.survey_responses
        group by region
        order by cnt desc, region
        limit 10
      ) r
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('key', favorite_source, 'count', cnt) order by cnt desc, favorite_source)
      from (
        select favorite_source, count(*)::int as cnt
        from public.survey_responses
        group by favorite_source
        order by cnt desc, favorite_source
      ) s
    ), '[]'::jsonb),
    'remove_features', coalesce((
      select jsonb_agg(jsonb_build_object('key', key, 'count', cnt) order by cnt desc, key)
      from (
        select u.feature as key, count(*)::int as cnt
        from public.survey_responses r
        cross join lateral unnest(r.remove_features) as u(feature)
        group by u.feature
        order by cnt desc, key
        limit 12
      ) rf
    ), '[]'::jsonb),
    'change_features', coalesce((
      select jsonb_agg(jsonb_build_object('key', key, 'count', cnt) order by cnt desc, key)
      from (
        select u.feature as key, count(*)::int as cnt
        from public.survey_responses r
        cross join lateral unnest(r.change_features) as u(feature)
        group by u.feature
        order by cnt desc, key
        limit 12
      ) cf
    ), '[]'::jsonb),
    'recent_responses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'region', region,
        'source', favorite_source,
        'add_text', add_text,
        'remove_features', remove_features,
        'remove_text', remove_text,
        'change_features', change_features,
        'change_text', change_text,
        'created_at', created_at,
        'updated_at', updated_at
      ) order by updated_at desc)
      from (
        select region, favorite_source, add_text, remove_features, remove_text,
               change_features, change_text, created_at, updated_at
        from public.survey_responses
        where length(trim(add_text)) > 0
           or cardinality(remove_features) > 0
           or length(trim(remove_text)) > 0
           or cardinality(change_features) > 0
           or length(trim(change_text)) > 0
        order by updated_at desc
        limit 300
      ) t
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_sonara_stats() from public;
grant execute on function public.get_sonara_stats() to authenticated;
