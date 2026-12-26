-- Sonara: allow developer handle '@bash' (display_name 'ascend') to read aggregated stats.
-- Run after 0005_sonara_survey.sql in Supabase Dashboard -> SQL Editor.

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
  -- Check unique immutable/claimed username (not non-unique display_name).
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
