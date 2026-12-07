-- 0006 — S4: Plot Twist weekly prompt (US-M05-02) and group moderators (US-M07-03).
-- Safe to run more than once.

-- ── Plot Twist ──────────────────────────────────────────────────────────────
create table if not exists public.plot_twists (
  id uuid primary key default gen_random_uuid(),
  week_start date unique,               -- set = scheduled for that Monday; null = in the library
  title text not null check (char_length(title) between 3 and 140),
  body text check (char_length(body) <= 400),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.plot_twists enable row level security;
revoke all on public.plot_twists from anon, authenticated;
-- members read prompts only through current_plot_twist(); staff manage them in the database for now

create table if not exists public.plot_twist_done (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  week_start date not null,
  prompt_id uuid references public.plot_twists (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
alter table public.plot_twist_done enable row level security;
revoke all on public.plot_twist_done from anon, authenticated;

-- A starter library (only added if the library is empty)
insert into public.plot_twists (title, body, sort)
select * from (values
  ('Cook one dish you''ve never made, just for yourself.', 'Set the table properly. You''re worth the effort.', 1),
  ('Take a 30-minute walk somewhere new in your city.', 'A park, a lane, a market you''ve never explored.', 2),
  ('Call or message one old friend you''ve lost touch with.', 'A simple "thinking of you" is enough.', 3),
  ('Write down three things you''re proud of from this year.', 'Small things count. Keep the list somewhere you''ll see it.', 4),
  ('Try a free class or workshop: yoga, art, music, anything.', 'Many community centres and libraries run them.', 5),
  ('Spend one evening with no screens.', 'Read, cook, stretch, or simply sit with a cup of chai.', 6),
  ('Rearrange one corner of your home so it feels like yours.', 'Move a chair, add a plant, hang a picture.', 7),
  ('Eat a meal out alone, without your phone.', 'Notice the food, the people, the place.', 8),
  ('Learn five words in a language you''d like to speak.', 'Use one of them today.', 9),
  ('Do one kind thing for a stranger.', 'Hold a door, leave a good review, help someone carry a bag.', 10)
) as v(title, body, sort)
where not exists (select 1 from public.plot_twists);

-- Monday of the current week, India time
create or replace function public.this_week_start() returns date
language sql stable as $$
  select date_trunc('week', (now() at time zone 'Asia/Kolkata'))::date;
$$;

create or replace function public.current_plot_twist()
returns table (id uuid, title text, body text, week_start date, done_by_me boolean, done_count int)
language sql stable security definer set search_path = public as $$
  with w as (select public.this_week_start() as ws),
       lib as (select t.*, row_number() over (order by t.sort, t.created_at) - 1 as n,
                      count(*) over () as total
               from plot_twists t where t.week_start is null and t.active),
       pick as (
         select t.id, t.title, t.body from plot_twists t, w where t.week_start = w.ws and t.active
         union all
         select lib.id, lib.title, lib.body from lib, w
         where not exists (select 1 from plot_twists t2 where t2.week_start = w.ws and t2.active)
           and lib.n = (((w.ws - date '2026-01-05') / 7) % lib.total)
         limit 1)
  select pick.id, pick.title, pick.body, w.ws,
         exists (select 1 from plot_twist_done d where d.user_id = auth.uid() and d.week_start = w.ws),
         (select count(*)::int from plot_twist_done d where d.week_start = w.ws)
  from pick, w;
$$;

create or replace function public.set_plot_twist_done(p_done boolean)
returns void language plpgsql security definer set search_path = public as $$
declare ws date := public.this_week_start(); pid uuid;
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  if p_done then
    select id into pid from public.current_plot_twist();
    insert into plot_twist_done (user_id, week_start, prompt_id) values (auth.uid(), ws, pid)
      on conflict (user_id, week_start) do nothing;
  else
    delete from plot_twist_done where user_id = auth.uid() and week_start = ws;
  end if;
end;
$$;

-- ── Group moderators ───────────────────────────────────────────────────────
create or replace function public.is_group_mod(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members
                 where group_id = g and user_id = auth.uid() and status = 'approved' and role = 'moderator')
     and exists (select 1 from profiles where id = auth.uid() and status = 'active');
$$;

-- Staff make (or unmake) a group moderator.
create or replace function public.admin_set_group_moderator(p_group uuid, p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  update group_members set role = case when p_on then 'moderator' else 'member' end
    where group_id = p_group and user_id = p_user and status = 'approved';
  if not found then raise exception 'NOT_A_MEMBER'; end if;
  insert into audit_log (actor_id, action, target, reason)
    values (auth.uid(), case when p_on then 'group_mod:add' else 'group_mod:remove' end, p_group::text || '/' || p_user::text, null);
end;
$$;

-- Members of a group, for staff choosing a moderator.
create or replace function public.admin_group_members(p_group uuid)
returns table (user_id uuid, display_name text, role text, joined_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  return query
    select gm.user_id, p.display_name, gm.role, gm.joined_at
    from group_members gm join profiles p on p.id = gm.user_id
    where gm.group_id = p_group and gm.status = 'approved'
    order by gm.role desc, p.display_name;
end;
$$;

-- What a group moderator (or staff) needs to act on in one group.
-- Anonymous authors stay anonymous for group moderators; only staff see them.
create or replace function public.group_mod_queue(p_group uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare staff boolean := public.is_staff();
begin
  if not (staff or public.is_group_mod(p_group)) then raise exception 'MODS_ONLY'; end if;
  return jsonb_build_object(
    'joins', (select coalesce(jsonb_agg(jsonb_build_object('user_id', gm.user_id, 'display_name', p.display_name, 'requested_at', gm.joined_at) order by gm.joined_at), '[]')
              from group_members gm join profiles p on p.id = gm.user_id
              where gm.group_id = p_group and gm.status = 'pending'),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object('id', po.id, 'body', po.body, 'is_anonymous', po.is_anonymous,
                       'author_name', case when po.is_anonymous and not staff then null else pr.display_name end,
                       'created_at', po.created_at) order by po.created_at), '[]')
              from posts po join profiles pr on pr.id = po.author_id
              where po.group_id = p_group and po.review_state = 'pending'),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details,
                       'post_id', po.id, 'post_body', po.body, 'post_state', po.review_state,
                       'serious', r.reason in ('threats', 'underage', 'sexual', 'money'),
                       'created_at', r.created_at) order by r.created_at), '[]')
                from reports r join posts po on po.id = r.post_id
                where po.group_id = p_group and r.status in ('new', 'in_review'))
  );
