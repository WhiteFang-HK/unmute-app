// S7 hardening: pause account, edit window, post + message limits, mute chat, report one message, support.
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
for (const i of [1,2,3,6]) await db.query(`insert into auth.users values ($1,$2)`,[U(i),i+'@x']);
await db.exec(`update profiles set role='admin' where id='${U(6)}'`);
async function as(i,sql,p=[]){await db.exec(`reset role; select set_config('request.jwt.claim.sub','${U(i)}',false); set role authenticated;`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}}
let pass=0,fail=0; const ok=(l,c)=>c?pass++:(fail++,console.log('FAIL',l));
const err=async(l,f,code)=>{try{await f();fail++;console.log('FAIL (no error)',l)}catch(e){ if(code && !String(e.message).includes(code)){fail++;console.log('FAIL (wrong error)',l,e.message)} else pass++; }};
for (const [i,n] of [[1,'Asha_One'],[2,'Ravi_Two'],[3,'Meera_Three'],[6,'Admin_Six']]) { await as(i,`select complete_basics($1,'1985-01-01','prefer_not','Pune','en')`,[n]); await as(i,`select set_stage('divorced')`); await as(i,`select set_interests(array[1,2,3]::smallint[])`); await as(i,`select finish_onboarding(true,true,true)`); }
const G=(await db.query(`select id from groups where slug='separation-journey'`)).rows[0].id;
for (const i of [1,2,3,6]) await as(i,`select join_group($1)`,[G]);

// ---------- edit post (US-M08-02)
let r=await as(1,`insert into posts (group_id, body) values ($1,'First try at a post') returning id`,[G]); const P=r.rows[0].id;
await as(1,`select edit_post($1,'First post, fixed')`,[P]);
r=await as(2,`select body, edited_at, can_edit from feed($1,30,null) where id=$2`,[G,P]);
ok('edit saved and shows edited', r.rows[0].body==='First post, fixed' && r.rows[0].edited_at!==null);
ok('others cannot edit', r.rows[0].can_edit===false);
ok('author can edit in window', (await as(1,`select can_edit from feed($1,30,null) where id=$2`,[G,P])).rows[0].can_edit===true);
await err('someone else cannot edit', ()=>as(2,`select edit_post($1,'hijack')`,[P]),'NOT_YOURS');
await err('empty edit refused', ()=>as(1,`select edit_post($1,'   ')`,[P]),'BAD_LENGTH');
await err('members cannot update posts directly', ()=>as(1,`update posts set body='x' where id=$1`,[P]));
await db.query(`update posts set created_at=now()-interval '16 minutes' where id=$1`,[P]);
await err('edit window closes after 15 minutes', ()=>as(1,`select edit_post($1,'late fix')`,[P]),'EDIT_WINDOW_CLOSED');
ok('can_edit false after window', (await as(1,`select can_edit from feed($1,30,null) where id=$2`,[G,P])).rows[0].can_edit===false);
await db.exec(`update app_settings set value='{"enabled":true,"new_member_hours":24}' where key='post_review'`);
r=await as(2,`insert into posts (group_id, body) values ($1,'New member post') returning id, review_state`,[G]);
await db.query(`update posts set review_state='published' where id=$1`,[r.rows[0].id]);
await as(2,`select edit_post($1,'New member post, edited')`,[r.rows[0].id]);
ok('new member edit goes back to review', (await db.query(`select review_state from posts where id=$1`,[r.rows[0].id])).rows[0].review_state==='pending');
await db.exec(`update app_settings set value='{"enabled":false,"new_member_hours":24}' where key='post_review'`);

// ---------- post limits (US-M08-03)
await err('identical post twice refused', ()=>as(1,`insert into posts (group_id, body) values ($1,' first POST, fixed ')`,[G]),'DUPLICATE_POST');
for (let k=0;k<8;k++) await as(3,`insert into posts (group_id, body) values ($1,$2)`,[G,'Meera post '+k]);
await as(3,`insert into posts (group_id, body) values ($1,'Meera post 8')`,[G]);
await as(3,`insert into posts (group_id, body) values ($1,'Meera post 9')`,[G]);
await err('11th post in an hour refused', ()=>as(3,`insert into posts (group_id, body) values ($1,'Meera post 10')`,[G]),'POST_LIMIT');
await db.query(`update posts set created_at=now()-interval '2 hours' where author_id=$1`,[U(3)]);
await as(3,`insert into posts (group_id, body) values ($1,'Meera post 10')`,[G]);
ok('limit resets after an hour', true);
for (let k=0;k<11;k++) await as(6,`insert into posts (group_id, body) values ($1,$2)`,[G,'Staff notice '+k]);
ok('staff are not limited', true);

