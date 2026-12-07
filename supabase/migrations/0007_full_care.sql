-- 0007 — S5: "Before You Decide" journey (US-M14-03), professional filters and reports (US-M15-02).
-- Safe to run more than once.

-- ── Guides get topics, so the journey can match them ───────────────────────
alter table public.articles add column if not exists topics text[] not null default '{}';
do $$ begin
  alter table public.articles add constraint articles_topics_check
    check (topics <@ array['legal', 'money', 'children', 'wellbeing', 'safety', 'family']);
exception when duplicate_object then null; end $$;

update public.articles set topics = array['legal'] where slug = 'mutual-vs-contested' and topics = '{}';
update public.articles set topics = array['legal', 'money'] where slug = 'before-you-speak-to-a-lawyer' and topics = '{}';
update public.articles set topics = array['children', 'family'] where slug = 'talking-to-children' and topics = '{}';
update public.articles set topics = array['legal'] where slug = 'first-hearing' and topics = '{}';
update public.articles set topics = array['children'] where slug = 'co-parenting-agreements' and topics = '{}';

-- Starter drafts for the new topics (must be reviewed by a professional before launch)
insert into public.articles (slug, title, stage, minutes, body, topics)
select v.slug, v.title, v.stage, v.minutes, v.body, v.topics
from (values
  ('money-and-property-basics', 'Money and property: what to gather first', 'preparing', 5,
   '[Draft for the POC, to be reviewed by an advocate.]' || chr(10) || chr(10) ||
   'Make a simple list of what you own, what you owe, and your regular income and expenses. Keep copies of bank statements and important papers somewhere safe that only you can access.',
   array['money', 'legal']),
  ('looking-after-yourself', 'Looking after yourself when everything feels heavy', 'deciding', 4,
   '[Draft for the POC, to be reviewed by a counsellor.]' || chr(10) || chr(10) ||
   'Sleep, food and a little movement matter more than ever. Tell one person you trust how you are really doing. If you feel low most days, a counsellor can help, and Tele-MANAS (14416) is free and open all day and night.',
   array['wellbeing']),
  ('staying-safe', 'If you don''t feel safe at home', 'deciding', 4,
   '[Draft for the POC, to be reviewed by a domestic-violence specialist.]' || chr(10) || chr(10) ||
   'Your safety comes first. In an emergency call 112. The Women Helpline 181 and the National Commission for Women (14490) can connect you to police, shelters, counselling and legal help. Keep important documents and a phone charger where you can reach them quickly. Joint or couples counselling is not recommended where there is abuse.',
   array['safety']),
  ('telling-family', 'Telling family and friends', 'preparing', 4,
   '[Draft for the POC, to be reviewed by a counsellor.]' || chr(10) || chr(10) ||
   'You decide who to tell, when and how much. Start with the people most likely to support you. It is fine to say "I''m not ready to talk about the details."',
   array['family', 'wellbeing'])
) as v(slug, title, stage, minutes, body, topics)
where not exists (select 1 from public.articles a where a.slug = v.slug);

-- ── Professionals: mark who offers joint/couples counselling ───────────────
-- so it is never suggested when someone says they feel unsafe.
alter table public.professionals add column if not exists offers_couples boolean not null default false;

-- ── Reports about a professional ───────────────────────────────────────────
alter table public.reports add column if not exists professional_id uuid references public.professionals (id) on delete set null;
alter table public.reports drop constraint if exists reports_reason_check;
alter table public.reports add constraint reports_reason_check check (reason in (
  'harassment', 'money', 'sexual', 'fake', 'threats', 'private_info', 'underage', 'other',
  'unprofessional', 'misleading', 'privacy'));
grant insert (reported_user_id, post_id, message_id, professional_id, reason, details) on public.reports to authenticated;
