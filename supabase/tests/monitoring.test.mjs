// S9 monitoring (0014): error reports are private, scrubbed, limited and kept 30 days.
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
const U=i=>`00000000-0000-0000-0000-00000000000${i}`;
for (const i of [1,2,6]) await db.query(`insert into auth.users values ($1,$2)`,[U(i),i+'@x']);
await db.exec(`update profiles set role='admin' where id='${U(6)}'`);
async function as(i,sql,p=[]){await db.exec(`reset role; select set_config('request.jwt.claim.sub','${U(i)}',false); set role authenticated;`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}}
async function anon(sql,p=[]){await db.exec(`reset role; select set_config('request.jwt.claim.sub','',false); set role anon;`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}}
let pass=0,fail=0; const ok=(l,c)=>c?pass++:(fail++,console.log('FAIL',l));
const err=async(l,f,code)=>{try{await f();fail++;console.log('FAIL (no error)',l)}catch(e){ if(code && !String(e.message).includes(code)){fail++;console.log('FAIL (wrong error)',l,e.message)} else pass++; }};
const q=async s=>(await db.query(s)).rows;
const log=(i,m,o={})=>as(i,`select log_client_error($1,$2,$3,$4,$5,$6)`,[m,o.stack??null,o.screen??null,o.platform??'web',o.version??'1.0.0',o.fatal??false]);

await log(1,'TypeError: x is undefined',{screen:'/post/1b2c3d4e-1111-2222-3333-444455556666',platform:'ios',fatal:true,stack:'at Post (post.tsx:10)'});
let r=await q(`select * from client_errors`);
ok('report saved', r.length===1 && r[0].user_id===U(1) && r[0].platform==='ios' && r[0].fatal===true);
ok('ids in the screen are removed', r[0].screen==='/post/[id]');
await log(1,'Failed for asha@example.com code 12345678 phone 9876543210');
r=await q(`select message from client_errors order by id desc limit 1`);
ok('emails and long numbers scrubbed: '+r[0].message, r[0].message==='Failed for [email] code [number] phone [number]');
await log(1,'x'.repeat(900),{stack:'y'.repeat(5000)});
r=await q(`select char_length(message) m, char_length(stack) s from client_errors order by id desc limit 1`);
ok('long text cut to size', r[0].m===500 && r[0].s===2000);
await log(1,'odd platform',{platform:'windows'});
ok('unknown platform stored as empty', (await q(`select platform from client_errors order by id desc limit 1`))[0].platform===null);
await log(1,'   ');
ok('blank messages ignored', (await q(`select count(*)::int c from client_errors`))[0].c===4);
for (let k=0;k<30;k++) await log(1,'spam '+k);
ok('at most 20 reports an hour per person', (await q(`select count(*)::int c from client_errors where user_id='${U(1)}'`))[0].c===20);
await log(2,'other person');
ok('limit is per person', (await q(`select count(*)::int c from client_errors where user_id='${U(2)}'`))[0].c===1);
await db.exec(`update client_errors set created_at=now()-interval '31 days' where message='other person'`);
await log(2,'fresh one');
ok('reports older than 30 days are deleted', (await q(`select count(*)::int c from client_errors where message='other person'`))[0].c===0);

await err('signed out cannot report', ()=>anon(`select log_client_error('x')`));
await err('member cannot read reports table', ()=>as(1,`select * from client_errors`));
await err('member cannot insert directly', ()=>as(1,`insert into client_errors (message) values ('x')`));
await err('member cannot open Health data', ()=>as(1,`select * from admin_errors(7)`),'NOT_ALLOWED');
await err('member cannot read error counts', ()=>as(1,`select admin_error_counts()`),'NOT_ALLOWED');
await err('member cannot call the scrubber', ()=>as(1,`select scrub_error_text('a',5)`));
r=await as(6,`select * from admin_errors(7)`);
ok('staff see grouped errors', r.rows.length>0 && r.rows.find(x=>x.message==='TypeError: x is undefined').fatal===1);
ok('grouped row has screens and platforms', r.rows.find(x=>x.message==='TypeError: x is undefined').screens[0]==='/post/[id]');
const c=(await as(6,`select admin_error_counts() j`)).rows[0].j;
ok('counts for overview', c.errors_24h===21 && c.people_24h===2 && c.errors_7d===21);
ok('days are capped at 30', (await as(6,`select count(*)::int c from admin_errors(999)`)).rows[0].c>0);
ok('every new function pins search_path', (await q(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('log_client_error','admin_errors','admin_error_counts','scrub_error_text') and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).length===0);
console.log(`monitoring: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
