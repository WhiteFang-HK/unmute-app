-- UNMUTE 0010: a friend, dating or CARE chat is removed once nobody is left in it
-- (both people deleted their accounts). Group chats belong to their group and stay.
create or replace function public.trg_drop_empty_chat() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from conversations c
   where c.id = old.conversation_id
     and c.kind <> 'group'
     and not exists (select 1 from conversation_members m where m.conversation_id = c.id);
  return null;
end;
$$;
drop trigger if exists drop_empty_chat on public.conversation_members;
create trigger drop_empty_chat after delete on public.conversation_members
  for each row execute function public.trg_drop_empty_chat();
revoke execute on function public.trg_drop_empty_chat() from public, anon, authenticated;

-- One-time tidy-up of chats already left empty.
delete from public.conversations c
 where c.kind <> 'group'
   and not exists (select 1 from public.conversation_members m where m.conversation_id = c.id);
