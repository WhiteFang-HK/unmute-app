-- UNMUTE 0009: S7 hardening.
-- Stories: US-M03-05 pause account · US-M08-02 edit post · US-M08-03 post limits
--          US-M13-02 mute chat + report one message · US-M13-03 message limit · US-M19-03 support
-- (US-M01-03, US-M02-05 and US-M04-02 need no database change.)

-- ---------------------------------------------------------------------
-- 1. Pause account (US-M03-05)
--    A paused member disappears from suggestions, feeds, comments, friends,
--    matches and other people's chats until they sign in again.
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists deactivated_at timestamptz;

create or replace function public.deactivate_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  update profiles set deactivated_at = now() where id = auth.uid() and deactivated_at is null;
  if found then
    insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'account:pause', auth.uid()::text, null);
  end if;
end;
$$;

-- Called by the app after sign-in. Returns true when the account had been paused.
create or replace function public.reactivate_account() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update profiles set deactivated_at = null where id = auth.uid() and deactivated_at is not null;
  if not found then return false; end if;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'account:resume', auth.uid()::text, null);
  return true;
end;
$$;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff()
         or (status <> 'suspended' and onboarding_step = 'done' and deactivated_at is null
             and not public.is_blocked(auth.uid(), id)));

create or replace function public.friend_suggestions(p_limit int default 20)
returns table (id uuid, display_name text, age_range text, city text, bio text,
               shared_count int, interests text[], photo_path text)
language sql stable security definer set search_path = public as $$
  with f as (select * from discovery_prefs where user_id = auth.uid())
  select p.id, p.display_name, p.public_age_range, p.public_city, p.bio,
         (select count(*)::int from profile_interests a join profile_interests b
            on a.interest_id = b.interest_id and b.user_id = auth.uid() where a.user_id = p.id),
         array(select i.name from profile_interests pi join interests i on i.id = pi.interest_id
               where pi.user_id = p.id order by i.name),
         public.visible_photo(p.id, auth.uid())
  from profiles p
  left join f on true
  where p.id <> auth.uid()
    and p.friendship_on and not p.discovery_paused
    and p.status = 'active' and p.onboarding_step = 'done' and p.deactivated_at is null
    and not public.is_blocked(auth.uid(), p.id)
    and not exists (select 1 from friend_requests r
                    where (r.from_id = auth.uid() and r.to_id = p.id)
                       or (r.from_id = p.id and r.to_id = auth.uid()))
    and exists (select 1 from profiles me where me.id = auth.uid() and me.friendship_on)
    and public.in_band(public.age_of(p.id), f.friend_age_min, f.friend_age_max)
    and public.in_cities(p.city, f.friend_cities)
    and (f.friend_language is null or p.language = f.friend_language)
  order by 6 desc, p.created_at desc
  limit greatest(1, least(p_limit, 50));
$$;

create or replace function public.dating_suggestions(p_limit int default 20)
returns table (id uuid, display_name text, age_range text, city text, bio text,
               interests text[], intent text, photo_path text)
language sql stable security definer set search_path = public as $$
  with mine as (select d.* from discovery_prefs d where d.user_id = auth.uid()),
       me as (select pr.id, pr.city, public.age_of(pr.id) as age from profiles pr where pr.id = auth.uid())
  select p.id, p.display_name, p.public_age_range, p.public_city, p.bio,
         array(select i.name from profile_interests pi join interests i on i.id = pi.interest_id
               where pi.user_id = p.id order by i.name),
         p.dating_intent,
         public.visible_photo(p.id, auth.uid())
  from profiles p
  cross join me
  left join mine on true
  left join discovery_prefs theirs on theirs.user_id = p.id
  where p.id <> auth.uid()
    and p.dating_on and not p.discovery_paused
    and p.status = 'active' and p.onboarding_step = 'done' and p.deactivated_at is null
    and not public.is_blocked(auth.uid(), p.id)
    and not exists (select 1 from dating_likes l where l.from_id = auth.uid() and l.to_id = p.id)
    and not exists (select 1 from matches m where m.user_a = least(auth.uid(), p.id) and m.user_b = greatest(auth.uid(), p.id))
    and exists (select 1 from profiles x where x.id = auth.uid() and x.dating_on)
    -- they fit my preferences
    and public.in_band(public.age_of(p.id), mine.dating_age_min, mine.dating_age_max)
    and public.in_cities(p.city, mine.dating_cities)
    -- and I fit theirs
    and public.in_band(me.age, theirs.dating_age_min, theirs.dating_age_max)
    and public.in_cities(me.city, theirs.dating_cities)
  order by p.created_at desc
  limit greatest(1, least(p_limit, 50));
