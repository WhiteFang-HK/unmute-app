-- 0019 Private notifications (Privacy sprint, US-PRIV-05).
-- Phone pushes were already neutral ("You have a new message": no names, no text; see 0004).
-- In-app notifications, though, kept copies of other people's words (the first 120 characters
-- of a message or reply, and friend-request notes), which outlived the sender's account.
-- Now: no copies of anyone's words, and a notification caused by someone is deleted with
-- that person's account.

alter table public.notifications
  add column if not exists actor_id uuid references public.profiles (id) on delete cascade;
create index if not exists notifications_actor_idx on public.notifications (actor_id) where actor_id is not null;

-- Clear copies already stored.
update public.notifications set body = null where kind in ('message', 'reply', 'friend_request') and body is not null;

create or replace function public.notify(
  p_user uuid, p_actor uuid, p_kind text, p_category text,
  p_title text, p_body text, p_link text, p_ref uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  existing uuid;
  b text := case when p_kind in ('message', 'reply', 'friend_request') then null else p_body end;
begin
  if p_user is null then return; end if;
  if p_actor is not null and (p_actor = p_user or public.is_blocked(p_actor, p_user)) then return; end if;
  if p_kind in ('message', 'reply') and p_ref is not null then
    select id into existing from notifications
      where user_id = p_user and kind = p_kind and ref_id = p_ref and read_at is null
      order by created_at desc limit 1;
    if existing is not null then
      update notifications set count = count + 1, created_at = now(), title = p_title, body = b, actor_id = p_actor
        where id = existing;
      return;
    end if;
  end if;
  insert into notifications (user_id, actor_id, kind, category, title, body, link, ref_id)
    values (p_user, p_actor, p_kind, p_category, p_title, b, p_link, p_ref);
end;
$$;
revoke all on function public.notify(uuid, uuid, text, text, text, text, text, uuid) from public, anon, authenticated;

-- Matches named the other person but passed no actor: pass it, so the notification goes with them.
create or replace function public.trg_notify_match() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) then
    perform notify(new.user_a, new.user_b, 'match', 'matches', 'It''s a match with ' || name_of(new.user_b),
      'You both said yes. Say hello when you''re ready.', '/chat/' || new.conversation_id, new.id);
    perform notify(new.user_b, new.user_a, 'match', 'matches', 'It''s a match with ' || name_of(new.user_a),
      'You both said yes. Say hello when you''re ready.', '/chat/' || new.conversation_id, new.id);
  end if;
  return new;
end;
$$;

-- The Privacy notice now says plainly what notifications show: version 1.2.
update public.app_settings set value = value || '{"privacy": "1.2"}'::jsonb where key = 'policy_versions';
