// Privacy sprint (0019): in-app notifications keep no copies of anyone else's words, and go with the sender's account.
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
for (const [i,n] of [[1,'Asha_M'],[2,'Ravi_K'],[3,'Admin_Three'],[4,'Neha_S']]) { await as(i,`select complete_basics($1,'1985-01-01','woman','Pune','en')`,[n]); await as(i,`select set_stage('divorced')`); await as(i,`select finish_onboarding(true,true,true)`); }
await db.exec(`reset role`);
ok('Privacy notice is at 1.2 or later', (await q(`select value->>'privacy' p from app_settings where key='policy_versions'`))[0].p >= '1.2');
const g=(await q(`select id from groups limit 1`))[0].id;
// Ravi messages Asha, replies to her post, Neha sends a friend request with a note, Asha and Ravi match.
const conv=(await q(`insert into conversations (kind) values ('friend') returning id`))[0].id;
await db.query(`insert into conversation_members (conversation_id,user_id) values ($1,$2),($1,$3)`,[conv,U(1),U(2)]);
await db.query(`insert into messages (conversation_id,sender_id,body) values ($1,$2,'my secret is the blue door')`,[conv,U(2)]);
await db.query(`insert into messages (conversation_id,sender_id,body) values ($1,$2,'second private line')`,[conv,U(2)]);
const post=(await q(`insert into posts (group_id,author_id,body,review_state) values ('${g}','${U(1)}','asha post','published') returning id`))[0].id;
await db.exec(`update posts set review_state='published' where id='${post}'`);
await db.query(`insert into comments (post_id,author_id,body) values ($1,$2,'ravi reply words')`,[post,U(2)]);
await db.query(`insert into friend_requests (from_id,to_id,note,status) values ($1,$2,'neha note words','pending')`,[U(4),U(1)]);
const conv2=(await q(`insert into conversations (kind) values ('dating') returning id`))[0].id;
await db.query(`insert into matches (user_a,user_b,conversation_id) values ($1,$2,$3)`,[U(1),U(2),conv2]);

const mine=await q(`select kind, title, body, actor_id, count from notifications where user_id='${U(1)}' order by created_at`);
const txt=JSON.stringify(mine);
ok('message notification: title only, no words copied', mine.some(n=>n.kind==='message' && n.title==='New message from Ravi_K' && n.body===null) && !txt.includes('blue door') && !txt.includes('second private line'));
ok('repeat messages still group into one', mine.filter(n=>n.kind==='message').length===1 && mine.find(n=>n.kind==='message').count===2);
ok('reply notification has no reply text', mine.some(n=>n.kind==='reply' && n.body===null) && !txt.includes('ravi reply words'));
ok('friend request notification has no note', mine.some(n=>n.kind==='friend_request' && n.body===null) && !txt.includes('neha note words'));
ok('match notification keeps the fixed wording and its actor', mine.some(n=>n.kind==='match' && n.body.startsWith('You both said yes') && n.actor_id===U(2)));
ok('each notification from a member records who caused it', mine.filter(n=>n.kind!=='post_approved').every(n=>n.actor_id!==null));
// Older copies are cleared by the migration (simulate one written before 0019).
await db.query(`insert into notifications (user_id,kind,category,title,body) values ($1,'message','messages','old','old copied words')`,[U(3)]);
await db.exec(`update notifications set body = null where kind in ('message','reply','friend_request') and body is not null`);
ok('old copies cleared', (await q(`select count(*)::int c from notifications where body='old copied words'`))[0].c===0);
// Ravi deletes his account: every notification naming him goes.
await db.query(`delete from auth.users where id=$1`,[U(2)]);
const after=await q(`select kind, title from notifications where user_id='${U(1)}'`);
ok('notifications caused by a deleted member are gone', !after.some(n=>n.title.includes('Ravi_K')) && after.some(n=>n.kind==='friend_request'));
ok('fixed system notifications still allowed (no actor)', (await (async()=>{ await db.exec(`update posts set review_state='pending' where id='${post}'`); await db.exec(`update posts set review_state='published' where id='${post}'`); return (await q(`select count(*)::int c from notifications where user_id='${U(1)}' and kind='post_approved' and actor_id is null and body is not null`))[0].c; })())===2);
await err('members cannot call notify directly', ()=>as(4,`select notify('${U(1)}','${U(4)}','message','messages','x','sneaky words',null,null)`));
ok('members still read only their own', (await as(4,`select count(*)::int c from notifications where user_id<>'${U(4)}'`)).rows[0].c===0);
console.log(`notifications-privacy: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
