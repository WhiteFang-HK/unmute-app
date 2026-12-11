-- 0014 Monitoring (S9): US-OPS-01 error reports, US-OPS-03 Health page.
-- Error reports hold no member content: a short message (emails and long
-- numbers removed), the screen, platform, app version and time. Kept 30 days.

create table if not exists public.client_errors (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  user_id     uuid references auth.users (id) on delete set null,
  message     text not null check (char_length(message) <= 500),
  stack       text check (char_length(stack) <= 2000),
  screen      text check (char_length(screen) <= 200),
  platform    text check (platform in ('ios', 'android', 'web')),
  app_version text check (char_length(app_version) <= 40),
  fatal       boolean not null default false
);
alter table public.client_errors enable row level security;
-- No policies: written only by log_client_error, read only by admin_errors / admin_error_counts.
revoke all on public.client_errors from anon, authenticated;
revoke all on sequence public.client_errors_id_seq from anon, authenticated;
create index if not exists client_errors_created_idx on public.client_errors (created_at);
create index if not exists client_errors_user_idx on public.client_errors (user_id, created_at);

-- Remove anything that could identify someone: email addresses and long digit runs (phones, codes).
create or replace function public.scrub_error_text(t text, max_len int)
returns text language sql immutable set search_path = public as $$
  select left(
    regexp_replace(
      regexp_replace(coalesce(t, ''), '[^[:space:]@<>"'']+@[^[:space:]@<>"'']+', '[email]', 'g'),
      '[0-9]{6,}', '[number]', 'g'),
    max_len);
$$;

create or replace function public.log_client_error(
  p_message text, p_stack text default null, p_screen text default null,
  p_platform text default null, p_app_version text default null, p_fatal boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  if coalesce(trim(p_message), '') = '' then return; end if;
  -- 20 reports an hour per person; extra ones are dropped quietly.
  if (select count(*) from client_errors where user_id = uid and created_at > now() - interval '1 hour') >= 20 then
    return;
  end if;
  delete from client_errors where created_at < now() - interval '30 days';
  insert into client_errors (user_id, message, stack, screen, platform, app_version, fatal)
  values (
    uid,
    scrub_error_text(p_message, 500),
    nullif(scrub_error_text(p_stack, 2000), ''),
    nullif(left(regexp_replace(coalesce(p_screen, ''), '[0-9a-f]{8}-[0-9a-f-]{27,}', '[id]', 'gi'), 200), ''),
    case when p_platform in ('ios', 'android', 'web') then p_platform end,
    nullif(left(coalesce(p_app_version, ''), 40), ''),
    coalesce(p_fatal, false));
end $$;

-- US-OPS-03: grouped errors for the Health page.
create or replace function public.admin_errors(p_days int default 7)
returns table (message text, reports int, people int, fatal int, last_seen timestamptz,
               platforms text[], screens text[], sample_stack text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'NOT_ALLOWED'; end if;
  return query
    select e.message,
           count(*)::int,
           count(distinct e.user_id)::int,
           count(*) filter (where e.fatal)::int,
           max(e.created_at),
           array_remove(array_agg(distinct e.platform), null),
           (array_remove(array_agg(distinct e.screen), null))[1:5],
           (array_agg(e.stack order by e.created_at desc))[1]
    from client_errors e
    where e.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 30)))
    group by e.message
    order by max(e.created_at) desc
    limit 100;
end $$;

create or replace function public.admin_error_counts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object(
    'errors_24h', (select count(*) from client_errors where created_at > now() - interval '24 hours'),
    'people_24h', (select count(distinct user_id) from client_errors where created_at > now() - interval '24 hours'),
    'errors_7d',  (select count(*) from client_errors where created_at > now() - interval '7 days'));
end $$;

revoke all on function public.scrub_error_text(text, int) from public, anon, authenticated;
revoke all on function public.log_client_error(text, text, text, text, text, boolean) from public, anon;
revoke all on function public.admin_errors(int) from public, anon;
revoke all on function public.admin_error_counts() from public, anon;
grant execute on function public.log_client_error(text, text, text, text, text, boolean) to authenticated;
grant execute on function public.admin_errors(int) to authenticated;
grant execute on function public.admin_error_counts() to authenticated;
