import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`
create role authenticated;
create role anon;
create schema auth;
grant usage on schema auth to authenticated;
create function auth.uid() returns int language sql as $$select current_setting('test.uid')::int$$;
create function public.current_role() returns text language sql as $$select current_setting('test.role')$$;
create function public.is_admin() returns boolean language sql as $$select public.current_role()='admin'$$;
create function public.current_hod_department() returns uuid language sql as $$select case when auth.uid()=21 then '00000000-0000-0000-0000-000000000001'::uuid end$$;
create table academic_sections(id int, term_id int, is_active boolean, department_id uuid);
create table section_enrollments(student_id int, section_id int, term_id int, is_active boolean);
create table student_profiles(id int);
create table faculty_profiles(id int,department_id uuid,display_name text);
create table department_hod_assignments(hod_user_id int,is_active boolean,department_id uuid);
create table academic_periods(id int,period_number int,display_name text, starts_at time, ends_at time);
create table academic_subjects(id int,code text,name text);
create table rooms(id int,code text,name text);
create table timetable_entries(id int,term_id int,section_id int,day_of_week int,academic_period_id int,subject_id int,faculty_id int,room_id int,is_active boolean,created_at timestamptz);
grant select on timetable_entries to authenticated;
create policy timetable_entries_authenticated_read on timetable_entries for select using(true);
create policy admin_read on timetable_entries for select using(public.is_admin());
insert into academic_sections values(1,1,true,'00000000-0000-0000-0000-000000000001'),(2,1,true,'00000000-0000-0000-0000-000000000002');
insert into student_profiles values(10),(11);
insert into section_enrollments values(10,1,1,true),(10,2,1,false),(11,2,2,true);
insert into faculty_profiles values(20,'00000000-0000-0000-0000-000000000001','IT Faculty'),(21,'00000000-0000-0000-0000-000000000001','IT HOD'),(22,'00000000-0000-0000-0000-000000000002','ECE Faculty'),(23,'00000000-0000-0000-0000-000000000001','IT Lecturer');
insert into department_hod_assignments values(21,true,'00000000-0000-0000-0000-000000000001'),(22,true,'00000000-0000-0000-0000-000000000002');
insert into academic_periods values(1,1,'P1','09:00','10:00');
insert into academic_subjects values(1,'CS','Networks');
insert into rooms values(1,'A','Lab');
insert into timetable_entries select i,1,case when i=3 then 1 else 2 end,i,1,1,19+i,1,true,now() from generate_series(1,4) i;
`);
await db.exec(readFileSync(new URL('../migrations/20270104000100_timetable_visibility.sql',import.meta.url),'utf8'));
await db.exec(readFileSync(new URL('../migrations/20270108000100_hod_section_timetable.sql',import.meta.url),'utf8'));
for (const [role,uid,classes,teachers] of [
  ['student',10,1,[]],['student',11,0,[]],['faculty',20,4,[20]],
  ['hod',21,1,[20,21,22,23]],['admin',30,4,[20,21,22,23]],['suspended',20,0,[]],
]) {
  await db.exec(`set role authenticated; set test.role='${role}'; set test.uid='${uid}'`);
  const {rows} = await db.query('select * from timetable_schedule order by id');
  assert.equal(rows.length,role==='suspended'?0:4);
  assert.equal(rows.filter(r=>r.section_id).length,classes);
  assert.equal(rows.filter(r=>r.subject).length,classes);
  assert.deepEqual(rows.map(r=>r.faculty_id).filter(Boolean),teachers);
  if (role === 'hod') {
    assert.deepEqual(rows.filter(r=>r.section_id).map(r=>[r.section_id,r.faculty_name]), [[1,'ECE Faculty']]);
    assert.ok(rows.every(r=>r.room_id===1));
  }
  assert.equal((await db.query('select * from timetable_entries')).rows.length,role==='admin'?4:0);
}
await db.exec(`
  reset role;
  create table departments(id uuid, institution_id int, is_active boolean);
  create table user_roles(user_id int, institution_id int, role text, account_status text);
  insert into departments values ('00000000-0000-0000-0000-000000000001',1,true),('00000000-0000-0000-0000-000000000002',2,true);
  insert into user_roles values (21,1,'hod','active'),(22,1,'hod','active'),(24,1,'hod','active');
  alter table academic_sections enable row level security;
  grant select on academic_sections, section_enrollments to authenticated;
  create policy academic_sections_authenticated_read on academic_sections for select to authenticated using (true);
  create table timetable_completeness(term_id int, section_id int, scope_type text);
  insert into timetable_completeness values(1,null,'institution'),(1,1,'section'),(1,2,'section');
  alter table timetable_completeness enable row level security;
  grant select on timetable_completeness to authenticated;
  create policy timetable_completeness_authenticated_read on timetable_completeness for select to authenticated using (true);
`);
await db.exec(readFileSync(new URL('../migrations/20270109000100_scope_academic_section_reads.sql',import.meta.url),'utf8'));
for (const [role,uid,expected] of [
  ['hod',21,[1]], ['hod',22,[]], ['hod',24,[]], ['student',10,[1]], ['student',11,[]], ['faculty',20,[1,2]], ['admin',30,[1,2]],
]) {
  await db.exec(`set role authenticated; set test.role='${role}'; set test.uid='${uid}'`);
  assert.deepEqual((await db.query('select id from academic_sections order by id')).rows.map(r=>r.id),expected);
  assert.deepEqual((await db.query("select section_id from timetable_completeness where scope_type='section' order by section_id")).rows.map(r=>r.section_id),expected);
}
await db.exec("reset role; update departments set is_active=false where institution_id=1; set role authenticated; set test.role='hod'; set test.uid='21'");
assert.equal((await db.query('select id from academic_sections')).rows.length,0);
assert.equal((await db.query('select * from timetable_schedule where section_id is not null')).rows.length,0);
await db.close();
console.log('Timetable visibility checks passed');
