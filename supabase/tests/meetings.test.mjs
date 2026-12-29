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
create function public.student_in_department(student uuid,dept uuid) returns boolean language sql as $$
 select student='${id(5)}' and dept='${id(21)}' $$;
create function public.current_hod_department() returns uuid language sql stable security definer set search_path='' as $$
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
await db.exec(readFileSync(new URL('../migrations/20270106000100_meeting_audience.sql', import.meta.url),'utf8'));
await db.exec(`
  create table departments(id uuid, institution_id uuid, name text, is_active boolean);
  insert into departments values
    ('${id(21)}','${id(10)}','IT',true),
    ('${id(22)}','${id(10)}','CSE',true);
  create table academic_terms(id uuid,status text);
  create table academic_sections(id uuid,term_id uuid,code text,year_of_study smallint,is_active boolean);
  create table section_enrollments(student_id uuid,section_id uuid,term_id uuid,is_active boolean);
  insert into academic_terms values ('${id(30)}','active');
  insert into academic_sections values ('${id(31)}','${id(30)}','IT-Y4-A',4,true);
  insert into section_enrollments values ('${id(5)}','${id(31)}','${id(30)}',true);
`);
await db.exec(readFileSync(new URL('../migrations/20270107000100_meeting_lookup.sql', import.meta.url),'utf8'));
const login = n => db.exec(`set role authenticated; set test.uid='${id(n)}'`);
const lookup = async key => (await db.query('select * from find_meeting_participant($1)',[key])).rows;
const schedule = async (...ids) => (await db.query(`select schedule_meeting('Review','Hall',now()+interval '1 hour',now()+interval '2 hours',array[${ids.map(n=>"'"+id(n)+"'")} ]::uuid[]) as id`)).rows[0].id;
const list = async () => (await db.query('select * from my_meetings()')).rows;
await login(0);
assert.equal((await lookup('hod IT 01'))[0].person,id(1));
await schedule(1,2);
assert.equal((await lookup('ST5'))[0].person,id(5));
assert.equal((await lookup('FAC IT 04'))[0].person,id(4));
for (const n of [0,6,7]) await assert.rejects(schedule(n));
await assert.rejects(db.query('select * from campus_meetings'));
await assert.rejects(db.query('select * from meeting_candidates()'));
await login(1);
assert.equal((await list())[0].guests,null);
assert.equal((await lookup('P3@school.test'))[0].person,id(3));
for (const n of [0,1,2,4,6,7]) await assert.rejects(schedule(3,n));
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
await login(2);
assert.deepEqual(await lookup('ST5'),[]);
await assert.rejects(schedule(5));
await login(1);
assert.equal((await lookup('P5@school.test'))[0].person,id(5));
await schedule(3,5);
await login(0);
await schedule(1,4,5);
await login(5);
assert.equal((await list()).length,3);
const search = async (key, year = null, section = null) =>
  (await db.query('select * from search_meeting_participants($1,$2,$3)',[key,year,section])).rows;
assert.deepEqual(await search('Student'),[]);
await login(2);
assert.deepEqual(await search('Student',4),[]);
await login(1);
assert.equal((await search('student',4,id(31)))[0].person,id(5));
assert.equal((await search('ST5'))[0].person,id(5));
assert.deepEqual(await search('Student',3,id(31)),[]);
assert.deepEqual(await search('Faculty',4),[]);
assert.equal((await db.query('select * from meeting_lookup_sections()')).rows[0].code,'IT-Y4-A');
const described = await db.query(
  "select schedule_meeting('Review','Hall',now()+interval '1 hour',now()+interval '2 hours',$1,'Agenda') as id", [[id(5)]]);
const describedId = described.rows[0].id;
assert.equal((await db.query('select description from list_meetings(false) where id=$1',[describedId])).rows[0].description,'Agenda');
await db.query('select cancel_meeting($1)',[describedId]);
await login(5);
assert.equal((await db.query('select cancelled from list_meetings(true) where id=$1',[describedId])).rows[0].cancelled,true);
await login(0);
const byDepartment = (key, role, department) => db.query(
  'select person from search_meeting_participants($1,null,null,$2,$3)', [key,role,department]);
