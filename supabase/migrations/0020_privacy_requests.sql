-- 0020 Privacy requests log (Privacy sprint, US-PRIV-06).
-- Every request about personal data (see it, correct it, delete it, object, name a nominee,
-- complain...) is logged with a 30-day deadline, whether it came from the app or by email,
-- so nothing is missed and we can show how each one was handled.
-- Closed requests are kept for 2 years as proof (daily clean-up), then deleted.

create table if not exists public.privacy_requests (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),          -- when we received it
  due_at        timestamptz not null default now() + interval '30 days',
  user_id       uuid references public.profiles (id) on delete set null,
  email         text not null check (char_length(email) between 3 and 254),
  kind          text not null check (kind in ('access', 'correction', 'deletion', 'objection', 'restriction',
                                              'portability', 'consent', 'nominee', 'complaint', 'other')),
  channel       text not null default 'app' check (channel in ('app', 'email', 'other')),
  details       text check (char_length(details) <= 2000),
  status        text not null default 'open' check (status in ('open', 'in_progress', 'done', 'refused')),
  response_note text check (char_length(response_note) <= 2000),
  handled_by    uuid references public.profiles (id) on delete set null,
  closed_at     timestamptz
);
create index if not exists privacy_requests_open_idx on public.privacy_requests (due_at) where status in ('open', 'in_progress');
create index if not exists privacy_requests_user_idx on public.privacy_requests (user_id);
alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from anon, authenticated;

-- In-app notification when a request is answered.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted', 'match', 'message', 'reply',
  'post_approved', 'post_removed', 'appeal', 'privacy_request'));

