-- UNMUTE 0012: one-time "first admin" switch for a fresh or reset project.
-- When enabled, the next account created becomes admin, then the switch turns itself off.
-- It never fires while an admin exists. Off by default; staff enable it by hand in the SQL editor:
--   update app_settings set value = '{"enabled": true}' where key = 'bootstrap_admin';
insert into public.app_settings (key, value) values ('bootstrap_admin', '{"enabled": false}')
on conflict (key) do nothing;

create or replace function public.trg_bootstrap_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce((select (value ->> 'enabled')::boolean from app_settings where key = 'bootstrap_admin'), false)
     and not exists (select 1 from profiles where role = 'admin') then
    new.role := 'admin';
    update app_settings set value = '{"enabled": false}' where key = 'bootstrap_admin';
    insert into audit_log (actor_id, action, target, reason)
      values (null, 'role:bootstrap_admin', new.id::text, 'First account after the switch was turned on');
  end if;
  return new;
end;
$$;
drop trigger if exists bootstrap_admin on public.profiles;
create trigger bootstrap_admin before insert on public.profiles
  for each row execute function public.trg_bootstrap_admin();
revoke execute on function public.trg_bootstrap_admin() from public, anon, authenticated;