assert.deepEqual((await byDepartment('', 'hod', id(21))).rows, [{ person: id(1) }]);
assert.deepEqual((await byDepartment('', 'hod', id(22))).rows, [{ person: id(2) }]);
await login(1);
assert.deepEqual((await byDepartment('Teacher', 'faculty', null)).rows, [{ person: id(3) }]);
assert.equal((await db.query('select * from meeting_lookup_departments()')).rows.length,0);
await db.exec(`
  reset role;
  grant usage on schema auth to authenticated;
  create function public.current_role() returns text language sql stable security definer set search_path='' as $$
    select r.role from public.user_roles r where r.user_id=auth.uid() and r.account_status='active'
  $$;
  create function public.section_in_department(uuid,uuid) returns boolean language sql as $$select false$$;
  alter table academic_sections add column department_id uuid;
  update academic_sections set department_id='${id(21)}';
  insert into academic_sections values ('${id(32)}','${id(30)}','CSE-Y4-A',4,true,'${id(22)}');
  create function public.student_in_department_fixture(student uuid,dept uuid) returns boolean
    language sql as $$select (student='${id(5)}' and dept='${id(21)}') or (student='${id(8)}' and dept='${id(22)}')$$;
  create or replace function public.student_in_department(student uuid,dept uuid) returns boolean language sql as $$
    select public.student_in_department_fixture(student,dept) $$;
  insert into auth.users values ('${id(8)}','cse-student@school.test'),('${id(9)}','unlinked@school.test');
  insert into user_roles values ('${id(8)}','${id(10)}','student','active'),('${id(9)}','${id(10)}','hod','active');
  insert into student_profiles values ('${id(8)}','Student','ST8');
  create table rooms(id uuid, code text, name text, department_id uuid);
  insert into rooms values ('${id(40)}','IT','IT room','${id(21)}'),
    ('${id(41)}','CSE','CSE room','${id(22)}'),('${id(42)}','SHARED','Shared room',null);
  create table academic_periods(id uuid,period_number int,display_name text,starts_at time,ends_at time);
  create table academic_subjects(id uuid,code text,name text);
  create table timetable_entries(id uuid,term_id uuid,section_id uuid,day_of_week int,academic_period_id uuid,subject_id uuid,faculty_id uuid,room_id uuid,is_active boolean,created_at timestamptz);
  insert into academic_periods values ('${id(51)}',1,'Period 1','09:00','10:00');
  insert into academic_subjects values ('${id(52)}','IT101','IT class'),('${id(53)}','CSE101','CSE class');
  insert into timetable_entries values
    ('${id(54)}','${id(30)}','${id(31)}',1,'${id(51)}','${id(52)}','${id(4)}','${id(40)}',true,now()),
    ('${id(55)}','${id(30)}','${id(32)}',2,'${id(51)}','${id(53)}','${id(3)}','${id(42)}',true,now());
  create table booking_policies(id boolean,timezone text);
  create table bookings(room_id uuid);
  create table booking_requests(room_id uuid);
  alter table rooms enable row level security;
  alter table academic_sections enable row level security;
  create policy academic_sections_role_scope on academic_sections as restrictive for select to authenticated using(true);
  create policy fixture_sections on academic_sections for select to authenticated using(true);
  create policy fixture_rooms on rooms for select to authenticated using(true);
  grant select on rooms,academic_sections,section_enrollments to authenticated;
  grant insert on booking_requests,bookings to authenticated;
`);
await db.exec(readFileSync(new URL('../migrations/20270110000100_department_role_boundaries.sql',import.meta.url),'utf8'));
await db.exec('create trigger fixture_bookings before insert on bookings for each row execute function enforce_booking_eligibility()');
const book = (room, request = false) => db.query(
  request ? 'insert into booking_requests values ($1)' : 'insert into bookings values ($1)', [id(room)]);
await login(3);
assert.equal((await lookup('ST5'))[0].person,id(5));
assert.deepEqual(await lookup('ST8'),[]);
await assert.rejects(schedule(8));
await assert.rejects(schedule(4));
assert.deepEqual((await db.query('select code from academic_sections')).rows.map(row => row.code),['IT-Y4-A']);
assert.deepEqual((await db.query('select code from rooms order by code')).rows.map(row => row.code),['IT','SHARED']);
const campusSchedule = async () => (await db.query(
  'select section_id,subject,faculty_name from timetable_schedule order by id'
)).rows;
assert.deepEqual(await campusSchedule(), [
  { section_id:id(31), subject:'IT class', faculty_name:null },
  { section_id:null, subject:null, faculty_name:null },
]);
await book(40);
await book(42,true);
await assert.rejects(book(41));
await assert.rejects(book(41,true));
await login(1);
assert.equal((await campusSchedule())[0].faculty_name,'Teacher');
await assert.rejects(schedule(2));
await assert.rejects(schedule(8));
await assert.rejects(book(41));
await login(9);
await assert.rejects(book(42));
await assert.rejects(schedule(5));
await login(5);
await assert.rejects(book(40));
await assert.rejects(schedule(8));
await login(0);
await book(41);
await schedule(2,4,8);
await db.close();
console.log('Meeting permissions passed');