// ---------- message limit + mute + report a message (US-M13-02/03)
await as(1,`select send_friend_request($1,null)`,[U(2)]);
const rid=(await as(2,`select id from my_incoming_requests()`)).rows[0].id;
const C=(await as(2,`select respond_friend_request($1,true) c`,[rid])).rows[0].c;
await as(1,`insert into messages (conversation_id, body) values ($1,'hello')`,[C]);
const n0=(await db.query(`select coalesce(sum(count),0)::int c from notifications where user_id=$1 and kind='message'`,[U(2)])).rows[0].c;
ok('message notifies', n0===1);
await as(2,`select set_chat_muted($1,true)`,[C]);
ok('muted shows in my_conversations', (await as(2,`select muted from my_conversations() where id=$1`,[C])).rows[0].muted===true);
ok('mute is per person', (await as(1,`select muted from my_conversations() where id=$1`,[C])).rows[0].muted===false);
await as(1,`insert into messages (conversation_id, body) values ($1,'are you there?')`,[C]);
ok('muted chat does not notify', (await db.query(`select coalesce(sum(count),0)::int c from notifications where user_id=$1 and kind='message'`,[U(2)])).rows[0].c===n0);
await err('cannot mute a chat you are not in', ()=>as(3,`select set_chat_muted($1,true)`,[C]),'NOT_A_MEMBER');
await as(2,`select set_chat_muted($1,false)`,[C]);
const M=(await as(1,`insert into messages (conversation_id, body) values ($1,'send me money please') returning id`,[C])).rows[0].id;
ok('unmuted chat notifies again', (await db.query(`select coalesce(sum(count),0)::int c from notifications where user_id=$1 and kind='message'`,[U(2)])).rows[0].c===n0+1);
await as(2,`insert into reports (message_id, reason, details) values ($1,'money','asked for money')`,[M]);
r=await as(6,`select message_body, reported_user_id from reports where message_id=$1`,[M]);
ok('staff see the reported message only', r.rows[0].message_body==='send me money please' && r.rows[0].reported_user_id===U(1));
await err('cannot report a message from a chat you are not in', ()=>as(3,`insert into reports (message_id, reason) values ($1,'other')`,[M]),'NOT_ALLOWED');
await err('cannot report your own message', ()=>as(1,`insert into reports (message_id, reason) values ($1,'other')`,[M]),'NOT_ALLOWED');
await as(2,`insert into reports (message_id, reason, message_body) values ($1,'other','fake text')`,[M]).then(()=>{fail++;console.log('FAIL (no error) cannot forge message text')}).catch(()=>pass++);
const GC=(await db.query(`select id from conversations where kind='group' and group_id=$1`,[G])).rows[0]?.id;
if (GC) {
  const GM=(await as(3,`insert into messages (conversation_id, body) values ($1,'group hello') returning id`,[GC])).rows[0].id;
  await as(6,`insert into reports (message_id, reason) values ($1,'harassment')`,[GM]);
  ok('group chat message can be reported by a group member', (await as(6,`select message_body from reports where message_id=$1`,[GM])).rows[0].message_body==='group hello');
} else { fail++; console.log('FAIL no group chat found'); }
for (let k=0;k<27;k++) await as(1,`insert into messages (conversation_id, body) values ($1,$2)`,[C,'m'+k]);
await err('31st message in a minute: slow down', ()=>as(1,`insert into messages (conversation_id, body) values ($1,'too fast')`,[C]),'SLOW_DOWN');
await db.query(`update messages set created_at=now()-interval '2 minutes' where sender_id=$1`,[U(1)]);
await as(1,`insert into messages (conversation_id, body) values ($1,'ok now')`,[C]);
ok('message limit resets', true);

