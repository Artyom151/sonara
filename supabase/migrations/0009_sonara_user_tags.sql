-- Sonara: user tags/badges, automatic 2026 badge and admin tag management.
-- Run after 0001 ... 0008 in Supabase Dashboard -> SQL Editor.

-- ───────────── Tag catalog & assignments ─────────────
create table if not exists public.tags (
  slug       text primary key check (slug ~ '^[a-z0-9_-]{1,32}$'),
  title_ru   text not null default '' check (char_length(title_ru) <= 40),
  title_en   text not null default '' check (char_length(title_en) <= 40),
  icon       text not null default '2026' check (icon ~ '^[a-z0-9_-]{1,32}$'),
  color      text not null default '#6d5df6' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profile_tags (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  tag_slug    text not null references public.tags (slug) on delete cascade,
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, tag_slug)
);

create index if not exists profile_tags_tag_idx on public.profile_tags (tag_slug);

alter table public.tags enable row level security;
alter table public.profile_tags enable row level security;

drop policy if exists "tags are public" on public.tags;
create policy "tags are public" on public.tags
  for select using (true);

drop policy if exists "profile tags are public" on public.profile_tags;
create policy "profile tags are public" on public.profile_tags
  for select using (true);

-- Only the admin RPCs below (security definer) write to these tables.
drop trigger if exists tags_touch on public.tags;
create trigger tags_touch before update on public.tags
  for each row execute function public.touch_updated_at();

-- Seed the built-in badges.
insert into public.tags (slug, title_ru, title_en, icon, color) values
  ('2026', '2026', '2026', '2026', '#6d5df6'),
  ('developer', 'Разработчик', 'Developer', 'developer', '#334155')
on conflict (slug) do nothing;

-- Everyone who registered in 2026 gets the 2026 badge (existing accounts).
insert into public.profile_tags (user_id, tag_slug)
select id, '2026'
from public.profiles
where created_at >= timestamp with time zone '2026-01-01 00:00:00+00'
  and created_at <  timestamp with time zone '2027-01-01 00:00:00+00'
on conflict (user_id, tag_slug) do nothing;

-- Keep the old developer badge on the creator account after moving it out of code.
insert into public.profile_tags (user_id, tag_slug)
select id, 'developer'
from public.profiles
where lower(username) in ('bash', 'ascend')
   or lower(display_name) = 'ascend'
on conflict (user_id, tag_slug) do nothing;

-- New profiles registered in 2026 get the badge automatically.
create or replace function public.assign_sonara_year_tag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if extract(year from new.created_at) = 2026 then
    insert into public.profile_tags (user_id, tag_slug)
    values (new.id, '2026')
    on conflict (user_id, tag_slug) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_assign_2026_tag on public.profiles;
create trigger profiles_assign_2026_tag
  after insert on public.profiles
  for each row execute function public.assign_sonara_year_tag();

-- ───────────── Admin helpers ─────────────
create or replace function public.is_sonara_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and lower(p.username) = 'bash'
  );
$$;

revoke all on function public.is_sonara_admin() from public;

-- Admin panel data: tag catalog + matching profiles with their tag slugs.
create or replace function public.get_sonara_tag_admin(
  p_query text default '',
  p_limit int default 50
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_query text := lower(trim(coalesce(p_query, '')));
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 100));
  result jsonb;
begin
  if not public.is_sonara_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'tags', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug', t.slug,
        'titleRu', t.title_ru,
        'titleEn', t.title_en,
        'icon', t.icon,
        'color', t.color
      ) order by t.slug)
      from public.tags t
    ), '[]'::jsonb),
    'users', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id,
        'username', u.username,
        'displayName', u.display_name,
        'avatar', u.avatar,
        'createdAt', u.created_at,
        'tags', u.tags
      ) order by u.matched desc, u.created_at desc)
      from (
        select
          p.id,
          p.username,
          p.display_name,
          p.avatar,
          p.created_at,
          (lower(p.username) = v_query) as matched,
          coalesce((
            select jsonb_agg(pt.tag_slug order by pt.tag_slug)
            from public.profile_tags pt
            where pt.user_id = p.id
          ), '[]'::jsonb) as tags
        from public.profiles p
        where v_query = ''
           or p.username ilike '%' || v_query || '%'
           or p.display_name ilike '%' || v_query || '%'
        order by (lower(p.username) = v_query) desc, p.created_at desc
        limit v_limit
      ) u
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_sonara_tag_admin(text, int) from public;
grant execute on function public.get_sonara_tag_admin(text, int) to authenticated;

-- Assign or remove a tag for any user.
create or replace function public.admin_set_sonara_tag(
  p_user_id uuid,
  p_tag_slug text,
  p_assigned boolean default true
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text := lower(trim(coalesce(p_tag_slug, '')));
  v_assigned boolean := coalesce(p_assigned, true);
begin
  if not public.is_sonara_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'profile not found' using errcode = '22023';
  end if;
  if not exists (select 1 from public.tags where slug = v_slug) then
    raise exception 'tag not found' using errcode = '22023';
  end if;

  if v_assigned then
    insert into public.profile_tags (user_id, tag_slug, assigned_by)
    values (p_user_id, v_slug, auth.uid())
    on conflict (user_id, tag_slug) do update
      set assigned_by = excluded.assigned_by,
          assigned_at = now();
  else
    delete from public.profile_tags
    where user_id = p_user_id and tag_slug = v_slug;
  end if;
end;
$$;

revoke all on function public.admin_set_sonara_tag(uuid, text, boolean) from public;
grant execute on function public.admin_set_sonara_tag(uuid, text, boolean) to authenticated;

-- Create or update a tag in the catalog.
create or replace function public.admin_upsert_sonara_tag(
  p_slug text,
  p_title_ru text,
  p_title_en text,
  p_icon text default '2026',
  p_color text default '#6d5df6'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text := lower(regexp_replace(trim(coalesce(p_slug, '')), '[^a-z0-9_-]', '', 'g'));
  v_title_ru text := left(trim(coalesce(p_title_ru, '')), 40);
  v_title_en text := left(trim(coalesce(p_title_en, '')), 40);
  v_icon text := lower(regexp_replace(trim(coalesce(p_icon, '2026')), '[^a-z0-9_-]', '', 'g'));
  v_color text := trim(coalesce(p_color, '#6d5df6'));
begin
  if not public.is_sonara_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_slug !~ '^[a-z0-9_-]{1,32}$' then
    raise exception 'invalid tag slug' using errcode = '22023';
  end if;
  if v_icon = '' then v_icon := '2026'; end if;
  if v_color !~ '^#[0-9a-fA-F]{6}$' then v_color := '#6d5df6'; end if;
  if v_title_ru = '' then v_title_ru := v_slug; end if;
  if v_title_en = '' then v_title_en := v_title_ru; end if;

  insert into public.tags (slug, title_ru, title_en, icon, color)
  values (v_slug, v_title_ru, v_title_en, v_icon, v_color)
  on conflict (slug) do update set
    title_ru = excluded.title_ru,
    title_en = excluded.title_en,
    icon = excluded.icon,
    color = excluded.color;
end;
$$;

revoke all on function public.admin_upsert_sonara_tag(text, text, text, text, text) from public;
grant execute on function public.admin_upsert_sonara_tag(text, text, text, text, text) to authenticated;
