import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
await db.exec(`
create schema auth;
create role anon;
create role authenticated;
create table auth.users(id uuid primary key,email text);
create table institutions(id uuid primary key);
create table user_roles(user_id uuid, institution_id uuid,role text, account_status text);
create table faculty_profiles(id uuid,institution_id uuid,department_id uuid,display_name text,staff_identifier text);
create table student_profiles(id uuid,display_name text,registration_number text);
create table department_hod_assignments(hod_user_id uuid,department_id uuid,is_active boolean);
create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
create function public.current_hod_department() returns uuid language sql as $$
 select department_id from public.department_hod_assignments where hod_user_id=auth.uid() and is_active $$;
insert into institutions values ('${id(10)}'),('${id(11)}');
`);
for (const [index,role] of ['admin','hod','hod','faculty','faculty','student','student','student'].entries()) {
  const uid=id(index), campus=id(index===7?11:10), dept=id([2,4].includes(index)?22:21);
  await db.exec(`
    insert into auth.users values ('${uid}','p${index}@school.test');
    insert into user_roles values ('${uid}','${campus}','${role}','${index===6?'suspended':'active'}');
  `);
  if (role==='student') await db.exec(`insert into student_profiles values ('${uid}','Student','ST${index}')`);
  if (['faculty','hod'].includes(role)) await db.exec(`insert into faculty_profiles values ('${uid}','${campus}','${dept}','Teacher','${role==='hod'?'HOD':'FAC'} IT 0${index}')`);
  if (role==='hod') await db.exec(`insert into department_hod_assignments values ('${uid}','${dept}',true)`);
}
await db.exec(readFileSync(new URL('../migrations/20270105000100_meetings.sql', import.meta.url),'utf8'));
const login = n => db.exec(`set role authenticated; set test.uid='${id(n)}'`);
const lookup = async key => (await db.query('select * from find_meeting_participant($1)',[key])).rows;
const schedule = async (...ids) => (await db.query(`select schedule_meeting('Review','Hall',now()+interval '1 hour',now()+interval '2 hours',array[${ids.map(n=>"'"+id(n)+"'")} ]::uuid[]) as id`)).rows[0].id;
const list = async () => (await db.query('select * from my_meetings()')).rows;
await login(0);
assert.equal((await lookup('hod IT 01'))[0].person,id(1));
await schedule(1,2);
await assert.rejects(schedule(3));
await assert.rejects(db.query('select * from campus_meetings'));
await assert.rejects(db.query('select * from meeting_candidates()'));
await login(1);
assert.equal((await list())[0].guests,null);
assert.equal((await lookup('P3@school.test'))[0].person,id(3));
for (const n of [0,1,2,4,5]) await assert.rejects(schedule(3,n));
await assert.rejects(schedule(3,3));
const meeting=await schedule(3);
await login(4);
assert.equal((await list()).length,0);
await login(3);
assert.equal((await list())[0].id,meeting);
await assert.rejects(db.query('select cancel_meeting($1)',[meeting]));
assert.equal((await lookup('ST5'))[0].person,id(5));
for (const n of [1,4,6,7]) await assert.rejects(schedule(n));
await schedule(5);
await login(5);
assert.equal((await list()).length,1);
await assert.rejects(schedule(3));
await login(1);
await db.query('select cancel_meeting($1)',[meeting]);
await login(3);
assert.equal((await list()).length,1);
await db.close();
console.log('Meeting permissions passed');