// ---------- pause account (US-M03-05)
await as(3,`select send_friend_request($1,null)`,[U(1)]);
const r3=(await as(1,`select id from my_incoming_requests()`)).rows[0].id; await as(1,`select respond_friend_request($1,true)`,[r3]);
await as(1,`select deactivate_account()`);
ok('paused: gone from friend suggestions', !(await as(2,`select display_name from friend_suggestions(50)`)).rows.some(x=>x.display_name==='Asha_One') );
ok('paused: posts hidden from others', !(await as(2,`select author_name from feed($1,100,null)`,[G])).rows.some(x=>x.author_name==='Asha_One'));
ok('paused: own posts still visible to self', (await as(1,`select count(*)::int c from feed($1,100,null) where is_mine`,[G])).rows[0].c>0);
ok('paused: chat hidden from the other person', !(await as(2,`select id from my_conversations()`)).rows.some(x=>x.id===C));
ok('paused: gone from friends list', !(await as(3,`select display_name from my_friends()`)).rows.some(x=>x.display_name==='Asha_One'));
ok('paused: profile not readable', (await as(2,`select count(*)::int c from profiles where id=$1`,[U(1)])).rows[0].c===0);
ok('paused: staff can still see the profile', (await as(6,`select count(*)::int c from profiles where id=$1`,[U(1)])).rows[0].c===1);
ok('reactivate returns true once', (await as(1,`select reactivate_account() r`)).rows[0].r===true && (await as(1,`select reactivate_account() r`)).rows[0].r===false);
ok('back after sign-in: chat visible again', (await as(2,`select id from my_conversations()`)).rows.some(x=>x.id===C));
ok('back after sign-in: in friends again', (await as(3,`select display_name from my_friends()`)).rows.some(x=>x.display_name==='Asha_One'));
ok('pause and resume are audited', (await db.query(`select count(*)::int c from audit_log where action in ('account:pause','account:resume')`)).rows[0].c===2);

// ---------- support (US-M19-03)
await as(2,`insert into support_requests (topic, message) values ('bug','The app froze on chat')`);
await err('bad topic refused', ()=>as(2,`insert into support_requests (topic, message) values ('ads','hi')`));
await err('cannot file as someone else', ()=>as(2,`insert into support_requests (user_id, topic, message) values ($1,'bug','x')`,[U(1)]));
ok('own requests visible', (await as(2,`select count(*)::int c from support_requests`)).rows[0].c===1);
ok('others cannot read them', (await as(1,`select count(*)::int c from support_requests`)).rows[0].c===0);
r=await as(6,`select * from admin_support_requests()`); ok('staff inbox shows name', r.rows.length===1 && r.rows[0].display_name==='Ravi_Two');
await err('members cannot list support', ()=>as(1,`select * from admin_support_requests()`),'STAFF_ONLY');
await as(6,`select admin_close_support($1,'fixed in 1.1')`,[r.rows[0].id]);
ok('closed and audited', (await as(6,`select * from admin_support_requests()`)).rows.length===0 && (await db.query(`select count(*)::int c from audit_log where action='support:close'`)).rows[0].c===1);
for (let k=0;k<4;k++) await as(2,`insert into support_requests (topic, message) values ('other',$1)`,['note '+k]);
await err('6th support request in a day refused', ()=>as(2,`insert into support_requests (topic, message) values ('other','again')`),'SUPPORT_LIMIT');

// ---------- consent history (US-M04-02): readable by the member, private to others
ok('consent history readable', (await as(1,`select count(*)::int c from consents`)).rows[0].c>=3);
ok('consent history private', (await as(2,`select count(*)::int c from consents where user_id=$1`,[U(1)])).rows[0].c===0);

// ---------- deleting an account removes support requests
await as(2,`select delete_my_account('DELETE')`);
ok('chat stays while one person remains', (await db.query(`select count(*)::int c from conversations where id=$1`,[C])).rows[0].c===1);
await as(1,`select delete_my_account('DELETE')`);
ok('empty chat removed once both have left', (await db.query(`select count(*)::int c from conversations where id=$1`,[C])).rows[0].c===0);
ok('group chats are kept', (await db.query(`select count(*)::int c from conversations where kind='group'`)).rows[0].c>0);
ok('support requests deleted with account', (await db.query(`select count(*)::int c from support_requests where user_id=$1`,[U(2)])).rows[0].c===0);
console.log(`${pass} passed, ${fail} failed`);
