-- 0018 How long data is kept (Privacy sprint, US-PRIV-04).
-- A daily clean-up deletes what is no longer needed. What a member creates and controls
-- (profile, posts, chats, CARE plans, consents) stays while their account is open.
--
--   Read notifications ............................ 90 days
--   Unread notifications .......................... 180 days
--   Notification tokens not refreshed ............. 180 days
--   Crash reports ................................. 30 days
--   Mood check-ins ................................ 1 year
--   Closed support requests ....................... 1 year
--   Decided appeals ............................... 1 year after the decision
--   Closed reports: details and message copy ...... cleared after 180 days
--   Closed reports ................................ 2 years
--   Closed CARE enquiries ......................... 2 years
--   Audit log (staff actions, deletions) .......... 2 years
--   Clean-up run history .......................... 1 year
-- Open reports, open appeals and open support requests are never removed by the clean-up.

create table if not exists public.retention_runs (
  id       bigserial primary key,
  ran_at   timestamptz not null default now(),
  trigger  text not null default 'schedule' check (trigger in ('schedule', 'staff')),
  removed  jsonb not null
);
alter table public.retention_runs enable row level security;
revoke all on public.retention_runs from anon, authenticated;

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
  delete from audit_log where created_at < now() - interval '2 years';
  get diagnostics n = row_count; out := out || jsonb_build_object('audit_log', n);
  delete from retention_runs where ran_at < now() - interval '1 year';

  insert into retention_runs (trigger, removed) values (case when p_trigger = 'staff' then 'staff' else 'schedule' end, out);
  return out;
end $$;
revoke all on function public.run_retention(text) from public, anon, authenticated;

-- Staff: when the clean-up last ran and what it removed; and a "Run now" button.
create or replace function public.admin_retention_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r record;
  sched boolean := false;
begin
  if not public.is_staff() then raise exception 'STAFF_ONLY'; end if;
  if to_regclass('cron.job') is not null then
    execute 'select exists (select 1 from cron.job where jobname = ''unmute-retention'' and active)' into sched;
  end if;
  select ran_at, trigger, removed into r from retention_runs order by ran_at desc, id desc limit 1;
  return jsonb_build_object('last_run', r.ran_at, 'last_trigger', r.trigger, 'removed', r.removed,
    'runs_30d', (select count(*) from retention_runs where ran_at > now() - interval '30 days'),
    'scheduled', sched);
end $$;

create or replace function public.admin_run_retention()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  insert into audit_log (actor_id, action, target, reason) values (auth.uid(), 'retention:run', 'all', null);
  return public.run_retention('staff');
end $$;
revoke all on function public.admin_retention_status(), public.admin_run_retention() from public, anon;
grant execute on function public.admin_retention_status(), public.admin_run_retention() to authenticated;

-- Crash reports are now cleared by the daily clean-up too (log_client_error also trims them).

-- Run every day at 03:15 India time (21:45 UTC), where pg_cron is available (Supabase).
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then return; end if;
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'unmute-retention';
  perform cron.schedule('unmute-retention', '45 21 * * *', 'select public.run_retention(''schedule'')');
end $$;

-- The Privacy notice's "How long we keep it" now lists this schedule: version 1.1.
update public.app_settings set value = value || '{"privacy": "1.1"}'::jsonb where key = 'policy_versions';
