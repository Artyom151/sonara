-- Assign sonara_tag_admin in Auth app_metadata through a trusted administrator.
-- Existing profile names and display badges do not grant administrative rights.
create or replace function public.is_sonara_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as u
    where u.id = auth.uid()
      and u.raw_app_meta_data -> 'sonara_tag_admin' = 'true'::jsonb
  );
$$;

revoke all on function public.is_sonara_admin() from public;
