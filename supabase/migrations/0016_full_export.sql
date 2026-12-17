-- 0016 Complete data download (Privacy sprint, US-PRIV-02).
-- export_my_data now covers every table that holds something about the member.
-- Other members appear only as the display name the member already sees in the app.
-- Left out on purpose, to protect other people: reports made ABOUT the member (and who
-- made them), and dating likes received that did not become a match.

create or replace function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  photos jsonb := '[]';
  out jsonb;
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;

  -- Photo files (Supabase storage only; absent in local tests).
  if to_regclass('storage.objects') is not null then
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('path', name, 'uploaded_at', created_at) order by created_at), '[]')
              from storage.objects where bucket_id = 'avatars' and (storage.foldername(name))[1] = $1::text$q$
      into photos using me;
  end if;

  select jsonb_build_object(
    'about_this_file', jsonb_build_object(
      'exported_at', now(),
      'format_version', 2,
      'note', 'Everything UNMUTE holds about you. Other members appear only by the display name you see in the app. Reports made about you, and likes you received that did not become a match, are left out to protect other members. Questions: hello@unmutemotions.com'),
    'account', (select jsonb_build_object('email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at)
                  from auth.users u where u.id = me),
    'profile', (select to_jsonb(p) from profiles p where p.id = me),
    'private_details', (select to_jsonb(d) - 'user_id' from private_details d where d.user_id = me),
    'photos', photos,
    'interests', (select coalesce(jsonb_agg(i.name order by i.name), '[]') from profile_interests pi join interests i on i.id = pi.interest_id where pi.user_id = me),
    'terms_and_privacy_accepted', (select coalesce(jsonb_agg(jsonb_build_object('terms', terms_version, 'privacy', privacy_version, 'at', accepted_at) order by accepted_at), '[]')
                  from legal_acceptances where user_id = me),
    'consents', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' order by c.created_at), '[]') from consents c where c.user_id = me),
    'settings', jsonb_build_object(
      'notifications', (select to_jsonb(n) - 'user_id' from notification_prefs n where n.user_id = me),
      'discovery', (select to_jsonb(d) - 'user_id' from discovery_prefs d where d.user_id = me)),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('platform', platform, 'registered_for_notifications', updated_at)), '[]')
                  from push_tokens where user_id = me),

    'community', jsonb_build_object(
      'groups', (select coalesce(jsonb_agg(jsonb_build_object('group', g.name, 'status', gm.status, 'role', gm.role, 'joined_at', gm.joined_at) order by gm.joined_at), '[]')
                   from group_members gm join groups g on g.id = gm.group_id where gm.user_id = me),
      'posts', (select coalesce(jsonb_agg(jsonb_build_object('group', g.name, 'body', p.body, 'anonymous', p.is_anonymous, 'state', p.review_state, 'created_at', p.created_at) order by p.created_at), '[]')
                  from posts p left join groups g on g.id = p.group_id where p.author_id = me),
      'replies', (select coalesce(jsonb_agg(jsonb_build_object('body', body, 'created_at', created_at) order by created_at), '[]') from comments where author_id = me),
      'reactions', (select coalesce(jsonb_agg(jsonb_build_object('reaction', r.kind, 'post_excerpt', left(p.body, 80))), '[]')
                      from reactions r join posts p on p.id = r.post_id where r.user_id = me),
      'plot_twists_done', (select coalesce(jsonb_agg(jsonb_build_object('week', d.week_start, 'prompt', t.title) order by d.week_start), '[]')
                             from plot_twist_done d left join plot_twists t on t.id = d.prompt_id where d.user_id = me)),

    'connections', jsonb_build_object(
      'friend_requests_sent', (select coalesce(jsonb_agg(jsonb_build_object('to', p.display_name, 'note', f.note, 'status', f.status, 'at', f.created_at) order by f.created_at), '[]')
                                 from friend_requests f left join profiles p on p.id = f.to_id where f.from_id = me),
      'friend_requests_received', (select coalesce(jsonb_agg(jsonb_build_object('from', p.display_name, 'note', f.note, 'status', f.status, 'at', f.created_at) order by f.created_at), '[]')
                                     from friend_requests f left join profiles p on p.id = f.from_id where f.to_id = me),
      'dating_choices_made', (select coalesce(jsonb_agg(jsonb_build_object('member', p.display_name, 'liked', l.liked, 'at', l.created_at) order by l.created_at), '[]')
                                from dating_likes l left join profiles p on p.id = l.to_id where l.from_id = me),
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('with', p.display_name, 'active', m.active, 'at', m.created_at) order by m.created_at), '[]')
                    from matches m left join profiles p on p.id = case when m.user_a = me then m.user_b else m.user_a end
                   where me in (m.user_a, m.user_b)),
      'blocked', (select coalesce(jsonb_agg(jsonb_build_object('member', p.display_name, 'at', b.created_at) order by b.created_at), '[]')
                    from blocks b left join profiles p on p.id = b.blocked_id where b.blocker_id = me)),

    -- Every chat the member is in, with both sides of the conversation they can already read.
    'chats', (select coalesce(jsonb_agg(jsonb_build_object(
                 'kind', c.kind,
                 'with', (select coalesce(jsonb_agg(p.display_name), '[]') from conversation_members o join profiles p on p.id = o.user_id
                           where o.conversation_id = c.id and o.user_id <> me),
                 'messages', (select coalesce(jsonb_agg(jsonb_build_object(
                                 'from', case when m.sender_id = me then 'me' else coalesce(p.display_name, 'a member') end,
                                 'body', m.body, 'at', m.created_at) order by m.created_at), '[]')
                                from messages m left join profiles p on p.id = m.sender_id where m.conversation_id = c.id)
               ) order by c.created_at), '[]')
               from conversation_members cm join conversations c on c.id = cm.conversation_id
              where cm.user_id = me and c.kind <> 'group'),
    -- Group chats hold many people's words: only the member's own messages.
    'group_chat_messages_sent', (select coalesce(jsonb_agg(jsonb_build_object('group', g.name, 'body', m.body, 'at', m.created_at) order by m.created_at), '[]')
                                   from messages m join conversations c on c.id = m.conversation_id left join groups g on g.id = c.group_id
                                  where m.sender_id = me and c.kind = 'group'),

    'care', jsonb_build_object(
      'enquiries', (select coalesce(jsonb_agg(jsonb_build_object('professional', pr.name, 'topic', e.topic, 'note', e.note, 'mode', e.mode, 'best_time', e.best_time, 'status', e.status, 'at', e.created_at) order by e.created_at), '[]')
                      from enquiries e left join professionals pr on pr.id = e.professional_id where e.member_id = me),
      'plan_notes', (select coalesce(jsonb_agg(jsonb_build_object('note', body, 'done', done, 'at', created_at) order by created_at), '[]') from care_notes where user_id = me),
      'mood_checkins', (select coalesce(jsonb_agg(jsonb_build_object('mood', mood, 'at', created_at) order by created_at), '[]') from mood_checkins where user_id = me)),

    'safety', jsonb_build_object(
      'reports_i_made', (select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'details', details, 'status', status, 'at', created_at) order by created_at), '[]')
                           from reports where reporter_id = me),
      'appeals', (select coalesce(jsonb_agg(jsonb_build_object('message', message, 'status', status, 'staff_note', staff_note, 'at', created_at, 'decided_at', decided_at) order by created_at), '[]')
                    from appeals where user_id = me),
      'support_requests', (select coalesce(jsonb_agg(jsonb_build_object('topic', topic, 'message', message, 'status', status, 'at', created_at) order by created_at), '[]')
                             from support_requests where user_id = me)),

    'notifications', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'body', body, 'at', created_at, 'read_at', read_at) order by created_at), '[]')
                        from notifications where user_id = me),
    'crash_reports', (select coalesce(jsonb_agg(jsonb_build_object('message', message, 'screen', screen, 'platform', platform, 'at', created_at) order by created_at), '[]')
                        from client_errors where user_id = me)
  ) into out;
  return out;
end $$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
