// Privacy sprint (0018): the daily clean-up removes only what the retention schedule says.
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
const U=i=>`00000000-0000-0000-0000-00000000000${i}`;
for (const i of [1,2,3,4]) await db.query(`insert into auth.users values ($1,$2)`,[U(i),i+'@x']);
await db.exec(`update profiles set role='admin' where id='${U(3)}'`);
async function as(i,sql,p=[]){await db.exec(`reset role; select set_config('request.jwt.claim.sub','${U(i)}',false); set role authenticated;`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}}
let pass=0,fail=0; const ok=(l,c)=>c?pass++:(fail++,console.log('FAIL',l));
const err=async(l,f)=>{try{await f();fail++;console.log('FAIL (no error)',l)}catch(e){pass++}};
const q=async s=>(await db.query(s)).rows;
for (const [i,n] of [[1,'Asha_M'],[2,'Ravi_K'],[3,'Admin_Three']]) { await as(i,`select complete_basics($1,'1985-01-01','woman','Pune','en')`,[n]); await as(i,`select set_stage('divorced')`); await as(i,`select finish_onboarding(true,true,true)`); }
const qp=async (s,p=[])=>(await db.query(s,p)).rows;
await db.exec(`reset role`);
await db.exec(`update profiles set role='admin' where id='${U(3)}'`);
ok('migrations raised the Privacy notice past 1.0', (await q(`select value->>'privacy' p from app_settings where key='policy_versions'`))[0].p >= '1.1');
const ago=d=>`now() - interval '${d} days'`;
await db.exec(`delete from notifications`);
await db.exec(`insert into notifications (user_id,kind,category,title,created_at,read_at) values
 ('${U(1)}','message','messages','read old',${ago(91)},now()), ('${U(1)}','message','messages','read new',${ago(80)},now()),
 ('${U(1)}','message','messages','unread old',${ago(181)},null), ('${U(1)}','message','messages','unread mid',${ago(120)},null)`);
await db.exec(`insert into push_tokens (token,user_id,platform,updated_at) values ('t-old','${U(1)}','ios',${ago(181)}),('t-new','${U(2)}','android',${ago(10)})`);
await db.exec(`insert into client_errors (user_id,message,created_at) values ('${U(1)}','old',${ago(31)}),('${U(1)}','new',${ago(2)})`);
await db.exec(`insert into mood_checkins (user_id,mood,created_at) values ('${U(1)}',2,${ago(366)}),('${U(1)}',4,${ago(300)})`);
await db.exec(`insert into support_requests (user_id,topic,message,status,created_at) values ('${U(1)}','bug','closed old','closed',${ago(366)}),('${U(1)}','bug','open old','open',${ago(500)}),('${U(1)}','bug','closed new','closed',${ago(30)})`);
await db.exec(`insert into appeals (user_id,message,status,created_at,decided_at) values ('${U(1)}','please review this decided old','rejected',${ago(400)},${ago(370)}),('${U(1)}','please review this still open','open',${ago(400)},null)`);
await db.exec(`insert into reports (reporter_id,reported_user_id,reason,details,message_body,status,created_at) values
 ('${U(1)}','${U(2)}','other','closed 200d','msg A','dismissed',${ago(200)}),
 ('${U(1)}','${U(2)}','other','open 200d','msg B','new',${ago(200)}),
 ('${U(1)}','${U(2)}','other','closed 3y','msg C','actioned',${ago(800)}),
 ('${U(1)}','${U(2)}','other','closed 30d','msg D','actioned',${ago(30)})`);
await db.exec(`insert into audit_log (actor_id,action,target,created_at) values (null,'old:thing','x',${ago(800)}),(null,'new:thing','y',${ago(10)})`);

const out=(await qp(`select run_retention() r`))[0].r;
const has=async(t,w)=>(await q(`select count(*)::int c from ${t} where ${w}`))[0].c;
ok('read notifications over 90 days removed, newer kept', await has('notifications',"title='read old'")===0 && await has('notifications',"title='read new'")===1);
ok('unread notifications over 180 days removed, 120-day kept', await has('notifications',"title='unread old'")===0 && await has('notifications',"title='unread mid'")===1);
ok('stale notification tokens removed', await has('push_tokens',"token='t-old'")===0 && await has('push_tokens',"token='t-new'")===1);
ok('crash reports over 30 days removed', await has('client_errors',"message='old'")===0 && await has('client_errors',"message='new'")===1);
ok('mood check-ins over 1 year removed', await has('mood_checkins','mood=2')===0 && await has('mood_checkins','mood=4')===1);
ok('closed support requests over 1 year removed; open and recent kept', await has('support_requests',"message='closed old'")===0 && await has('support_requests',"message='open old'")===1 && await has('support_requests',"message='closed new'")===1);
ok('decided appeals removed after a year; open kept', await has('appeals',"status='rejected'")===0 && await has('appeals',"status='open'")===1);
ok('closed report over 180 days: details and message cleared, report kept', await has('reports',"status='dismissed' and details is null and message_body is null")===1);
ok('open report keeps its details', await has('reports',"details='open 200d'")===1);
ok('closed reports over 2 years removed', await has('reports',"status='actioned' and created_at < now() - interval '2 years'")===0);
ok('recent closed report untouched', await has('reports',"details='closed 30d'")===1);
ok('audit log over 2 years removed', await has('audit_log',"action='old:thing'")===0 && await has('audit_log',"action='new:thing'")===1);
ok('run returns counts', out.notifications_read===1 && out.notifications_unread===1 && out.reports===1 && out.report_details_cleared>=1);
ok('run recorded', await has('retention_runs',"trigger='schedule'")===1);
const again=(await qp(`select run_retention() r`))[0].r;
ok('second run removes nothing more', Object.values(again).every(v=>v===0));
await err('members cannot run the clean-up', ()=>as(1,`select run_retention()`));
await err('members cannot run it through the staff button', ()=>as(1,`select admin_run_retention()`),'ADMIN_ONLY');
await err('members cannot see status', ()=>as(1,`select admin_retention_status()`),'STAFF_ONLY');
const st=(await as(3,`select admin_retention_status() s`)).rows[0].s;
ok('staff see last run', st.last_run && st.runs_30d===2 && st.scheduled===false);
await as(3,`select admin_run_retention()`);
ok('staff run logged in audit and runs', await has('audit_log',"action='retention:run'")===1 && await has('retention_runs',"trigger='staff'")===1);
await err('members cannot read run history', ()=>as(1,`select * from retention_runs`));
ok('new functions pin search_path', (await q(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('run_retention','admin_retention_status','admin_run_retention') and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).length===0);
console.log(`retention: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