$$;

create or replace function public.post_comments(p_post uuid)
returns table (id uuid, body text, created_at timestamptz, author_name text, is_mine boolean, is_op boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.body, c.created_at,
         case when p.is_anonymous and c.author_id = p.author_id then null else pr.display_name end,
         c.author_id = auth.uid(),
         c.author_id = p.author_id
  from comments c
  join posts p on p.id = c.post_id
  join profiles pr on pr.id = c.author_id
  where c.post_id = p_post
    and (p.review_state = 'published' or p.author_id = auth.uid() or public.is_staff())
    and public.can_see_group(p.group_id)
    and not public.is_blocked(auth.uid(), c.author_id)
    and pr.status <> 'suspended'
    and (pr.deactivated_at is null or c.author_id = auth.uid())
  order by c.created_at;
$$;

create or replace function public.my_friends()
returns table (friend_id uuid, display_name text, age_range text, city text,
               photo_path text, conversation_id uuid, since timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.public_age_range, p.public_city,
         public.visible_photo(p.id, auth.uid()),
         public.friend_conversation(auth.uid(), p.id),
         r.created_at
  from friend_requests r
  join profiles p on p.id = case when r.from_id = auth.uid() then r.to_id else r.from_id end
  where r.status = 'accepted' and auth.uid() in (r.from_id, r.to_id)
    and not public.is_blocked(auth.uid(), p.id)
    and p.deactivated_at is null
  order by p.display_name;
$$;

create or replace function public.my_matches()
returns table (match_id uuid, other_id uuid, display_name text, photo_path text,
               conversation_id uuid, last_body text, last_at timestamptz, unread boolean)
language sql stable security definer set search_path = public as $$
  select m.id, p.id, p.display_name, public.visible_photo(p.id, auth.uid()), m.conversation_id,
         lm.body, coalesce(lm.created_at, m.created_at),
         coalesce(lm.sender_id <> auth.uid() and lm.created_at > cm.last_read_at, false)
  from matches m
  join profiles p on p.id = case when m.user_a = auth.uid() then m.user_b else m.user_a end
  left join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = auth.uid()
  left join lateral (select body, created_at, sender_id from messages
                     where conversation_id = m.conversation_id order by created_at desc limit 1) lm on true
  where m.active and auth.uid() in (m.user_a, m.user_b)
    and not public.is_blocked(auth.uid(), p.id)
    and p.deactivated_at is null
  order by coalesce(lm.created_at, m.created_at) desc;
$$;

-- ---------------------------------------------------------------------
-- 2. Edit a post for 15 minutes (US-M08-02)
-- ---------------------------------------------------------------------
alter table public.posts add column if not exists edited_at timestamptz;
grant select (id, group_id, body, is_anonymous, public_author_id, review_state, created_at, edited_at)
  on public.posts to authenticated;

create or replace function public.edit_post(p_post uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  p posts;
  b text := btrim(coalesce(p_body, ''));
  cfg jsonb := (select value from app_settings where key = 'post_review');
begin
  select * into p from posts where id = p_post;
  if p.id is null or p.author_id <> auth.uid() then raise exception 'NOT_YOURS'; end if;
  if not public.is_active_member() then raise exception 'NOT_ACTIVE'; end if;
  if p.review_state not in ('published', 'pending') then raise exception 'NOT_EDITABLE'; end if;
  if p.created_at < now() - interval '15 minutes' then raise exception 'EDIT_WINDOW_CLOSED'; end if;
  if char_length(b) < 1 or char_length(b) > 1500 then raise exception 'BAD_LENGTH'; end if;
  if b = p.body then return; end if;
  update posts set body = b, edited_at = now(),
    -- members still in their first-day review go back into review after an edit
    review_state = case
      when coalesce((cfg ->> 'enabled')::boolean, false)
       and not exists (select 1 from profiles where id = auth.uid() and role in ('moderator', 'admin'))
       and (select created_at from profiles where id = auth.uid())
           > now() - make_interval(hours => coalesce((cfg ->> 'new_member_hours')::int, 24))
      then 'pending' else p.review_state end
  where id = p_post;
end;
$$;

drop function if exists public.feed(uuid, int, uuid);
create or replace function public.feed(p_group uuid default null, p_limit int default 30, p_post uuid default null)
returns table (
  id uuid, group_id uuid, group_name text, body text, is_anonymous boolean,
  author_name text, is_mine boolean, review_state text, created_at timestamptz,
  strength_count bigint, been_there_count bigint, comment_count bigint,
  my_strength boolean, my_been_there boolean, author_is_mod boolean,
  edited_at timestamptz, can_edit boolean)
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
                 where gm.group_id = p.group_id and gm.user_id = p.author_id and gm.role = 'moderator' and gm.status = 'approved'),
         p.edited_at,
         p.author_id = auth.uid() and p.created_at > now() - interval '15 minutes'
           and p.review_state in ('published', 'pending')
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
    and (pr.deactivated_at is null or p.author_id = auth.uid())
  order by p.created_at desc
  limit greatest(1, least(p_limit, 100));
$$;

-- ---------------------------------------------------------------------
-- 3. Post limits (US-M08-03): 10 posts an hour; no identical post twice in a day.
-- ---------------------------------------------------------------------
create index if not exists posts_author_created on public.posts (author_id, created_at desc);

create or replace function public.posts_limits() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.author_id and role in ('moderator', 'admin')) then
    return new;
  end if;
  if (select count(*) from posts where author_id = new.author_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'POST_LIMIT';
  end if;
  if exists (select 1 from posts where author_id = new.author_id and created_at > now() - interval '24 hours'
             and lower(btrim(body)) = lower(btrim(new.body))) then
    raise exception 'DUPLICATE_POST';
  end if;
  return new;
end;
$$;
drop trigger if exists posts_limits on public.posts;
create trigger posts_limits before insert on public.posts
  for each row execute function public.posts_limits();

-- ---------------------------------------------------------------------
-- 4. Message limit (US-M13-03): 30 messages a minute.
-- ---------------------------------------------------------------------
create index if not exists messages_sender_created on public.messages (sender_id, created_at desc);

create or replace function public.messages_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from messages where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'SLOW_DOWN';
  end if;
  return new;
end;
$$;
drop trigger if exists messages_limit on public.messages;
create trigger messages_limit before insert on public.messages
  for each row execute function public.messages_limit();

-- ---------------------------------------------------------------------
-- 5. Mute a chat; report one message (US-M13-02)
-- ---------------------------------------------------------------------
alter table public.conversation_members add column if not exists muted boolean not null default false;

create or replace function public.set_chat_muted(p_conversation uuid, p_muted boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update conversation_members set muted = coalesce(p_muted, false)
   where conversation_id = p_conversation and user_id = auth.uid();
  if not found then raise exception 'NOT_A_MEMBER'; end if;
end;
$$;

-- Muted chats send no notifications.
create or replace function public.trg_notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare c conversations; m record;
begin
  select * into c from conversations where id = new.conversation_id;
  if c.kind = 'group' then return new; end if;
  for m in select user_id from conversation_members where conversation_id = new.conversation_id and user_id <> new.sender_id and not muted loop
    perform notify(m.user_id, new.sender_id, 'message', 'messages', 'New message from ' || name_of(new.sender_id),
      left(new.body, 120), '/chat/' || new.conversation_id, new.conversation_id);
  end loop;
  return new;
end;
$$;

drop function if exists public.my_conversations();
create or replace function public.my_conversations()
returns table (id uuid, kind text, title text, other_id uuid, last_body text,
               last_at timestamptz, unread boolean, muted boolean)
language sql stable security definer set search_path = public as $$
  with mine as (
    select c.id, c.kind, c.group_id, c.created_at, cm.last_read_at, cm.muted
    from conversations c
    join conversation_members cm on cm.conversation_id = c.id and cm.user_id = auth.uid()
    where c.active
    union
    select c.id, c.kind, c.group_id, c.created_at, now(), false
    from conversations c
    join group_members gm on gm.group_id = c.group_id and gm.user_id = auth.uid() and gm.status = 'approved'
    where c.kind = 'group' and c.active
  )
  select m.id, m.kind,
         coalesce(g.name, o.display_name, 'Conversation'),
         o.id,
         lm.body, coalesce(lm.created_at, m.created_at),
         coalesce(lm.created_at > m.last_read_at and lm.sender_id <> auth.uid(), false),
         m.muted
  from mine m
  left join groups g on g.id = m.group_id
  left join lateral (
    select p.id, p.display_name, p.deactivated_at from conversation_members x join profiles p on p.id = x.user_id
    where x.conversation_id = m.id and x.user_id <> auth.uid() limit 1) o on true
  left join lateral (
    select body, created_at, sender_id from messages where conversation_id = m.id
    order by created_at desc limit 1) lm on true
  where o.id is null or (not public.is_blocked(auth.uid(), o.id) and o.deactivated_at is null)
  order by 6 desc;
$$;

-- A reported message is copied onto the report, so staff read that one message and nothing else.
alter table public.reports add column if not exists message_body text;

create or replace function public.reports_capture_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare m messages;
begin
  new.message_body := null;
  if new.message_id is not null then
    select * into m from messages where id = new.message_id;
    -- reporter_id is always auth.uid() (reports_insert policy), so the shared membership check applies;
    -- it covers group chats too.
    if m.id is null
       or m.sender_id = new.reporter_id
       or new.reporter_id is distinct from auth.uid()
       or not public.is_conversation_member(m.conversation_id) then
      raise exception 'NOT_ALLOWED';
    end if;
    new.message_body := m.body;
    new.reported_user_id := m.sender_id;
  end if;
  return new;
end;
$$;
drop trigger if exists reports_capture_message on public.reports;
create trigger reports_capture_message before insert on public.reports
  for each row execute function public.reports_capture_message();

-- ---------------------------------------------------------------------
-- 6. Support requests (US-M19-03)
-- ---------------------------------------------------------------------
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  topic text not null check (topic in ('account', 'safety', 'bug', 'feedback', 'other')),
  message text not null check (char_length(message) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);
alter table public.support_requests enable row level security;
revoke all on public.support_requests from anon, authenticated;
grant select on public.support_requests to authenticated;
grant insert (topic, message) on public.support_requests to authenticated;
create policy support_read on public.support_requests for select to authenticated
  using (user_id = auth.uid() or public.is_staff());
create policy support_insert on public.support_requests for insert to authenticated
  with check (user_id = auth.uid());

create or replace function public.support_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from support_requests where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'SUPPORT_LIMIT';
  end if;
  return new;
end;
$$;
drop trigger if exists support_limit on public.support_requests;
create trigger support_limit before insert on public.support_requests
  for each row execute function public.support_limit();

create or replace function public.admin_support_requests()
returns table (id uuid, user_id uuid, display_name text, topic text, message text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  return query
    select s.id, s.user_id, p.display_name, s.topic, s.message, s.status, s.created_at
    from support_requests s join profiles p on p.id = s.user_id
    where s.status = 'open' order by s.created_at;
end;
$$;

create or replace function public.admin_close_support(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  update support_requests set status = 'closed' where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'support:close', p_id::text, p_reason);
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Permissions
-- ---------------------------------------------------------------------
revoke execute on function public.deactivate_account(), public.reactivate_account(),
  public.edit_post(uuid, text), public.feed(uuid, int, uuid), public.set_chat_muted(uuid, boolean),
  public.my_conversations(), public.admin_support_requests(), public.admin_close_support(uuid, text)
  from public, anon;
grant execute on function public.deactivate_account(), public.reactivate_account(),
  public.edit_post(uuid, text), public.feed(uuid, int, uuid), public.set_chat_muted(uuid, boolean),
  public.my_conversations(), public.admin_support_requests(), public.admin_close_support(uuid, text)
  to authenticated;
revoke execute on function public.posts_limits(), public.messages_limit(), public.reports_capture_message(),
  public.support_limit(), public.trg_notify_message() from public, anon, authenticated;
