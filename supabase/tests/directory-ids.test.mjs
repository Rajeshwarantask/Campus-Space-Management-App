import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const id = n => "'00000000-0000-4000-8000-" + String(n).padStart(12,'0') + "'";
const value = async sql => Object.values((await db.query(sql)).rows[0])[0];
await db.exec(`
create role anon; create role authenticated;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as 'select null::uuid';
create function is_admin() returns boolean language sql as 'select true';
create function current_hod_department() returns uuid language sql as 'select null::uuid';
create table departments(id uuid primary key,code text,institution_id uuid,is_active boolean);
create table academic_sections(id uuid,department_id uuid,year_of_study int,term_id uuid,cohort_id uuid,programme_id uuid,is_active boolean);
create table academic_terms(id uuid, status text,starts_on date);
create table admission_cohorts(id uuid,label text,admission_academic_year_id uuid);
create table academic_years(id uuid,starts_on date);
create table section_enrollments(section_id uuid,term_id uuid,student_id uuid,is_active boolean);
create table department_hod_assignments(hod_user_id uuid,is_active boolean);
create table faculty_profiles(id uuid,staff_identifier text unique,department_id uuid,display_name text,department text,institution_id uuid);
create table student_profiles(id uuid,registration_number text unique,admission_cohort_id uuid,display_name text);
create table user_roles(user_id uuid,role text,institution_id uuid,account_status text,granted_by uuid,updated_at timestamptz);
create table admin_audit_events(actor_id uuid,action text,entity_type text,entity_id uuid,details jsonb);
insert into departments values (${id(1)},'IT',${id(10)},true);
insert into academic_sections values (${id(2)},${id(1)},2,${id(3)},${id(4)},null,true);
insert into academic_terms values (${id(3)},'active',current_date);
insert into admission_cohorts values (${id(4)},'2025 Intake',null);
insert into student_profiles values (${id(5)},'NSIT-2025-IT-0001',${id(4)});
insert into section_enrollments values (${id(2)},${id(3)},${id(5)},true);
insert into faculty_profiles values (${id(6)},'FAC-IT-HOD',${id(1)});
insert into department_hod_assignments values (${id(6)},true);
insert into auth.users values (${id(7)}),(${id(8)});
create or replace function auth.uid() returns uuid language sql as $$select ${id(9)}::uuid$$;
`);
await db.exec(readFileSync(new URL('../migrations/20270103000100_directory_ids.sql', import.meta.url),'utf8'));
const staff = () => value(`select staff_identifier from faculty_profiles where id=${id(6)}`);
assert.equal(await staff(),'HOD IT 01');
assert.equal(await value('select registration_number from student_profiles'),'ST25Y2IT0001');
assert.equal(await value(`select admin_provision_identity(${id(7)},'student','Student',p_section_id=>${id(2)})->>'identifier'`),'ST25Y2IT0002');
assert.equal(await value(`select admin_provision_identity(${id(8)},'faculty','Teacher',p_department_id=>${id(1)})->>'identifier'`),'FAC IT 02');
await db.exec('update department_hod_assignments set is_active=false; update academic_sections set year_of_study=3');
assert.equal(await staff(),'FAC IT 01');
assert.equal(await value(`select registration_number from student_profiles where id=${id(7)}`),'ST25Y3IT0002');
await db.exec(`insert into department_hod_assignments values (${id(8)},true)`);
assert.equal(await value(`select staff_identifier from faculty_profiles where id=${id(8)}`),'HOD IT 02');
await db.exec(`
  create table institutions(id uuid, is_active boolean);
  insert into institutions values (${id(10)}, true);
  alter table departments add column name text;
  update departments set name = 'Information Technology';
  insert into departments values (${id(11)}, 'ECE', ${id(10)}, true, 'Electronics');
  alter table auth.users add column email text;
  alter table auth.users add column raw_user_meta_data jsonb;
  update auth.users set email = 'teacher@example.edu' where id = ${id(8)};
`);
await db.exec(readFileSync(new URL('../migrations/20270111000100_signup_campus_identity.sql', import.meta.url), 'utf8'));
assert.equal(await value(`select validate_signup_campus_id(${id(1)}, 'FACECE07')`), 'department_mismatch');
assert.equal(await value(`select validate_signup_campus_id(${id(11)}, 'FACECE07')`), 'ok');
assert.equal(await value(`select validate_signup_campus_id(${id(1)}, 'ST25Y3IT0002')`), 'ok');
assert.equal(await value(`select validate_signup_campus_id(${id(1)}, 'NSIT-2025-IT-0001')`), 'ok');
assert.equal(await value(`select validate_signup_campus_id(${id(1)}, 'HOD IT 02')`), 'ok');
assert.equal(await value(`select validate_signup_campus_id(${id(1)}, 'admin')`), 'invalid_campus_id');
await db.exec(`set role anon`);
assert.equal(await value('select count(*) from signup_departments()'), 2);
await assert.rejects(db.query('select * from northstar_private.signup_identity_requests'), /permission denied/);
await db.exec('reset role');

