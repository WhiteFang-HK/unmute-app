// S2 admin dashboard: members, roles, status guard rails, groups, professionals, audit log, metrics.
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; grant usage on schema public, auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;`);
for (const f of process.argv.slice(2)) await db.exec(fs.readFileSync(f,'utf8'));
await db.exec(`update app_settings set value='{"enabled":false,"new_member_hours":24}' where key='post_review'`);
const U=i=>`00000000-0000-0000-0000-00000000000${i}`;
for (const i of [1,2,3,5,6]) await db.query(`insert into auth.users values ($1,$2)`,[U(i),i+'@x']);
await db.exec(`update profiles set role='admin' where id='${U(6)}'; update profiles set role='moderator' where id='${U(5)}'`);
async function as(i,sql,p=[]){await db.exec(`reset role; select set_config('request.jwt.claim.sub','${U(i)}',false); set role authenticated;`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}}
let pass=0,fail=0; const ok=(l,c)=>c?pass++:(fail++,console.log('FAIL',l));
const err=async(l,f,code)=>{try{await f();fail++;console.log('FAIL (no error)',l)}catch(e){ if(code && !String(e.message).includes(code)){fail++;console.log('FAIL (wrong error)',l,e.message)} else pass++; }};
for (const [i,n] of [[1,'Asha_One'],[2,'Ravi_Two'],[3,'Meera_Three'],[5,'Mod_Five'],[6,'Admin_Six']]) { await as(i,`select complete_basics($1,'1985-01-01','prefer_not','Pune','en')`,[n]); await as(i,`select set_stage('divorced')`); await as(i,`select set_interests(array[1,2,3]::smallint[])`); await as(i,`select finish_onboarding(true,true,true)`); }

// ---------- dashboard access (AC1: only admin and moderator)
await err('member cannot list members', ()=>as(1,`select * from admin_members()`),'STAFF_ONLY');
await err('member cannot read metrics', ()=>as(1,`select admin_metrics()`),'STAFF_ONLY');
await err('member cannot read audit log', ()=>as(1,`select * from admin_audit_log()`),'STAFF_ONLY');
await err('member cannot list groups overview', ()=>as(1,`select * from admin_groups()`),'STAFF_ONLY');
ok('moderator can list members', (await as(5,`select * from admin_members()`)).rows.length===5);

// ---------- members: search, suspend, reinstate, roles (AC2, AC3)
let r=await as(6,`select display_name, total from admin_members('ravi')`); ok('search by name', r.rows.length===1 && r.rows[0].display_name==='Ravi_Two' && r.rows[0].total===1);
r=await as(6,`select * from admin_members(null,2,0)`); ok('paging', r.rows.length===2 && r.rows[0].total===5);
await err('reason required to suspend', ()=>as(6,`select admin_set_member_status($1,'suspended','  ')`,[U(2)]),'REASON_REQUIRED');
await err('cannot suspend yourself', ()=>as(6,`select admin_set_member_status($1,'suspended','test')`,[U(6)]),'NOT_YOURSELF');
await err('moderator cannot suspend an admin', ()=>as(5,`select admin_set_member_status($1,'suspended','test')`,[U(6)]),'ADMIN_ONLY');
await as(5,`select admin_set_member_status($1,'suspended','spam')`,[U(2)]);
ok('moderator can suspend a member', (await db.query(`select status from profiles where id=$1`,[U(2)])).rows[0].status==='suspended');
await as(6,`select admin_set_member_status($1,'active','appeal accepted')`,[U(2)]);
ok('reinstate', (await db.query(`select status from profiles where id=$1`,[U(2)])).rows[0].status==='active');
await err('moderator cannot change roles', ()=>as(5,`select admin_set_role($1,'moderator','x')`,[U(1)]),'ADMIN_ONLY');
await err('admin cannot change own role', ()=>as(6,`select admin_set_role($1,'member','x')`,[U(6)]),'NOT_YOURSELF');
await err('bad role refused', ()=>as(6,`select admin_set_role($1,'owner','x')`,[U(1)]),'BAD_ROLE');
await err('role change needs a reason', ()=>as(6,`select admin_set_role($1,'moderator','')`,[U(1)]),'REASON_REQUIRED');
await as(6,`select admin_set_role($1,'moderator','helps with groups')`,[U(1)]);
ok('admin sets role', (await db.query(`select role from profiles where id=$1`,[U(1)])).rows[0].role==='moderator');
await err('members cannot set their own role directly', ()=>as(2,`update profiles set role='admin' where id=$1`,[U(2)]));
ok('role unchanged after direct attempt', (await db.query(`select role from profiles where id=$1`,[U(2)])).rows[0].role==='member');

// ---------- groups overview
r=await as(5,`select * from admin_groups()`); ok('groups overview lists every group', r.rows.length===(await db.query(`select count(*)::int c from groups`)).rows[0].c);
ok('groups overview has counts', r.rows.every(g=>typeof g.members==='number' && typeof g.posts_7d==='number'));

// ---------- professionals (US-M15-03)
await err('moderator cannot edit professionals', ()=>as(5,`select admin_save_professional(null,'Adv. Test','advocate','Pune',array['English'],array['Custody'],null,null,false,true,true,'x')`),'ADMIN_ONLY');
const P=(await as(6,`select admin_save_professional(null,'Adv. New','advocate','Pune',array['English','Marathi'],array['Custody'],'₹1500 / 45 min','Bio',false,false,true,'onboarding new advocate') id`)).rows[0].id;
ok('unverified professional hidden from members', (await as(2,`select count(*)::int c from professionals where id=$1`,[P])).rows[0].c===0);
await as(6,`select admin_save_professional($1,'Adv. New','advocate','Pune',array['English','Marathi'],array['Custody'],'₹1500 / 45 min','Bio',false,true,true,'documents checked')`,[P]);
ok('verified professional visible to members', (await as(2,`select count(*)::int c from professionals where id=$1`,[P])).rows[0].c===1);
await as(6,`select admin_save_professional($1,'Adv. New','advocate','Pune',array['English'],array['Custody'],null,null,false,true,false,'left the panel')`,[P]);
ok('deactivated professional disappears for members', (await as(2,`select count(*)::int c from professionals where id=$1`,[P])).rows[0].c===0);
ok('staff still see deactivated professional', (await as(6,`select active from professionals where id=$1`,[P])).rows[0].active===false);
await err('name required', ()=>as(6,`select admin_save_professional($1,' ','advocate',null,null,null,null,null,false,true,true,'x')`,[P]),'NAME_REQUIRED');
await err('bad kind refused', ()=>as(6,`select admin_save_professional(null,'X','astrologer',null,null,null,null,null,false,true,true,'x')`));
await err('members cannot insert professionals directly', ()=>as(2,`insert into professionals (name, kind, verified) values ('Fake','advocate',true)`));

// ---------- audit log (AC3: logged)
r=await as(5,`select actor_name, action, reason from admin_audit_log(50)`);
const acts=r.rows.map(x=>x.action);
ok('suspend logged', acts.includes('member_status:suspended'));
ok('role change logged', acts.includes('role:member->moderator'));
ok('professional add/edit logged', acts.includes('professional:add') && acts.includes('professional:edit'));
ok('audit shows names, newest first', r.rows[0].actor_name==='Admin_Six' && r.rows[0].action==='professional:edit');
const firstId=(await as(6,`select id from admin_audit_log(1)`)).rows[0].id;
ok('audit paging', (await as(6,`select count(*)::int c from admin_audit_log(100,$1)`,[firstId])).rows[0].c===acts.length-1);

// ---------- metrics (US-M20-01)
await as(2,`select touch_last_seen()`); await as(3,`select touch_last_seen()`);
await as(2,`select send_friend_request($1,null)`,[U(3)]);
const rq=(await as(3,`select id from my_incoming_requests()`)).rows[0].id; await as(3,`select respond_friend_request($1,true)`,[rq]);
await as(1,`select send_friend_request($1,null)`,[U(3)]);
const rq2=(await as(3,`select id from my_incoming_requests()`)).rows[0].id; await as(3,`select respond_friend_request($1,false)`,[rq2]);
await db.query(`update profiles set created_at=now()-interval '45 days', last_seen_at=date_trunc('hour',now()) where id=$1`,[U(2)]);
await db.query(`update profiles set created_at=now()-interval '45 days', last_seen_at=now()-interval '40 days' where id=$1`,[U(3)]);
const m=(await as(6,`select admin_metrics() m`)).rows[0].m;
ok('members counted', m.members===5);
ok('onboarding rate', m.onboarding_rate===100);
ok('weekly actives', m.weekly_actives===1);
ok('friend acceptance rate', m.friend_acceptance_rate===50 && m.friend_requests===2);
ok('30-day retention', m.retention_30d_cohort===2 && m.retention_30d_rate===50);
ok('open reports counted', typeof m.open_reports==='number');
const keys=Object.keys(m).join(' ');
ok('metrics hold counts only: no text, notes or stages', !/body|message|note|stage|name|email/.test(keys) && Object.values(m).every(v=>v===null || typeof v==='number' || /^\d{4}-/.test(String(v))));
r=await db.query(`select last_seen_at from profiles where id=$1`,[U(2)]); ok('last seen rounded to the hour', new Date(r.rows[0].last_seen_at).getUTCMinutes()===0);
await err('members cannot set last_seen directly', ()=>as(2,`update profiles set last_seen_at=now() where id=$1`,[U(2)]));

// ---------- one-time first-admin switch (0012)
await db.query(`insert into auth.users values ($1,'7@x')`,[U(7)]);
ok('switch off by default: new account is a member', (await db.query(`select role from profiles where id=$1`,[U(7)])).rows[0].role==='member');
await db.exec(`update app_settings set value='{"enabled":true}' where key='bootstrap_admin'`);
await db.query(`insert into auth.users values ($1,'8@x')`,[U(8)]);
ok('switch on but an admin exists: stays member', (await db.query(`select role from profiles where id=$1`,[U(8)])).rows[0].role==='member');
await db.exec(`update profiles set role='member' where role='admin'`);
await db.query(`insert into auth.users values ($1,'9@x')`,[U(9)]);
ok('first account with no admin becomes admin', (await db.query(`select role from profiles where id=$1`,[U(9)])).rows[0].role==='admin');
ok('switch turns itself off', (await db.query(`select value->>'enabled' e from app_settings where key='bootstrap_admin'`)).rows[0].e==='false');
await db.exec(`update profiles set role='member' where role='admin'`);
await db.query(`insert into auth.users values ('00000000-0000-0000-0000-000000000010','10@x')`);
ok('only one account is promoted', (await db.query(`select role from profiles where id='00000000-0000-0000-0000-000000000010'`)).rows[0].role==='member');
ok('promotion is audited', (await db.query(`select count(*)::int c from audit_log where action='role:bootstrap_admin'`)).rows[0].c===1);
await err('members cannot turn the switch on', ()=>as(1,`update app_settings set value='{"enabled":true}' where key='bootstrap_admin'`).then(x=>{ if(x.affectedRows===0) throw new Error('no rows'); }));
console.log(`${pass} passed, ${fail} failed`);
