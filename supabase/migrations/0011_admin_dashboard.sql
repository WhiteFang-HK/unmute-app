-- UNMUTE 0011: S2 admin web dashboard.
-- Stories: US-M18-01 dashboard (members, roles, groups, audit) · US-M15-03 manage professionals
--          · US-M20-01 pilot metrics (aggregated counts only).

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------------------------------------------------------------------
-- 1. Activity, for "weekly actives" and retention (US-M20-01).
--    One timestamp per member, rounded to the hour; nothing about what they did.
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists last_seen_at timestamptz;

create or replace function public.touch_last_seen() returns void
language sql security definer set search_path = public as $$
  update profiles set last_seen_at = date_trunc('hour', now())
   where id = auth.uid() and (last_seen_at is null or last_seen_at < date_trunc('hour', now()));
$$;

-- ---------------------------------------------------------------------
-- 2. Members (US-M18-01)
-- ---------------------------------------------------------------------
create or replace function public.admin_members(p_query text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, display_name text, role text, status text, paused boolean, onboarding_step text,
               joined_at timestamptz, last_seen_at timestamptz, open_reports int, total int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  return query
    with m as (
      select p.* from profiles p
      where p_query is null or btrim(p_query) = '' or p.display_name ilike '%' || btrim(p_query) || '%'
    )
    select m.id, m.display_name, m.role, m.status, m.deactivated_at is not null, m.onboarding_step,
           m.created_at, m.last_seen_at,
           (select count(*)::int from reports r where r.reported_user_id = m.id and r.status in ('new', 'in_review')),
           (select count(*)::int from m)
    from m
    order by m.created_at desc
    limit greatest(1, least(p_limit, 200)) offset greatest(0, p_offset);
end;
$$;

-- Suspend / restrict / reinstate, with guard rails.
create or replace function public.admin_set_member_status(p_user uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare target_role text;
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  if p_user = auth.uid() then raise exception 'NOT_YOURSELF'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select role into target_role from profiles where id = p_user;
  if target_role is null then raise exception 'NOT_FOUND'; end if;
  if target_role in ('admin', 'moderator') and not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  update profiles set status = p_status where id = p_user;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'member_status:' || p_status, p_user::text, p_reason);
end;
$$;

-- Roles: admins only; never your own role; at least one admin always remains.
create or replace function public.admin_set_role(p_user uuid, p_role text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare old_role text;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  if p_user = auth.uid() then raise exception 'NOT_YOURSELF'; end if;
  if p_role not in ('member', 'moderator', 'admin', 'professional') then raise exception 'BAD_ROLE'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select role into old_role from profiles where id = p_user;
  if old_role is null then raise exception 'NOT_FOUND'; end if;
  if old_role = p_role then return; end if;
  update profiles set role = p_role where id = p_user;
  insert into audit_log (actor_id, action, target, reason)
    values (auth.uid(), 'role:' || old_role || '->' || p_role, p_user::text, p_reason);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Groups overview (US-M18-01)
-- ---------------------------------------------------------------------
create or replace function public.admin_groups()
returns table (id uuid, name text, access text, members int, pending_joins int, moderators int,
               posts_7d int, waiting_posts int, open_reports int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  return query
    select g.id, g.name, g.access,
      (select count(*)::int from group_members gm where gm.group_id = g.id and gm.status = 'approved'),
      (select count(*)::int from group_members gm where gm.group_id = g.id and gm.status = 'pending'),
      (select count(*)::int from group_members gm where gm.group_id = g.id and gm.status = 'approved' and gm.role = 'moderator'),
      (select count(*)::int from posts po where po.group_id = g.id and po.created_at > now() - interval '7 days'),
      (select count(*)::int from posts po where po.group_id = g.id and po.review_state = 'pending'),
      (select count(*)::int from reports r join posts po on po.id = r.post_id
         where po.group_id = g.id and r.status in ('new', 'in_review'))
    from groups g
    order by g.name;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Professionals (US-M15-03)
-- ---------------------------------------------------------------------
alter table public.professionals add column if not exists active boolean not null default true;

drop policy if exists pros_read on public.professionals;
create policy pros_read on public.professionals for select to authenticated
  using ((verified and active) or user_id = auth.uid() or public.is_staff());

create or replace function public.admin_save_professional(
  p_id uuid, p_name text, p_kind text, p_city text, p_languages text[], p_areas text[],
  p_fee_text text, p_bio text, p_offers_couples boolean, p_verified boolean, p_active boolean, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'NAME_REQUIRED'; end if;
  if p_id is null then
    insert into professionals (name, kind, city, languages, areas, fee_text, bio, offers_couples, verified, active)
    values (btrim(p_name), p_kind, nullif(btrim(p_city), ''), coalesce(p_languages, '{}'), coalesce(p_areas, '{}'),
            nullif(btrim(p_fee_text), ''), nullif(btrim(p_bio), ''), coalesce(p_offers_couples, false),
            coalesce(p_verified, false), coalesce(p_active, true))
    returning id into new_id;
    insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'professional:add', new_id::text, p_reason);
    return new_id;
  end if;
  update professionals set name = btrim(p_name), kind = p_kind, city = nullif(btrim(p_city), ''),
         languages = coalesce(p_languages, '{}'), areas = coalesce(p_areas, '{}'),
         fee_text = nullif(btrim(p_fee_text), ''), bio = nullif(btrim(p_bio), ''),
         offers_couples = coalesce(p_offers_couples, false), verified = coalesce(p_verified, false),
         active = coalesce(p_active, true)
   where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'professional:edit', p_id::text, p_reason);
  return p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Audit log with names (US-M18-01)
-- ---------------------------------------------------------------------
create or replace function public.admin_audit_log(p_limit int default 100, p_before bigint default null)
returns table (id bigint, created_at timestamptz, actor_name text, action text, target text, reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  return query
    select a.id, a.created_at, coalesce(p.display_name, 'Deleted account'), a.action, a.target, a.reason
    from audit_log a left join profiles p on p.id = a.actor_id
    where p_before is null or a.id < p_before
    order by a.id desc
    limit greatest(1, least(p_limit, 500));
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Pilot metrics (US-M20-01): counts only; no message text, notes, stages or names.
-- ---------------------------------------------------------------------
create or replace function public.admin_metrics() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  members int := (select count(*) from profiles where role <> 'professional');
  cohort int := (select count(*) from profiles where role <> 'professional'
                  and created_at between now() - interval '60 days' and now() - interval '30 days');
  retained int := (select count(*) from profiles where role <> 'professional'
                  and created_at between now() - interval '60 days' and now() - interval '30 days'
                  and last_seen_at >= created_at + interval '30 days');
  decided int := (select count(*) from friend_requests where status in ('accepted', 'declined'));
  accepted int := (select count(*) from friend_requests where status = 'accepted');
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  return jsonb_build_object(
    'members', members,
    'signups_7d', (select count(*) from profiles where role <> 'professional' and created_at > now() - interval '7 days'),
    'signups_30d', (select count(*) from profiles where role <> 'professional' and created_at > now() - interval '30 days'),
    'onboarded', (select count(*) from profiles where role <> 'professional' and onboarding_step = 'done'),
    'onboarding_rate', case when members = 0 then null
                       else round(100.0 * (select count(*) from profiles where role <> 'professional' and onboarding_step = 'done') / members) end,
    'weekly_actives', (select count(*) from profiles where role <> 'professional' and last_seen_at > now() - interval '7 days'),
    'friend_requests', (select count(*) from friend_requests),
    'friend_acceptance_rate', case when decided = 0 then null else round(100.0 * accepted / decided) end,
    'matches', (select count(*) from matches),
    'matches_7d', (select count(*) from matches where created_at > now() - interval '7 days'),
    'retention_30d_cohort', cohort,
    'retention_30d_rate', case when cohort = 0 then null else round(100.0 * retained / cohort) end,
    'open_reports', (select count(*) from reports where status in ('new', 'in_review')),
    'waiting_posts', (select count(*) from posts where review_state = 'pending'),
    'open_appeals', (select count(*) from appeals where status = 'open'),
    'open_support', (select count(*) from support_requests where status = 'open'),
    'paused', (select count(*) from profiles where deactivated_at is not null),
    'suspended', (select count(*) from profiles where status = 'suspended'),
    'as_of', now()
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Permissions
-- ---------------------------------------------------------------------
revoke execute on function public.is_admin(), public.touch_last_seen(),
  public.admin_members(text, int, int), public.admin_set_member_status(uuid, text, text),
  public.admin_set_role(uuid, text, text), public.admin_groups(),
  public.admin_save_professional(uuid, text, text, text, text[], text[], text, text, boolean, boolean, boolean, text),
  public.admin_audit_log(int, bigint), public.admin_metrics()
  from public, anon;
grant execute on function public.is_admin(), public.touch_last_seen(),
  public.admin_members(text, int, int), public.admin_set_member_status(uuid, text, text),
  public.admin_set_role(uuid, text, text), public.admin_groups(),
  public.admin_save_professional(uuid, text, text, text, text[], text[], text, text, boolean, boolean, boolean, text),
  public.admin_audit_log(int, bigint), public.admin_metrics()
  to authenticated;
