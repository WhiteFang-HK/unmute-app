// Privacy sprint (0020): privacy requests are logged with a 30-day deadline and answered on time.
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
const q=async (s,p=[])=>(await db.query(s,p)).rows;
for (const [i,n] of [[1,'Asha_M'],[2,'Ravi_K'],[3,'Admin_Three'],[4,'Mod_Four']]) { await as(i,`select complete_basics($1,'1985-01-01','woman','Pune','en')`,[n]); await as(i,`select set_stage('divorced')`); await as(i,`select finish_onboarding(true,true,true)`); }
await db.exec(`reset role; update profiles set role='admin' where id='${U(3)}'; update profiles set role='moderator' where id='${U(4)}';`);
ok('Privacy notice is at 1.3', (await q(`select value->>'privacy' p from app_settings where key='policy_versions'`))[0].p==='1.3');

// A member asks in the app.
const rid=(await as(1,`select submit_privacy_request('correction','My city is wrong, please fix') id`)).rows[0].id;
const r1=(await q(`select * from privacy_requests where id=$1`,[rid]))[0];
ok('request saved with email, channel app, status open', r1.email==='1@x' && r1.channel==='app' && r1.status==='open' && r1.user_id===U(1));
ok('deadline is 30 days after receipt', Math.round((new Date(r1.due_at)-new Date(r1.created_at))/86400000)===30);
await err('unknown kind refused', ()=>as(1,`select submit_privacy_request('hack','x')`));
await err('signed out cannot submit', async()=>{await db.exec(`reset role; set role anon`); try{await db.query(`select submit_privacy_request('access','x')`)}finally{await db.exec('reset role')}});
for (let i=0;i<4;i++) await as(2,`select submit_privacy_request('access','copy please')`);
await as(2,`select submit_privacy_request('access','fifth')`);
await err('more than 5 a day refused', ()=>as(2,`select submit_privacy_request('access','sixth')`),'RATE_LIMITED');
const mine=(await as(1,`select * from my_privacy_requests()`)).rows;
ok('member sees only their own requests', mine.length===1 && mine[0].kind==='correction');
await err('members cannot read the table', ()=>as(1,`select * from privacy_requests`));
await err('members cannot list everyone\'s', ()=>as(1,`select * from admin_privacy_requests()`),'STAFF_ONLY');
await err('members cannot update', ()=>as(1,`select admin_update_privacy_request('${rid}','done','ok')`),'STAFF_ONLY');

// Staff log one that came by email 25 days ago, for a known member and for a stranger.
const eid=(await as(4,`select admin_log_privacy_request('2@X','deletion','Please delete me','email', (current_date - 25)) id`)).rows[0].id;
const e=(await q(`select * from privacy_requests where id=$1`,[eid]))[0];
ok('email request linked to the member by address', e.user_id===U(2) && e.channel==='email' && e.email==='2@x');
ok('its deadline counts from when it was received', Math.round((new Date(e.due_at)-Date.now())/86400000)===5);
await as(4,`select admin_log_privacy_request('stranger@example.com','complaint','Not a member','email', (current_date - 40))`);
await err('far-future or very old dates refused', ()=>as(4,`select admin_log_privacy_request('a@b.c','access','x','email', (current_date + 5))`),'BAD_DATE');
const counts=(await as(3,`select admin_privacy_request_counts() c`)).rows[0].c;
ok('counts: open, due within 7 days, overdue', counts.open===8 && counts.due_7d===2 && counts.overdue===1);
const list=(await as(4,`select * from admin_privacy_requests()`)).rows;
ok('staff list puts the soonest deadline first', list[0].email==='stranger@example.com' && list[0].days_left<0 && list[1].id===eid);
ok('staff see the member name', list.find(r=>r.id===rid).member_name==='Asha_M');

// Answering.
await err('refusing needs a reason', ()=>as(4,`select admin_update_privacy_request('${rid}','refused','  ')`),'REASON_REQUIRED');
await as(4,`select admin_update_privacy_request('${rid}','in_progress',null)`);
ok('in progress, not closed, no notification yet', (await q(`select status, closed_at from privacy_requests where id=$1`,[rid]))[0].status==='in_progress' && (await q(`select count(*)::int c from notifications where kind='privacy_request'`))[0].c===0);
await as(4,`select admin_update_privacy_request('${rid}','done','Fixed: your city is now Mumbai.')`);
const done=(await q(`select * from privacy_requests where id=$1`,[rid]))[0];
ok('done: closed time, reply and handler saved', done.closed_at && done.response_note.startsWith('Fixed') && done.handled_by===U(4));
ok('member notified, without the reply text in the notification', (await q(`select title, body, link from notifications where user_id=$1 and kind='privacy_request'`,[U(1)])).every(n=>n.title==='Your privacy request is complete' && !n.body.includes('Mumbai') && n.link==='/privacy-requests'));
ok('member reads the reply in the app', (await as(1,`select response_note from my_privacy_requests()`)).rows[0].response_note==='Fixed: your city is now Mumbai.');
ok('every staff action is in the audit log', (await q(`select count(*)::int c from audit_log where action like 'privacy:%'`))[0].c===4);
const exp=(await as(1,`select export_my_data() d`)).rows[0].d;
ok('data download includes my privacy requests', exp.privacy_requests.length===1 && exp.privacy_requests[0].our_reply.includes('Mumbai') && exp.about_this_file.format_version===2);
await err('the inner export function is not callable', ()=>as(1,`select export_my_data_base()`));

// Deleting the account keeps the request (as proof) but not the link to the account.
await db.query(`delete from auth.users where id=$1`,[U(2)]);
ok('after deletion the deletion request stays, unlinked', (await q(`select user_id from privacy_requests where id=$1`,[eid]))[0].user_id===null);
// Retention: closed requests go after 2 years, open ones never.
await db.exec(`update privacy_requests set closed_at = now() - interval '25 months', created_at = now() - interval '26 months', status='done' where id='${rid}'`);
await db.exec(`update privacy_requests set created_at = now() - interval '30 months' where id='${eid}'`);
const out=(await q(`select run_retention() r`))[0].r;
ok('clean-up removes closed requests after 2 years, keeps open ones', out.privacy_requests===1 && (await q(`select count(*)::int c from privacy_requests where id=$1`,[eid]))[0].c===1);
ok('new functions pin search_path', (await q(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('submit_privacy_request','my_privacy_requests','admin_privacy_requests','admin_privacy_request_counts','admin_log_privacy_request','admin_update_privacy_request','export_my_data') and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).length===0);
console.log(`privacy-requests: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
