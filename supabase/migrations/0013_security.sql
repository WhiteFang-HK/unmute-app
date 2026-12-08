-- UNMUTE 0013: S8 security review fixes.
-- Stories: US-SEC-01 private group membership · US-SEC-02 least-visible reactions, interests, settings
--          · US-SEC-03 nothing works signed out · US-SEC-04 spam limits on replies, enquiries, reports, likes

-- ---------------------------------------------------------------------
-- 1. Group membership is private (US-SEC-01).
--    Before: any member could list who belongs to every group, including members-only groups.
--    Now: you see your own memberships; staff and that group's moderators see its members.
--    Everyone gets counts and their own status from group_directory().
-- ---------------------------------------------------------------------
drop policy if exists group_members_read on public.group_members;
create policy group_members_read on public.group_members for select to authenticated
  using (user_id = auth.uid() or public.is_staff() or public.is_group_mod(group_id));

create or replace function public.group_directory(p_group uuid default null)
returns table (id uuid, slug text, name text, description text, access text, rules text[],
               members int, my_status text)
language sql stable security definer set search_path = public as $$
  select g.id, g.slug, g.name, g.description, g.access, g.rules,
         (select count(*)::int from group_members gm where gm.group_id = g.id and gm.status = 'approved'),
         (select gm.status from group_members gm where gm.group_id = g.id and gm.user_id = auth.uid())
  from groups g
  where auth.uid() is not null and (p_group is null or g.id = p_group)
  order by g.name;
$$;

-- ---------------------------------------------------------------------
-- 2. Least-visible data (US-SEC-02).
-- ---------------------------------------------------------------------
-- Who reacted to what: only your own reactions (counts come from feed()).
drop policy if exists reactions_read on public.reactions;
create policy reactions_read on public.reactions for select to authenticated using (user_id = auth.uid());

-- Interests: only for profiles you are allowed to see (not paused, suspended or blocked).
drop policy if exists profile_interests_read on public.profile_interests;
create policy profile_interests_read on public.profile_interests for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.profiles p where p.id = user_id));

-- App settings (review switches, first-admin switch): staff only.
drop policy if exists settings_read on public.app_settings;
create policy settings_read on public.app_settings for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------
-- 3. Spam limits (US-SEC-04). Staff are not limited on replies.
-- ---------------------------------------------------------------------
create index if not exists comments_author_created on public.comments (author_id, created_at desc);
create index if not exists enquiries_member_created on public.enquiries (member_id, created_at desc);
create index if not exists reports_reporter_created on public.reports (reporter_id, created_at desc);
create index if not exists dating_likes_from_created on public.dating_likes (from_id, created_at desc);

-- Replies: 30 an hour; the same reply on the same post only once a day.
create or replace function public.comments_limits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.author_id and role in ('moderator', 'admin')) then return new; end if;
  if (select count(*) from comments where author_id = new.author_id and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'COMMENT_LIMIT';
  end if;
  if exists (select 1 from comments where author_id = new.author_id and post_id = new.post_id
             and created_at > now() - interval '24 hours' and lower(btrim(body)) = lower(btrim(new.body))) then
    raise exception 'DUPLICATE_COMMENT';
  end if;
  return new;
end;
$$;
drop trigger if exists comments_limits on public.comments;
create trigger comments_limits before insert on public.comments for each row execute function public.comments_limits();

-- CARE enquiries: 5 a day; one per professional a week.
create or replace function public.enquiries_limits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from enquiries where member_id = new.member_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'ENQUIRY_LIMIT';
  end if;
  if exists (select 1 from enquiries where member_id = new.member_id and professional_id = new.professional_id
             and created_at > now() - interval '7 days') then
    raise exception 'ENQUIRY_REPEAT';
  end if;
  return new;
end;
$$;
drop trigger if exists enquiries_limits on public.enquiries;
create trigger enquiries_limits before insert on public.enquiries for each row execute function public.enquiries_limits();

-- Reports: 20 a day (generous; reporting is a safety tool).
create or replace function public.reports_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from reports where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'REPORT_LIMIT';
  end if;
  return new;
end;
$$;
drop trigger if exists reports_limit on public.reports;
create trigger reports_limit before insert on public.reports for each row execute function public.reports_limit();

-- Dating: 100 likes or passes a day.
create or replace function public.dating_likes_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from dating_likes where from_id = new.from_id and created_at > now() - interval '1 day') >= 100 then
    raise exception 'LIKE_LIMIT';
  end if;
  return new;
end;
$$;
drop trigger if exists dating_likes_limit on public.dating_likes;
create trigger dating_likes_limit before insert on public.dating_likes for each row execute function public.dating_likes_limit();

-- ---------------------------------------------------------------------
-- Advisor fixes: pin search_path on every function; move pg_net out of the public schema
-- (its functions live in the "net" schema, which the push trigger calls by full name).
-- ---------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s set search_path = public', f.sig);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
             where e.extname = 'pg_net' and n.nspname = 'public') then
    drop extension pg_net;
    create schema if not exists extensions;
    create extension pg_net with schema extensions;
  end if;
exception when others then
  raise notice 'pg_net not moved: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- 4. Permissions for the new pieces
-- ---------------------------------------------------------------------
grant execute on function public.group_directory(uuid) to authenticated;
revoke execute on function public.comments_limits(), public.enquiries_limits(), public.reports_limit(),
  public.dating_likes_limit() from authenticated;

-- ---------------------------------------------------------------------
-- 5. Nothing works without signing in (US-SEC-03). Runs last so it covers everything above.
--    The app never calls the database signed out; close every table and function to "anon",
--    and keep new ones closed by default.
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
-- Postgres gives every new function to PUBLIC unless the default is changed globally.
alter default privileges revoke execute on functions from public;

-- Trigger functions are never called directly.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
