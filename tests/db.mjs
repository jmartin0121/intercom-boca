
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
const members={admin:'00000000-0000-4000-8000-000000000001',tecnico:'00000000-0000-4000-8000-000000000002',consulta:'00000000-0000-4000-8000-000000000003',stranger:'00000000-0000-4000-8000-000000000004'};
const sql=f=>fs.readFile(new URL('../database/'+f,import.meta.url),'utf8');
const run=s=>db.exec(s);
const val=async s=>(await db.query(s)).rows[0]?.v;
const context=async role=>{await run('reset role;');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[members[role]??'']);if(role)await run(role==='anon'?'set role anon;':'set role authenticated;')};
try{
await run("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated,anon; create publication supabase_realtime;");
await run(await sql('01-esquema.sql'));
await run(await sql('03-backup.sql'));
for(const [role,id] of Object.entries(members)){
 await db.query('insert into auth.users values($1)',[id]);
 if(role!=='stranger')await db.query('insert into public.intercom_members values($1,$2,$3)',[id,role,'QA '+role]);
}
const seed=`begin;
 insert into public.intercom_units(block,unit,findings)
 select 'QA',i::text,'[["Correcto","Sintético"]]'::jsonb from generate_series(1,24) i
 on conflict do nothing;
 insert into public.intercom_cases(id,block,unit,type,issue)
 select case when i=1 then 'synthetic-first' else 'synthetic-'||i end,
        'QA',i::text,'Sintético','Prueba de rol'
 from generate_series(1,12) i on conflict do nothing; commit;`;
await run(seed); await run(seed);
assert.equal(await val('select count(*)::int v from public.intercom_units'),24);
assert.equal(await val('select count(*)::int v from public.intercom_cases'),12);
assert.equal(await val('select count(*)::int v from public.intercom_events'),12);
assert.equal(await val("select count(*)::int v from pg_publication_tables where pubname='supabase_realtime' and tablename='intercom_events'"),1);
const id="'synthetic-first'", filter=" where id="+id;
await context('anon');await assert.rejects(db.query('select block from public.intercom_units'),/permission denied/);
await context('stranger');assert.equal(await val('select count(id)::int v from public.intercom_cases'),0);
assert.equal(await val('select count(*)::int v from public.intercom_events'),0);
await context('consulta');assert.equal(await val('select count(id)::int v from public.intercom_cases'),12);
assert.equal(await val("with x as(update public.intercom_cases set owner='No'"+filter+" returning id) select count(*)::int v from x"),0);
await assert.rejects(db.query('select public.intercom_backup()'),/administración/);
await context('tecnico');
await assert.rejects(db.query('update public.intercom_cases set block=\'B7\''+filter),/permission denied/);
await assert.rejects(db.query('update public.intercom_cases set steps=array[false,false,false,true]'+filter),/check constraint/);
const v=await val('select version v from public.intercom_cases'+filter);
await run("update public.intercom_cases set steps=array[true,true,false,false],change_note='Corrección registrada'"+filter+' and version='+v);
assert.equal(await val('select version v from public.intercom_cases'+filter),v+1);
assert.equal(await val('with x as(update public.intercom_cases set owner=\'Edición concurrente\''+filter+' and version='+v+' returning id) select count(*)::int v from x'),0);
await run("update public.intercom_cases set steps=array[true,true,true,true],validation='Prueba QA',change_note=''"+filter);
await assert.rejects(db.query('update public.intercom_cases set steps=array[true,true,true,false]'+filter),/motivo/);
await run("update public.intercom_cases set steps=array[true,true,false,false],change_note='Reincidencia en QA'"+filter);
assert.equal(await val('select actor_name v from public.intercom_events where case_id='+id+' order by version desc limit 1'),'QA tecnico');
await assert.rejects(db.query('delete from public.intercom_cases'+filter),/permission denied/);
await assert.rejects(db.query("insert into public.intercom_cases (id,block,unit,type,issue) values ('no-owner-1','QB','000','QA','QA')"),/row-level security/);
await context('admin');
await run("insert into public.intercom_cases (id,block,unit,type,issue) values ('qacase-0001','QB','000','QA','QA')");
assert.equal(await val("select jsonb_array_length(public.intercom_backup()->'cases') v"),13);
assert.equal(await val("select jsonb_array_length(public.intercom_backup()->'units') v"),24);
assert.equal(await val("select jsonb_array_length(public.intercom_backup()->'events') v"),16);
console.log('OK: 24 unidades, 12 casos, carga idempotente, permiso por rol, hitos/cierre/reapertura, bitácora, control de versión, respaldo atómico y tabla Realtime.');
await context(null);
await run(await sql('04-hitos-apartamento.sql'));
assert.equal(await val('select count(*)::int v from public.intercom_units where not signage_ok and not location_ok'),24);
assert.equal(await val("select count(*)::int v from pg_publication_tables where pubname='supabase_realtime' and tablename='intercom_unit_events'"),1);
await context('anon');await assert.rejects(db.query('select count(*) from public.intercom_unit_events'),/permission denied/);
await context('stranger');assert.equal(await val('select count(*)::int v from public.intercom_unit_events'),0);
await context('consulta');
assert.equal(await val("with x as(update public.intercom_units set signage_ok=true where block='QA' and unit='24' returning unit) select count(*)::int v from x"),0);
await context('tecnico');
await assert.rejects(db.query("update public.intercom_units set location_ok=true where block='QA' and unit='24'"),/check constraint/);
await assert.rejects(db.query("update public.intercom_units set findings='[]' where block='QA' and unit='24'"),/permission denied/);
await run("update public.intercom_units set signage_ok=true where block='QA' and unit='24'");
assert.equal(await val("select check_version v from public.intercom_units where block='QA' and unit='24'"),2);
await run("update public.intercom_units set location_ok=true,location_detail='Muro del recibidor' where block='QA' and unit='24'");
assert.equal(await val("select count(*)::int v from public.intercom_unit_events where block='QA' and unit='24' and actor_name='QA tecnico'"),2);
assert.equal(await val('select count(*)::int v from public.intercom_cases'),13);
await context('admin');
assert.equal(await val("select jsonb_array_length(public.intercom_backup()->'unit_events') v"),2);
console.log('OK: los 24 apartamentos reciben dos hitos; validación, privacidad, auditoría, Realtime y respaldo comprobados.');
}finally{await db.close()}
