import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
await db.exec(`
create role authenticated;
create role anon;
create schema auth;
create function auth.uid() returns int language sql as $$select current_setting('test.uid')::int$$;
create function public.current_role() returns text language sql as $$select current_setting('test.role')$$;
create function public.is_admin() returns boolean language sql as $$select public.current_role()='admin'$$;
create function public.current_hod_department() returns int language sql as $$select 1$$;
create table academic_sections(id int, term_id int, is_active boolean, department_id int);
create table section_enrollments(student_id int, section_id int, term_id int, is_active boolean);
create table student_profiles(id int);
create table faculty_profiles(id int,department_id int,display_name text);
create table department_hod_assignments(hod_user_id int,is_active boolean);
create table academic_periods(id int,period_number int,display_name text, starts_at time, ends_at time);
create table academic_subjects(id int,code text,name text);
create table rooms(id int,code text,name text);
create table timetable_entries(id int,term_id int,section_id int,day_of_week int,academic_period_id int,subject_id int,faculty_id int,room_id int,is_active boolean,created_at timestamptz);
grant select on timetable_entries to authenticated;
create policy timetable_entries_authenticated_read on timetable_entries for select using(true);
create policy admin_read on timetable_entries for select using(public.is_admin());
insert into academic_sections values(1,1,true,1),(2,1,true,2);
insert into student_profiles values(10),(11);
insert into section_enrollments values(10,1,1,true),(10,2,1,false),(11,2,2,true);
insert into faculty_profiles values(20,1,'IT Faculty'),(21,1,'IT HOD'),(22,2,'ECE Faculty'),(23,1,'IT Lecturer');
insert into department_hod_assignments values(21,true),(22,true);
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
await db.close();
console.log('Timetable visibility checks passed');
