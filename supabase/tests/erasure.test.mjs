// Privacy sprint (0017): deleting an account leaves nothing behind, photo files included.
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
for (const [i,n] of [[1,'Asha_M'],[2,'Ravi_K'],[3,'Admin_Three'],[4,'Neha_S']]) { await as(i,`select complete_basics($1,'1985-01-01','woman','Pune','en')`,[n]); await as(i,`select set_stage('divorced')`); await as(i,`select finish_onboarding(true,true,true)`); }
const q=async (s,p=[])=>(await db.query(s,p)).rows;
const g=(await q(`select id, name from groups limit 1`))[0];
await db.exec(`reset role`);
const post=(await q(`insert into posts (group_id, author_id, body, review_state) values ($1,$2,'my first post','approved') returning id`,[g.id,U(1)]))[0].id;
await q(`insert into posts (group_id, author_id, body, review_state) values ($1,$2,'ravi post','approved')`,[g.id,U(2)]);
await q(`insert into comments (post_id, author_id, body) values ($1,$2,'my reply')`,[post,U(1)]);
await q(`insert into reactions (post_id, user_id, kind) values ($1,$2,'strength')`,[post,U(1)]);
await q(`insert into friend_requests (from_id,to_id,note,status) values ($1,$2,'hi from asha','accepted'),($3,$1,'hello asha','pending')`,[U(1),U(2),U(4)]);
const conv=(await q(`insert into conversations (kind) values ('friend') returning id`))[0].id;
await q(`insert into conversation_members (conversation_id,user_id) values ($1,$2),($1,$3)`,[conv,U(1),U(2)]);
await q(`insert into messages (conversation_id,sender_id,body) values ($1,$2,'hello ravi'),($1,$3,'hi asha')`,[conv,U(1),U(2)]);
const gconv=(await q(`insert into conversations (kind, group_id) values ('group',$1) returning id`,[g.id]))[0].id;
await q(`insert into conversation_members (conversation_id,user_id) values ($1,$2),($1,$3)`,[gconv,U(1),U(4)]);
await q(`insert into messages (conversation_id,sender_id,body) values ($1,$2,'asha in group'),($1,$3,'neha secret group words')`,[gconv,U(1),U(4)]);
await q(`insert into dating_likes (from_id,to_id,liked) values ($1,$2,true),($3,$1,true)`,[U(1),U(2),U(4)]);
await q(`insert into matches (user_a,user_b) values ($1,$2)`,[U(1),U(2)]);
await q(`insert into blocks (blocker_id,blocked_id) values ($1,$2)`,[U(1),U(3)]);
await q(`insert into reports (reporter_id,reported_user_id,reason,details) values ($1,$2,'other','asha report details'),($3,$1,'fake','neha reports asha')`,[U(1),U(2),U(4)]);
await q(`insert into mood_checkins (user_id,mood) values ($1,4)`,[U(1)]);
await q(`insert into care_notes (user_id,body) values ($1,'call lawyer')`,[U(1)]);
await q(`insert into support_requests (user_id,topic,message) values ($1,'bug','app froze')`,[U(1)]);
await q(`insert into notifications (user_id,kind,category,title,body) values ($1,'message','messages','New message','hi asha')`,[U(1)]);
await q(`insert into notification_prefs (user_id) values ($1)`,[U(1)]);
await q(`insert into push_tokens (token,user_id,platform) values ('ExponentPushToken[abc]',$1,'ios')`,[U(1)]);
await q(`insert into client_errors (user_id,message) values ($1,'TypeError')`,[U(1)]);
await q(`insert into legal_acceptances (user_id,terms_version,privacy_version) values ($1,'1.0','1.0')`,[U(1)]);
// A stand-in for Supabase Storage (it doesn't exist in local tests).
await db.exec(`create schema storage; create table storage.objects (bucket_id text, name text, created_at timestamptz default now());
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;`);
await q(`insert into storage.objects (bucket_id,name) values ('avatars',$1),('avatars',$2)`,[U(1)+'/a.jpg',U(2)+'/b.jpg']);

ok('photo count sees the file', (await q(`select photo_file_count($1) n`,[U(1)]))[0].n===1);
await err('members cannot call photo_file_count', ()=>as(1,`select photo_file_count('${U(1)}')`));
await err('delete refused while photo files remain', ()=>as(1,`select delete_my_account('DELETE')`), 'PHOTOS_REMAIN');
ok('account still there after refusal', (await q(`select count(*)::int c from auth.users where id=$1`,[U(1)]))[0].c===1);
await err('wrong confirm word refused', ()=>as(1,`select delete_my_account('delete me')`));

// The app removes the files through the Storage API, then deletes.
await q(`delete from storage.objects where name like $1`,[U(1)+'/%']);
await as(1,`select delete_my_account('DELETE')`);
ok('account gone', (await q(`select count(*)::int c from auth.users where id=$1`,[U(1)]))[0].c===0);

// Nothing anywhere still points at the deleted member.
const cols=await q(`select table_name t, column_name c from information_schema.columns where table_schema='public' and data_type='uuid'`);
const left=[];
for (const {t,c} of cols){ const n=(await q(`select count(*)::int n from public."${t}" where "${c}"=$1`,[U(1)]))[0].n; if(n) left.push(`${t}.${c}=${n}`); }
ok('no row in any table references the deleted member ('+left.join(', ')+')', left.length===0);
ok('their posts, replies, messages, CARE and safety rows are gone',
   (await q(`select (select count(*) from posts where body='my first post')+(select count(*) from comments where body='my reply')+(select count(*) from messages where body in ('hello ravi','asha in group'))+(select count(*) from care_notes)+(select count(*) from mood_checkins)+(select count(*) from support_requests)+(select count(*) from notifications where user_id is null) n`))[0].n==0);
ok('crash reports kept only without the person', (await q(`select count(*)::int c from client_errors where user_id is null`))[0].c===1);
ok('audit keeps only that a deletion happened', (await q(`select count(*)::int c from audit_log where action='account:self_delete' and actor_id is null`))[0].c===1);
ok('other members keep their own posts and their own words in chats', (await q(`select count(*)::int c from posts where body='ravi post'`))[0].c===1 && (await q(`select count(*)::int c from messages where body='hi asha'`))[0].c===1);

// Safety net for files left behind.
await db.exec(`update profiles set role='admin' where id='${U(3)}'`);
const orphans=(await as(3,`select * from admin_orphan_photos()`)).rows;
ok('staff see the deleted member\'s leftover file (if any) but not live members\' files', orphans.every(o=>!o.path.startsWith(U(2))));
await q(`insert into storage.objects (bucket_id,name) values ('avatars',$1)`,[U(1)+'/left.jpg']);
ok('staff see orphaned files', (await as(3,`select * from admin_orphan_photos()`)).rows.map(r=>r.path).join()===U(1)+'/left.jpg');
await err('members cannot list orphaned files', ()=>as(2,`select * from admin_orphan_photos()`), 'STAFF_ONLY');
ok('owner-gone check', (await as(2,`select photo_owner_gone($1) a, photo_owner_gone($2) b`,[U(1)+'/left.jpg',U(2)+'/b.jpg'])).rows[0].a===true && (await as(2,`select photo_owner_gone($1) b`,[U(2)+'/b.jpg'])).rows[0].b===false);
ok('new functions pin search_path', (await q(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('photo_file_count','admin_orphan_photos','photo_owner_gone','delete_my_account') and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).length===0);
console.log(`erasure: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
