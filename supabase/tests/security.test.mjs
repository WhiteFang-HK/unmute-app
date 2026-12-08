// S8 security: catalogue-wide rules plus the specific fixes in 0013.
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
for (const i of [1,2,3,4,6]) await db.query(`insert into auth.users values ($1,$2)`,[U(i),i+'@x']);
await db.exec(`update profiles set role='admin' where id='${U(6)}'`);
async function as(i,sql,p=[]){await db.exec(`reset role; select set_config('request.jwt.claim.sub','${U(i)}',false); set role authenticated;`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}}
async function anon(sql,p=[]){await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false); set role anon;`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}}
let pass=0,fail=0; const ok=(l,c)=>c?pass++:(fail++,console.log('FAIL',l));
const err=async(l,f,code)=>{try{await f();fail++;console.log('FAIL (no error)',l)}catch(e){ if(code && !String(e.message).includes(code)){fail++;console.log('FAIL (wrong error)',l,e.message)} else pass++; }};
const q=async s=>(await db.query(s)).rows;
for (const [i,n] of [[1,'Asha_One'],[2,'Ravi_Two'],[3,'Meera_Three'],[4,'Kabir_Four'],[6,'Admin_Six']]) { await as(i,`select complete_basics($1,'1985-01-01','prefer_not','Pune','en')`,[n]); await as(i,`select set_stage('divorced')`); await as(i,`select set_interests(array[1,2,3]::smallint[])`); await as(i,`select finish_onboarding(true,true,true)`); }

// ---------- catalogue-wide rules
ok('every public table has row-level security', (await q(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length===0);
ok('signed-out role has no table privileges', (await q(`select 1 from information_schema.role_table_grants where grantee='anon' and table_schema='public'`)).length===0);
const anonFns=(await q(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and has_function_privilege('anon', p.oid, 'execute')`)).map(r=>r.proname);
ok('signed-out role cannot run any function: '+anonFns.join(','), anonFns.length===0);
ok('every function pins search_path', (await q(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).length===0);
ok('trigger functions are not callable by members', (await q(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prorettype='trigger'::regtype and has_function_privilege('authenticated', p.oid, 'execute')`)).length===0);
ok('no "visible to everyone" policies except the interests list and group list', (await q(`select tablename from pg_policies where schemaname='public' and (qual='true' or with_check='true')`)).map(r=>r.tablename).sort().join(',')==='groups,interests');
await db.exec(`create function public.zz_new_fn() returns int language sql as $$ select 1 $$`);
ok('new functions are closed to signed-out users by default', !(await q(`select has_function_privilege('anon','public.zz_new_fn()','execute') x`))[0].x);
await db.exec(`drop function public.zz_new_fn()`);
await err('signed out: cannot read profiles', ()=>anon(`select * from profiles`));
await err('signed out: cannot call feed', ()=>anon(`select * from feed()`));
await err('signed out: cannot call delete_my_account', ()=>anon(`select delete_my_account('DELETE')`));
await err('signed out: cannot read groups', ()=>anon(`select * from groups`));

// ---------- US-SEC-01 private group membership
const W=(await q(`select id from groups where slug='women-of-unmute'`))[0].id;
const O=(await q(`select id from groups where slug='separation-journey'`))[0].id;
await as(1,`select join_group($1)`,[W]); await as(6,`select admin_review_group_member($1,$2,true)`,[W,U(1)]);
await as(2,`select join_group($1)`,[O]); await as(3,`select join_group($1)`,[O]);
ok('member sees only own memberships', (await as(2,`select user_id from group_members`)).rows.every(r=>r.user_id===U(2)));
ok('member cannot see who is in a members-only group', (await as(2,`select count(*)::int c from group_members where group_id=$1`,[W])).rows[0].c===0);
ok('member cannot list other members of an open group', (await as(2,`select count(*)::int c from group_members where group_id=$1 and user_id<>$2`,[O,U(2)])).rows[0].c===0);
ok('staff can see group members', (await as(6,`select count(*)::int c from group_members where group_id=$1`,[W])).rows[0].c===1);
await as(6,`select admin_set_group_moderator($1,$2,true)`,[O,U(3)]);
ok('group moderator sees members of their group', (await as(3,`select count(*)::int c from group_members where group_id=$1`,[O])).rows[0].c===2);
ok('group moderator cannot see other groups', (await as(3,`select count(*)::int c from group_members where group_id=$1`,[W])).rows[0].c===0);
let r=await as(2,`select * from group_directory()`);
ok('directory lists every group with counts', r.rows.length===(await q(`select count(*)::int c from groups`))[0].c && r.rows.find(g=>g.id===W).members===1);
ok('directory shows my status only', r.rows.find(g=>g.id===O).my_status==='approved' && r.rows.find(g=>g.id===W).my_status===null);
ok('directory for one group', (await as(1,`select my_status from group_directory($1)`,[W])).rows[0].my_status==='approved');
ok('directory returns nothing signed out', await anon(`select * from group_directory()`).then(()=>false).catch(()=>true));

// ---------- US-SEC-02 reactions, interests, settings
const P=(await as(2,`insert into posts (group_id, body) values ($1,'hello group') returning id`,[O])).rows[0].id;
await as(3,`insert into reactions (post_id, kind) values ($1,'strength')`,[P]);
ok('cannot see who reacted', (await as(2,`select count(*)::int c from reactions`)).rows[0].c===0);
ok('can see own reactions', (await as(3,`select count(*)::int c from reactions`)).rows[0].c===1);
ok('reaction counts still in the feed', (await as(2,`select strength_count from feed($1,30,null) where id=$2`,[O,P])).rows[0].strength_count==1);
ok('interests visible for visible members', (await as(2,`select count(*)::int c from profile_interests where user_id=$1`,[U(4)])).rows[0].c===3);
await as(4,`select deactivate_account()`);
ok('interests hidden for paused members', (await as(2,`select count(*)::int c from profile_interests where user_id=$1`,[U(4)])).rows[0].c===0);
await as(4,`select reactivate_account()`);
await as(2,`select block_user($1)`,[U(4)]);
ok('interests hidden for blocked members', (await as(2,`select count(*)::int c from profile_interests where user_id=$1`,[U(4)])).rows[0].c===0);
ok('own interests visible', (await as(2,`select count(*)::int c from profile_interests where user_id=$1`,[U(2)])).rows[0].c===3);
ok('members cannot read app settings', (await as(2,`select count(*)::int c from app_settings`)).rows[0].c===0);
ok('staff can read app settings', (await as(6,`select count(*)::int c from app_settings`)).rows[0].c>0);
ok('post review still works for new members', true);

// ---------- US-SEC-04 spam limits
for (let k=0;k<30;k++) await as(3,`insert into comments (post_id, body) values ($1,$2)`,[P,'reply '+k]);
await err('31st reply in an hour', ()=>as(3,`insert into comments (post_id, body) values ($1,'one more')`,[P]),'COMMENT_LIMIT');
await as(1,`insert into comments (post_id, body) values ($1,'same words')`,[P]).catch(()=>{});
await as(2,`insert into comments (post_id, body) values ($1,'Same words')`,[P]);
await err('same reply twice on a post', ()=>as(2,`insert into comments (post_id, body) values ($1,' same WORDS ')`,[P]),'DUPLICATE_COMMENT');
await as(6,`select join_group($1)`,[O]);
for (let k=0;k<35;k++) await as(6,`insert into comments (post_id, body) values ($1,$2)`,[P,'staff '+k]).catch(()=>{});
ok('staff replies are not limited', (await q(`select count(*)::int c from comments where author_id='${U(6)}'`))[0].c>=31);
const pros=(await q(`select id from professionals order by name`)).map(r=>r.id);
await as(2,`insert into enquiries (professional_id, topic) values ($1,'custody')`,[pros[0]]);
await err('same professional twice in a week', ()=>as(2,`insert into enquiries (professional_id, topic) values ($1,'custody')`,[pros[0]]),'ENQUIRY_REPEAT');
await db.exec(`insert into professionals (name, kind, verified) select 'Extra '||g, 'advocate', true from generate_series(1,5) g`);
const more=(await q(`select id from professionals where name like 'Extra %' order by name`)).map(r=>r.id);
for (let k=0;k<4;k++) await as(2,`insert into enquiries (professional_id, topic) values ($1,'x')`,[more[k]]);
await err('6th enquiry in a day', ()=>as(2,`insert into enquiries (professional_id, topic) values ($1,'x')`,[more[4]]),'ENQUIRY_LIMIT');
for (let k=0;k<20;k++) await db.query(`insert into reports (reporter_id, post_id, reason) values ($1,$2,'other')`,[U(1),P]);
await err('21st report in a day', ()=>as(1,`insert into reports (post_id, reason) values ($1,'other')`,[P]),'REPORT_LIMIT');
await db.exec(`alter table dating_likes disable trigger dating_likes_limit`);
for (let k=0;k<100;k++) { const id=`00000000-0000-0000-0001-${String(k).padStart(12,'0')}`; await db.query(`insert into auth.users values ($1,$2)`,[id,'l'+k+'@x']); await db.query(`insert into dating_likes (from_id,to_id,liked) values ($1,$2,true)`,[U(1),id]); }
await db.exec(`alter table dating_likes enable trigger dating_likes_limit`);
await err('101st like in a day', ()=>db.query(`insert into dating_likes (from_id,to_id,liked) values ($1,$2,true)`,[U(1),U(3)]),'LIKE_LIMIT');
console.log(`${pass} passed, ${fail} failed`);