-- ── Members ─────────────────────────────────────────────────────────────────
create or replace function public.submit_privacy_request(p_kind text, p_details text)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare
  me uuid := auth.uid();
  mail text;
  rid uuid;
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  if (select count(*) from privacy_requests where user_id = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'RATE_LIMITED';
  end if;
  select email into mail from auth.users where id = me;
  insert into privacy_requests (user_id, email, kind, channel, details)
    values (me, coalesce(mail, 'unknown'), p_kind, 'app', nullif(btrim(left(p_details, 2000)), ''))
    returning id into rid;
  return rid;
end $$;

create or replace function public.my_privacy_requests()
returns table (id uuid, created_at timestamptz, due_at timestamptz, kind text, details text,
               status text, response_note text, closed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select id, created_at, due_at, kind, details, status, response_note, closed_at
    from privacy_requests where user_id = auth.uid() order by created_at desc;
$$;

-- ── Staff ───────────────────────────────────────────────────────────────────
create or replace function public.admin_privacy_requests(p_open_only boolean default true)
returns table (id uuid, created_at timestamptz, due_at timestamptz, email text, member_name text,
               member_id uuid, kind text, channel text, details text, status text, response_note text,
               handled_by_name text, closed_at timestamptz, days_left int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  return query
    select r.id, r.created_at, r.due_at, r.email, p.display_name, r.user_id, r.kind, r.channel, r.details,
           r.status, r.response_note, h.display_name, r.closed_at,
           (extract(epoch from (r.due_at - now())) / 86400)::int
      from privacy_requests r
      left join profiles p on p.id = r.user_id
      left join profiles h on h.id = r.handled_by
     where not p_open_only or r.status in ('open', 'in_progress')
     order by (r.status in ('open', 'in_progress')) desc, r.due_at;
end $$;

create or replace function public.admin_privacy_request_counts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  return jsonb_build_object(
    'open', (select count(*) from privacy_requests where status in ('open', 'in_progress')),
    'due_7d', (select count(*) from privacy_requests where status in ('open', 'in_progress') and due_at < now() + interval '7 days'),
    'overdue', (select count(*) from privacy_requests where status in ('open', 'in_progress') and due_at < now()));
end $$;

-- A request that came by email (or phone, post...). Linked to the member if the email matches.
create or replace function public.admin_log_privacy_request(p_email text, p_kind text, p_details text,
                                                             p_channel text default 'email', p_received date default null)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare
  rid uuid;
  received timestamptz := coalesce(p_received::timestamptz, now());
  e text := lower(btrim(p_email));
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  if received > now() + interval '1 day' or received < now() - interval '1 year' then raise exception 'BAD_DATE'; end if;
  insert into privacy_requests (created_at, due_at, user_id, email, kind, channel, details)
    values (received, received + interval '30 days', (select id from auth.users where lower(email) = e limit 1),
            e, p_kind, coalesce(p_channel, 'email'), nullif(btrim(left(p_details, 2000)), ''))
    returning id into rid;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'privacy:log', rid::text, p_kind);
  return rid;
end $$;

create or replace function public.admin_update_privacy_request(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r privacy_requests;
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  if p_status not in ('open', 'in_progress', 'done', 'refused') then raise exception 'BAD_STATUS'; end if;
  -- Refusing needs a reason the member can read.
  if p_status = 'refused' and coalesce(btrim(p_note), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  select * into r from privacy_requests where id = p_id for update;
  if r.id is null then raise exception 'NOT_FOUND'; end if;
  update privacy_requests
     set status = p_status,
         response_note = coalesce(nullif(btrim(left(p_note, 2000)), ''), response_note),
         handled_by = auth.uid(),
         closed_at = case when p_status in ('done', 'refused') then coalesce(closed_at, now()) else null end
   where id = p_id;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'privacy:' || p_status, p_id::text, null);
  if p_status in ('done', 'refused') and r.status not in ('done', 'refused') and r.user_id is not null then
    perform notify(r.user_id, null, 'privacy_request', 'safety',
      case when p_status = 'done' then 'Your privacy request is complete' else 'We answered your privacy request' end,
      'Open Settings → Privacy → My privacy requests to read our reply.', '/privacy-requests', p_id);
  end if;
end $$;

revoke all on function public.submit_privacy_request(text, text), public.my_privacy_requests(),
  public.admin_privacy_requests(boolean), public.admin_privacy_request_counts(),
  public.admin_log_privacy_request(text, text, text, text, date), public.admin_update_privacy_request(uuid, text, text)
  from public, anon;
grant execute on function public.submit_privacy_request(text, text), public.my_privacy_requests(),
  public.admin_privacy_requests(boolean), public.admin_privacy_request_counts(),
  public.admin_log_privacy_request(text, text, text, text, date), public.admin_update_privacy_request(uuid, text, text)
  to authenticated;

-- ── Retention: closed privacy requests are kept 2 years as proof, then deleted ──
create or replace function public.run_retention(p_trigger text default 'schedule')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n int;
  out jsonb := '{}';
begin
  delete from notifications where read_at is not null and created_at < now() - interval '90 days';
  get diagnostics n = row_count; out := out || jsonb_build_object('notifications_read', n);
  delete from notifications where read_at is null and created_at < now() - interval '180 days';
  get diagnostics n = row_count; out := out || jsonb_build_object('notifications_unread', n);
  delete from push_tokens where updated_at < now() - interval '180 days';
  get diagnostics n = row_count; out := out || jsonb_build_object('push_tokens', n);
  delete from client_errors where created_at < now() - interval '30 days';
  get diagnostics n = row_count; out := out || jsonb_build_object('crash_reports', n);
  delete from mood_checkins where created_at < now() - interval '1 year';
  get diagnostics n = row_count; out := out || jsonb_build_object('mood_checkins', n);
  delete from support_requests where status = 'closed' and created_at < now() - interval '1 year';
  get diagnostics n = row_count; out := out || jsonb_build_object('support_requests', n);
  delete from appeals where status in ('accepted', 'rejected') and coalesce(decided_at, created_at) < now() - interval '1 year';
  get diagnostics n = row_count; out := out || jsonb_build_object('appeals', n);
  update reports set details = null, message_body = null
   where status in ('actioned', 'dismissed') and created_at < now() - interval '180 days'
     and (details is not null or message_body is not null);
  get diagnostics n = row_count; out := out || jsonb_build_object('report_details_cleared', n);
  delete from reports where status in ('actioned', 'dismissed') and created_at < now() - interval '2 years';
  get diagnostics n = row_count; out := out || jsonb_build_object('reports', n);
  delete from enquiries where status = 'closed' and created_at < now() - interval '2 years';
  get diagnostics n = row_count; out := out || jsonb_build_object('care_enquiries', n);
  delete from privacy_requests where status in ('done', 'refused') and closed_at < now() - interval '2 years';
  get diagnostics n = row_count; out := out || jsonb_build_object('privacy_requests', n);
  delete from audit_log where created_at < now() - interval '2 years';
  get diagnostics n = row_count; out := out || jsonb_build_object('audit_log', n);
  delete from retention_runs where ran_at < now() - interval '1 year';

  insert into retention_runs (trigger, removed) values (case when p_trigger = 'staff' then 'staff' else 'schedule' end, out);
  return out;
end $$;
revoke all on function public.run_retention(text) from public, anon, authenticated;

-- The Privacy notice explains the in-app request form and how long requests are kept: version 1.3.
update public.app_settings set value = value || '{"privacy": "1.3"}'::jsonb where key = 'policy_versions';

-- The data download (0016) also includes the member's privacy requests.
alter function public.export_my_data() rename to export_my_data_base;
revoke all on function public.export_my_data_base() from public, anon, authenticated;
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  return public.export_my_data_base() || jsonb_build_object('privacy_requests',
    (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'details', details, 'status', status,
       'received', created_at, 'due', due_at, 'our_reply', response_note, 'closed', closed_at) order by created_at), '[]')
       from privacy_requests where user_id = auth.uid()));
end $$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
