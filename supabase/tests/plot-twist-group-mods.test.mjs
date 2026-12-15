import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text, created_at timestamptz default now(), last_sign_in_at timestamptz);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; grant usage on schema public, auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;`);
for (const f of process.argv.slice(2)) await db.exec(fs.readFileSync(f,'utf8'));
await db.exec(`update app_settings set value='{"enabled":false,"new_member_hours":24}' where key='post_review'`);
const U=i=>`00000000-0000-0000-0000-00000000000${i}`;
for (const i of [1,2,3,4,5,6]) await db.query(`insert into auth.users values ($1,$2)`,[U(i),i+'@x']);
await db.exec(`update profiles set role='admin' where id='${U(6)}'`);
async function as(i,sql,p=[]){await db.exec(`reset role; select set_config('request.jwt.claim.sub','${U(i)}',false); set role authenticated;`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}}
let pass=0,fail=0; const ok=(l,c)=>c?pass++:(fail++,console.log('FAIL',l));
const err=async(l,f)=>{try{await f();fail++;console.log('FAIL (no error)',l)}catch(e){pass++}};
const dob=y=>`${y}-01-01`;
const people=[[1,'Asha_One',1985],[2,'Ravi_Two',1982],[3,'Meera_Three',1970],[4,'Kabir_Four',1993],[5,'Neel_Five',1988],[6,'Admin_Six',1980]];
for (const [i,n,y] of people){ await as(i,`select complete_basics($1,$2,'prefer_not','Pune','en')`,[n,dob(y)]); await as(i,`select set_stage('divorced')`); await as(i,`select set_interests(array[1,2,3]::smallint[])`); await as(i,`select finish_onboarding(true,true,true)`); }
// ── Plot Twist
let r=await as(1,`select * from current_plot_twist()`); ok('prompt this week', r.rows.length===1 && r.rows[0].title.length>3 && r.rows[0].done_by_me===false && r.rows[0].done_count===0);
await as(1,`select set_plot_twist_done(true)`); await as(1,`select set_plot_twist_done(true)`);
await as(2,`select set_plot_twist_done(true)`);
r=await as(1,`select * from current_plot_twist()`); ok('done + count', r.rows[0].done_by_me===true && r.rows[0].done_count===2);
r=await as(3,`select * from current_plot_twist()`); ok('others see count only', r.rows[0].done_by_me===false && r.rows[0].done_count===2);
await as(1,`select set_plot_twist_done(false)`);
r=await as(1,`select * from current_plot_twist()`); ok('undo', r.rows[0].done_by_me===false && r.rows[0].done_count===1);
await err('cannot read who did it', ()=>as(3,`select * from plot_twist_done`));
await err('cannot read prompt table directly', ()=>as(3,`select * from plot_twists`));
await db.query(`insert into plot_twists (week_start, title) values (this_week_start(), 'Scheduled one for this week')`);
r=await as(1,`select title from current_plot_twist()`); ok('scheduled prompt wins', r.rows[0].title==='Scheduled one for this week');
await as(2,`select set_plot_twist_done(false)`); await as(2,`select set_plot_twist_done(true)`);
r=await as(2,`select export_my_data() d`); ok('export has plot twists', r.rows[0].d.community.plot_twists_done.length===1 && r.rows[0].d.community.plot_twists_done[0].prompt==='Scheduled one for this week');
r=await db.query(`select (select count(*) from plot_twists where week_start is null) n`); ok('library seeded', Number(r.rows[0].n)===10);
// ── Group moderators: restricted group "Women of UNMUTE"-like; use any restricted group
const g=(await db.query(`select id from groups where access='restricted' order by name limit 1`)).rows[0].id;
const g2=(await db.query(`select id from groups where access='open' order by name limit 1`)).rows[0].id;
for (const i of [1,2]) { await as(i,`select join_group($1)`,[g]); await as(6,`select admin_review_group_member($1,$2,true)`,[g,U(i)]); }
await as(3,`select join_group($1)`,[g]);   // pending
await err('member cannot make mods', ()=>as(2,`select admin_set_group_moderator($1,$2,true)`,[g,U(1)]));
await err('cannot mod a non-member', ()=>as(6,`select admin_set_group_moderator($1,$2,true)`,[g,U(5)]));
await as(6,`select admin_set_group_moderator($1,$2,true)`,[g,U(1)]);
r=await as(6,`select * from admin_group_members($1)`,[g]); ok('staff sees members + role', r.rows.find(x=>x.display_name==='Asha_One').role==='moderator');
await err('member cannot list members', ()=>as(2,`select * from admin_group_members($1)`,[g]));
r=await as(1,`select * from my_moderated_groups() x`); ok('my moderated groups', r.rows.length===1);
let q=(await as(1,`select group_mod_queue($1) q`,[g])).rows[0].q; ok('queue: pending join', q.joins.length===1 && q.joins[0].display_name==='Meera_Three');
await err('mod cannot see other group queue', ()=>as(1,`select group_mod_queue($1)`,[g2]));
await err('member cannot see queue', ()=>as(2,`select group_mod_queue($1)`,[g]));
await as(1,`select admin_review_group_member($1,$2,true)`,[g,U(3)]);
ok('mod approved join', (await db.query(`select status from group_members where group_id=$1 and user_id=$2`,[g,U(3)])).rows[0].status==='approved');
// pending post with anonymous author (turn review on)
await db.exec(`update app_settings set value='{"enabled":true,"new_member_hours":24}' where key='post_review'`);
await as(2,`insert into posts (group_id, body, is_anonymous) values ($1,'anon pending post',true)`,[g]);
await as(3,`insert into posts (group_id, body, is_anonymous) values ($1,'named pending post',false)`,[g]);
await db.exec(`update app_settings set value='{"enabled":false,"new_member_hours":24}' where key='post_review'`);
q=(await as(1,`select group_mod_queue($1) q`,[g])).rows[0].q;
const anon=q.posts.find(p=>p.body==='anon pending post'); ok('mod does not see anonymous author', anon && anon.author_name===null);
ok('mod sees named author', q.posts.find(p=>p.body==='named pending post').author_name==='Meera_Three');
q=(await as(6,`select group_mod_queue($1) q`,[g])).rows[0].q; ok('staff sees anonymous author', q.posts.find(p=>p.body==='anon pending post').author_name==='Ravi_Two');
await as(1,`select group_moderate_post($1,'published','ok')`,[anon.id]);
ok('mod approved post', (await db.query(`select review_state from posts where id=$1`,[anon.id])).rows[0].review_state==='published');
await err('bad state refused', ()=>as(1,`select group_moderate_post($1,'pending','x')`,[anon.id]));
// a post in another group: mod cannot touch
await as(4,`select join_group($1)`,[g2]); await as(4,`insert into posts (group_id, body) values ($1,'other group post')`,[g2]);
const other=(await db.query(`select id from posts where body='other group post'`)).rows[0].id;
await err('mod cannot moderate other group', ()=>as(1,`select group_moderate_post($1,'hidden','x')`,[other]));
// reports
await as(3,`insert into reports (post_id, reason, details) values ($1,'other','spammy')`,[anon.id]);
await as(3,`insert into reports (post_id, reason, details) values ($1,'threats','scary')`,[anon.id]);
q=(await as(1,`select group_mod_queue($1) q`,[g])).rows[0].q; ok('queue: 2 reports, one serious', q.reports.length===2 && q.reports.filter(x=>x.serious).length===1);
const minor=q.reports.find(x=>!x.serious).id, serious=q.reports.find(x=>x.serious).id;
await err('mod cannot dismiss serious', ()=>as(1,`select group_dismiss_report($1,'x')`,[serious]));
await as(1,`select group_dismiss_report($1,'not a problem')`,[minor]);
await as(1,`select group_moderate_post($1,'hidden','threats reported')`,[anon.id]);
r=await db.query(`select status from reports where id=$1`,[serious]); ok('hidden post report goes to staff', r.rows[0].status==='in_review');
await err('mod cannot suspend', ()=>as(1,`select admin_set_member_status($1,'suspended','x')`,[U(2)]));
r=await db.query(`select count(*)::int c from audit_log where action like 'group_mod:%'`); ok('mod actions audited', r.rows[0].c>=4);
// badge
{ const np=(await db.query(`select id from posts where body='named pending post'`)).rows[0].id; await as(1,`select group_moderate_post($1,'published','ok')`,[np]); }
await as(1,`insert into posts (group_id, body) values ($1,'hello from your mod')`,[g]);
r=await as(2,`select body, author_is_mod from feed($1)`,[g]); ok('mod badge on named post', r.rows.find(x=>x.body==='hello from your mod').author_is_mod===true);
ok('no badge for others', r.rows.find(x=>x.body==='named pending post').author_is_mod===false);
// remove role
await as(6,`select admin_set_group_moderator($1,$2,false)`,[g,U(1)]);
await err('ex-mod loses queue', ()=>as(1,`select group_mod_queue($1)`,[g]));
// suspended mod loses powers
await as(6,`select admin_set_group_moderator($1,$2,true)`,[g,U(2)]);
await as(6,`select admin_set_member_status($1,'suspended','test')`,[U(2)]);
await err('suspended mod loses queue', ()=>as(2,`select group_mod_queue($1)`,[g]));
console.log(`${pass} passed, ${fail} failed`);