const signup = (user, email, campusId) => db.query(
  `insert into auth.users values (${id(user)}, $1,
    jsonb_build_object('role', 'hod', 'campus_identity',
      jsonb_build_object('department_id', ${id(1)}::text, 'campus_id', $2::text)))`,
  [email, campusId],
);
await assert.rejects(signup(12, 'new@example.edu', 'FAC ECE 07'), /department_mismatch/);
await signup(12, 'new@example.edu', 'HOD IT 02');
assert.equal(await value(`select directory_email_matches from northstar_private.signup_identity_requests where user_id = ${id(12)}`), false);
assert.equal(await value(`select count(*) from user_roles where user_id = ${id(12)}`), 0);
await db.exec(`update auth.users set raw_user_meta_data = '{}' where id = ${id(12)}`);
assert.equal(await value(`select campus_id from northstar_private.signup_identity_requests where user_id = ${id(12)}`), 'HOD IT 02');
await db.exec(`insert into auth.users (id, email) values (${id(13)}, 'provisioned@example.edu')`);
assert.equal(await value(`select count(*) from northstar_private.signup_identity_requests where user_id = ${id(13)}`), 0);
await db.exec(`
  alter table auth.users add column email_confirmed_at timestamptz;
  alter table faculty_profiles drop column department;
  insert into auth.users (id, email, email_confirmed_at) values
    (${id(14)}, 'student@example.edu', now()),
    (${id(15)}, 'faculty@example.edu', now()),
    (${id(16)}, 'other@example.edu', now());
  create function current_faculty_department() returns uuid language sql as
    $$select case when current_setting('test.actor', true) = 'faculty' then ${id(1)}::uuid end$$;
  create or replace function current_hod_department() returns uuid language sql as
    $$select case when current_setting('test.actor', true) = 'hod' then ${id(1)}::uuid end$$;
  create or replace function is_admin() returns boolean language sql as
    $$select current_setting('test.actor', true) = 'admin'$$;
`);
await db.exec(readFileSync(new URL('../migrations/20270112000100_assign_existing_account.sql', import.meta.url), 'utf8'));
const asActor = actor => db.query("select set_config('test.actor', $1, false)", [actor]);
await asActor('student');
await assert.rejects(db.query("select * from find_unassigned_account('student@example.edu')"), /not_authorized/);
await asActor('faculty');
assert.equal(await value("select email from find_unassigned_account('student@example.edu')"), 'student@example.edu');
assert.equal(await value("select count(*) from find_unassigned_account('new@example.edu')"), 0);
await assert.rejects(db.query(`select assign_existing_account(${id(14)}, 'faculty', 'Student', ${id(1)})`), /not_authorized/);
await assert.rejects(db.query(`select assign_existing_account(${id(14)}, 'student', 'Student', ${id(11)}, ${id(2)})`), /not_authorized/);
assert.equal(await value(`select assign_existing_account(${id(14)}, 'student', 'Student', ${id(1)}, ${id(2)})->>'role'`), 'student');
assert.equal(await value(`select section_id = ${id(2)} from section_enrollments where student_id = ${id(14)}`), true);
assert.equal(await value("select count(*) from find_unassigned_account('student@example.edu')"), 0);
await assert.rejects(db.query(`select assign_existing_account(${id(14)}, 'student', 'Student', ${id(1)}, ${id(2)})`), /identity_already_exists/);
await asActor('hod');
await assert.rejects(db.query(`select assign_existing_account(${id(15)}, 'hod', 'Faculty', ${id(1)})`), /invalid_role/);
await assert.rejects(db.query(`select assign_existing_account(${id(15)}, 'faculty', 'Faculty', ${id(11)})`), /not_authorized/);
assert.equal(await value(`select assign_existing_account(${id(15)}, 'faculty', 'Faculty', ${id(1)})->>'role'`), 'faculty');
await asActor('admin');
assert.equal(await value(`select assign_existing_account(${id(16)}, 'faculty', 'Faculty', ${id(11)})->>'role'`), 'faculty');
await db.close();
console.log('Directory migration, provisioning, promotion and HOD rotation passed');