end;
$$;

-- Approve / remove a waiting post, or hide a published one, in a group they moderate.
create or replace function public.group_moderate_post(p_post uuid, p_state text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if p_state not in ('published', 'removed', 'hidden') then raise exception 'BAD_STATE'; end if;
  select group_id into g from posts where id = p_post;
  if g is null then raise exception 'NO_POST'; end if;
  if not (public.is_staff() or public.is_group_mod(g)) then raise exception 'MODS_ONLY'; end if;
  update posts set review_state = p_state where id = p_post;
  -- a hidden post's reports go to staff for a final look
  if p_state in ('hidden', 'removed') then
    update reports set status = 'in_review' where post_id = p_post and status = 'new';
  end if;
  insert into audit_log (actor_id, action, target, reason)
    values (auth.uid(), 'group_mod:post:' || p_state, p_post::text, p_reason);
end;
$$;

-- Dismiss a report in their group. Serious reasons can only be closed by staff.
create or replace function public.group_dismiss_report(p_report uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare g uuid; why text;
begin
  select po.group_id, r.reason into g, why from reports r join posts po on po.id = r.post_id where r.id = p_report;
  if g is null then raise exception 'NO_REPORT'; end if;
  if public.is_staff() then null;
  elsif public.is_group_mod(g) then
    if why in ('threats', 'underage', 'sexual', 'money') then raise exception 'STAFF_ONLY'; end if;
  else raise exception 'MODS_ONLY';
  end if;
  update reports set status = 'dismissed' where id = p_report;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'group_mod:report:dismissed', p_report::text, p_reason);
end;
$$;

-- Feed now says whether a (named) author moderates that group, for the badge.
drop function if exists public.feed(uuid, int, uuid);
create or replace function public.feed(p_group uuid default null, p_limit int default 30, p_post uuid default null)
returns table (
  id uuid, group_id uuid, group_name text, body text, is_anonymous boolean,
  author_name text, is_mine boolean, review_state text, created_at timestamptz,
  strength_count bigint, been_there_count bigint, comment_count bigint,
  my_strength boolean, my_been_there boolean, author_is_mod boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.group_id, g.name, p.body, p.is_anonymous,
         case when p.is_anonymous then null else pr.display_name end,
         p.author_id = auth.uid(), p.review_state, p.created_at,
         (select count(*) from reactions r where r.post_id = p.id and r.kind = 'strength'),
         (select count(*) from reactions r where r.post_id = p.id and r.kind = 'been_there'),
         (select count(*) from comments c where c.post_id = p.id),
         exists (select 1 from reactions r where r.post_id = p.id and r.kind = 'strength' and r.user_id = auth.uid()),
         exists (select 1 from reactions r where r.post_id = p.id and r.kind = 'been_there' and r.user_id = auth.uid()),
         (not p.is_anonymous) and exists (select 1 from group_members gm
                 where gm.group_id = p.group_id and gm.user_id = p.author_id and gm.role = 'moderator' and gm.status = 'approved')
  from posts p
  join groups g on g.id = p.group_id
  join profiles pr on pr.id = p.author_id
  where (p_group is null or p.group_id = p_group)
    and (p_post is null or p.id = p_post)
    and public.can_see_group(p.group_id)
    and (p_group is not null or p_post is not null or public.is_approved_member(p.group_id))
    and (p.review_state = 'published' or p.author_id = auth.uid())
    and not public.is_blocked(auth.uid(), p.author_id)
    and pr.status <> 'suspended'
  order by p.created_at desc
  limit greatest(1, least(p_limit, 100));
$$;

-- Which groups do I moderate? (for the "Moderate" section)
drop function if exists public.my_moderated_groups();
create or replace function public.my_moderated_groups()
returns table (group_id uuid) language sql stable security definer set search_path = public as $$
  select group_id from group_members where user_id = auth.uid() and status = 'approved' and role = 'moderator';
$$;

-- Data download now includes Plot Twist history.
create or replace function public.export_my_data()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from profiles p where p.id = auth.uid()),
    'private_details', (select to_jsonb(d) from private_details d where d.user_id = auth.uid()),
    'interests', (select coalesce(jsonb_agg(i.name), '[]') from profile_interests pi join interests i on i.id = pi.interest_id where pi.user_id = auth.uid()),
    'consents', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' order by c.created_at), '[]') from consents c where c.user_id = auth.uid()),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('group', g.name, 'status', gm.status, 'role', gm.role, 'joined_at', gm.joined_at)), '[]') from group_members gm join groups g on g.id = gm.group_id where gm.user_id = auth.uid()),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object('body', body, 'anonymous', is_anonymous, 'state', review_state, 'created_at', created_at) order by created_at), '[]') from posts where author_id = auth.uid()),
    'replies', (select coalesce(jsonb_agg(jsonb_build_object('body', body, 'created_at', created_at) order by created_at), '[]') from comments where author_id = auth.uid()),
    'messages_sent', (select coalesce(jsonb_agg(jsonb_build_object('body', body, 'created_at', created_at) order by created_at), '[]') from messages where sender_id = auth.uid()),
    'friend_requests_sent', (select count(*) from friend_requests where from_id = auth.uid()),
    'reports_made', (select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'status', status, 'created_at', created_at)), '[]') from reports where reporter_id = auth.uid()),
    'care_enquiries', (select coalesce(jsonb_agg(jsonb_build_object('topic', topic, 'note', note, 'status', status, 'created_at', created_at)), '[]') from enquiries where member_id = auth.uid()),
    'mood_checkins', (select coalesce(jsonb_agg(jsonb_build_object('mood', mood, 'at', created_at) order by created_at), '[]') from mood_checkins where user_id = auth.uid()),
    'appeals', (select coalesce(jsonb_agg(jsonb_build_object('message', message, 'status', status, 'created_at', created_at)), '[]') from appeals where user_id = auth.uid()),
    'plot_twists_done', (select coalesce(jsonb_agg(jsonb_build_object('week', d.week_start, 'prompt', t.title) order by d.week_start), '[]') from plot_twist_done d left join plot_twists t on t.id = d.prompt_id where d.user_id = auth.uid())
  );
$$;

-- ── Permissions ─────────────────────────────────────────────────────────────
revoke execute on function public.this_week_start(), public.current_plot_twist(), public.set_plot_twist_done(boolean),
  public.is_group_mod(uuid), public.admin_set_group_moderator(uuid, uuid, boolean), public.admin_group_members(uuid),
  public.group_mod_queue(uuid), public.group_moderate_post(uuid, text, text), public.group_dismiss_report(uuid, text),
  public.feed(uuid, int, uuid), public.my_moderated_groups(), public.export_my_data()
  from public, anon;
grant execute on function public.current_plot_twist(), public.set_plot_twist_done(boolean),
  public.is_group_mod(uuid), public.admin_set_group_moderator(uuid, uuid, boolean), public.admin_group_members(uuid),
  public.group_mod_queue(uuid), public.group_moderate_post(uuid, text, text), public.group_dismiss_report(uuid, text),
  public.feed(uuid, int, uuid), public.my_moderated_groups(), public.export_my_data()
  to authenticated;
