-- Sonara: anonymous community survey, wishlist & developer project analytics.
-- Run after 0001 ... 0004 in Supabase Dashboard -> SQL Editor.

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  client_key text not null unique,
  region text not null default 'GLOBAL',
  favorite_source text not null check (favorite_source in ('soundcloud', 'youtube', 'deezer', 'yandex')),
  wishlist_tags text[] not null default '{}',
  wishlist_text text not null default '',
  app_version text not null default '',
  platform text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists survey_responses_region_idx on public.survey_responses (region);
create index if not exists survey_responses_source_idx on public.survey_responses (favorite_source);
create index if not exists survey_responses_created_idx on public.survey_responses (created_at desc);

alter table public.survey_responses enable row level security;

-- Lock down direct table access; writes go through submit_sonara_survey() and reads through get_sonara_stats().
drop policy if exists "survey insert own" on public.survey_responses;
drop policy if exists "survey update own" on public.survey_responses;
drop policy if exists "survey read none" on public.survey_responses;

create or replace function public.submit_sonara_survey(
  p_client_key text,
  p_region text,
  p_favorite_source text,
  p_wishlist_tags text[] default '{}',
  p_wishlist_text text default '',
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
  v_tags text[] := coalesce(p_wishlist_tags, '{}');
  v_text text := left(trim(coalesce(p_wishlist_text, '')), 500);
begin
  if length(v_key) < 8 or length(v_key) > 128 then
    raise exception 'invalid client_key' using errcode = '22023';
  end if;
  if p_favorite_source not in ('soundcloud', 'youtube', 'deezer', 'yandex') then
    raise exception 'invalid favorite_source' using errcode = '22023';
  end if;
  if coalesce(array_length(v_tags, 1), 0) > 12 then
    raise exception 'too many wishlist_tags' using errcode = '22023';
  end if;
  if length(v_region) = 0 or length(v_region) > 16 then
    v_region := 'GLOBAL';
  end if;

  insert into public.survey_responses (
    user_id, client_key, region, favorite_source, wishlist_tags, wishlist_text, app_version, platform, updated_at
  )
  values (
    v_uid, v_key, v_region, p_favorite_source, v_tags, v_text,
    left(coalesce(p_app_version, ''), 32),
    left(coalesce(p_platform, ''), 32),
    now()
  )
  on conflict (client_key) do update set
    user_id = coalesce(public.survey_responses.user_id, excluded.user_id),
    region = excluded.region,
    favorite_source = excluded.favorite_source,
    wishlist_tags = excluded.wishlist_tags,
    wishlist_text = excluded.wishlist_text,
    app_version = excluded.app_version,
    platform = excluded.platform,
    updated_at = now()
  where public.survey_responses.user_id is null
     or (v_uid is not null and public.survey_responses.user_id = v_uid);
end;
$$;

revoke all on function public.submit_sonara_survey(text, text, text, text[], text, text, text) from public;
grant execute on function public.submit_sonara_survey(text, text, text, text[], text, text, text) to anon, authenticated;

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
    'total_users', (select count(*) from public.profiles),
    'total_responses', (select count(*) from public.survey_responses),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object('key', region, 'count', cnt) order by cnt desc)
      from (
        select region, count(*)::int as cnt
        from public.survey_responses
        group by region
        order by cnt desc
        limit 10
      ) r
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('key', favorite_source, 'count', cnt) order by cnt desc)
      from (
        select favorite_source, count(*)::int as cnt
        from public.survey_responses
        group by favorite_source
        order by cnt desc
      ) s
    ), '[]'::jsonb),
    'wishlist_tags', coalesce((
      select jsonb_agg(jsonb_build_object('key', tag, 'count', cnt) order by cnt desc)
      from (
        select unnest(wishlist_tags) as tag, count(*)::int as cnt
        from public.survey_responses
        group by tag
        order by cnt desc
        limit 12
      ) w
    ), '[]'::jsonb),
    'recent_wishes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'text', wishlist_text,
        'region', region,
        'source', favorite_source,
        'created_at', updated_at
      ) order by updated_at desc)
      from (
        select wishlist_text, region, favorite_source, updated_at
        from public.survey_responses
        where length(trim(wishlist_text)) > 0
        order by updated_at desc
        limit 20
      ) t
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_sonara_stats() from public;
grant execute on function public.get_sonara_stats() to authenticated;
