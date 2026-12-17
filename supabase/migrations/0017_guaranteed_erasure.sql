-- 0017 Guaranteed account deletion (Privacy sprint, US-PRIV-03).
-- Every database row about a member already goes when their account is deleted (cascades).
-- Photo files live in Supabase Storage, which can only be emptied through the Storage API,
-- so: (1) the server refuses to delete an account while its photo files remain, so the app
-- can never skip that step quietly; (2) staff can see and remove any photo files whose owner
-- no longer exists, as a safety net.

-- How many photo files a member still has (0 where storage doesn't exist, e.g. local tests).
create or replace function public.photo_file_count(p_user uuid)
returns integer language plpgsql stable security definer set search_path = public as $$
declare n integer := 0;
begin
  if to_regclass('storage.objects') is null then return 0; end if;
  execute $q$select count(*)::int from storage.objects
             where bucket_id = 'avatars' and (storage.foldername(name))[1] = $1::text$q$ into n using p_user;
  return n;
end $$;
revoke all on function public.photo_file_count(uuid) from public, anon, authenticated;

create or replace function public.delete_my_account(p_confirm text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_confirm <> 'DELETE' then raise exception 'CONFIRM_REQUIRED'; end if;
  -- The app removes photo files first; if any are left, stop rather than orphan them.
  if public.photo_file_count(me) > 0 then raise exception 'PHOTOS_REMAIN'; end if;
  insert into public.audit_log (actor_id, action, target, reason) values (null, 'account:self_delete', me::text, null);
  delete from auth.users where id = me;
end;
$$;
revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;

-- Staff: photo files whose owner no longer has an account.
create or replace function public.admin_orphan_photos()
returns table (path text, uploaded_at timestamptz) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  if to_regclass('storage.objects') is null then return; end if;
  return query execute $q$
    select o.name::text, o.created_at from storage.objects o
     where o.bucket_id = 'avatars'
       and not exists (select 1 from auth.users u where u.id::text = (storage.foldername(o.name))[1])
     order by o.created_at$q$;
end $$;
revoke all on function public.admin_orphan_photos() from public, anon;
grant execute on function public.admin_orphan_photos() to authenticated;

-- True when a photo file's folder belongs to no account. Security definer: members can't read auth.users.
create or replace function public.photo_owner_gone(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from auth.users u where u.id::text = split_part(p_name, '/', 1));
$$;
revoke all on function public.photo_owner_gone(text) from public, anon;
grant execute on function public.photo_owner_gone(text) to authenticated;

-- Let staff delete (and see, so the Storage API can find them) only those orphaned files.
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  execute 'drop policy if exists avatars_staff_orphans_delete on storage.objects';
  execute $p$create policy avatars_staff_orphans_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and public.is_staff() and public.photo_owner_gone(name))$p$;
  execute 'drop policy if exists avatars_staff_orphans_read on storage.objects';
  execute $p$create policy avatars_staff_orphans_read on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and public.is_staff() and public.photo_owner_gone(name))$p$;
end $$;
