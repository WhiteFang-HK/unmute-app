// Privacy sprint (0015): Terms and Privacy notice acceptance.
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


// Privacy sprint (0015): Terms and Privacy notice acceptance is recorded per version.
// Later migrations raise the Privacy version; start this scenario from 1.0.
await db.exec(`update app_settings set value=value||'{"privacy":"1.0"}' where key='policy_versions'`);
const st=async i=>(await as(i,`select my_legal_status() j`)).rows[0].j;
let s=await st(1);
ok('current versions are 1.0', s.terms==='1.0' && s.privacy==='1.0');
ok('new member has not accepted yet', s.up_to_date===false && s.accepted_terms===null);
await as(1,`select accept_legal('1.0','1.0')`);
s=await st(1);
ok('after accepting, up to date', s.up_to_date===true && s.accepted_terms==='1.0' && s.accepted_at);
await as(1,`select accept_legal('1.0','1.0')`);
ok('accepting again adds no duplicate', (await q(`select count(*)::int c from legal_acceptances where user_id='${U(1)}'`))[0].c===1);
await err('old or made-up version refused', ()=>as(2,`select accept_legal('0.9','1.0')`),'POLICY_CHANGED');
ok('refused acceptance not saved', (await q(`select count(*)::int c from legal_acceptances where user_id='${U(2)}'`))[0].c===0);
await db.exec(`update app_settings set value=value||'{"privacy":"1.1"}' where key='policy_versions'`);
s=await st(1);
ok('a new notice version asks again', s.up_to_date===false && s.privacy==='1.1' && s.accepted_privacy==='1.0');
await as(1,`select accept_legal('1.0','1.1')`);
ok('history keeps both acceptances', (await q(`select count(*)::int c from legal_acceptances where user_id='${U(1)}'`))[0].c===2 && (await st(1)).up_to_date===true);
ok('dating version kept in settings', (await q(`select value->>'dating' d from app_settings where key='policy_versions'`))[0].d==='v1.0');
ok('member sees only own history', (await as(2,`select count(*)::int c from legal_acceptances`)).rows[0].c===0 && (await as(1,`select count(*)::int c from legal_acceptances`)).rows[0].c===2);
await err('member cannot insert directly', ()=>as(2,`insert into legal_acceptances (user_id,terms_version,privacy_version) values ('${U(2)}','1.0','1.1')`));
await err('member cannot edit history', ()=>as(1,`update legal_acceptances set accepted_at=now()-interval '9 years'`));
await err('member cannot delete history', ()=>as(1,`delete from legal_acceptances`));
await err('signed out cannot read status', ()=>anon(`select my_legal_status()`));
await err('signed out cannot accept', ()=>anon(`select accept_legal('1.0','1.1')`));
await db.query(`delete from auth.users where id=$1`,[U(1)]);
ok('acceptances removed with the account', (await q(`select count(*)::int c from legal_acceptances`))[0].c===0);
ok('new functions pin search_path', (await q(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('my_legal_status','accept_legal') and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).length===0);
console.log(`legal: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
