export const id = n => "'00000000-0000-0000-0000-" + String(n).padStart(12,'0') + "'";

export async function createResourceFixture(run) {
  await run(`
    create role authenticated; create role anon;
    create schema auth; grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key);
    insert into auth.users values (${id(1)}),(${id(2)});
    create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
    create function public.current_role() returns text language sql as $$select current_setting('test.role')$$;
    create function public.current_hod_department() returns uuid language sql as $$select ${id(3)}::uuid$$;
    create function public.can_book() returns boolean language sql as $$select public.current_role()<>'student'$$;
    create function public.is_admin() returns boolean language sql as $$select public.current_role()='admin'$$;
    set test.uid=${id(1)}; set test.role='student';
    create table departments(id uuid primary key);
    create table rooms(id uuid primary key,code text,is_active boolean,operational_status text,
      name text,building text,floor integer,capacity int,equipment text[]);
    create table academic_terms(id uuid,starts_on date,ends_on date);
    create table academic_periods(id uuid,term_id uuid,period_number int,is_active bool,starts_at time,ends_at time);
    create table timetable_entries(room_id uuid,academic_period_id uuid,term_id uuid,is_active boolean,day_of_week int,starts_at time,ends_at time);
    create table timetable_completeness(term_id uuid,scope_type text,status text);
    create table bookings(id uuid primary key default gen_random_uuid(),room_id uuid,user_id uuid,status text,title text,purpose text,
      starts_at timestamptz,ends_at timestamptz,created_at timestamptz default now(),updated_at timestamptz,confirmation_code text,booking_type text);
    create table booking_requests(id uuid,status text,room_id uuid,user_id uuid,starts_at timestamptz,ends_at timestamptz,
      category text,title text,purpose text,decided_by uuid,decided_at timestamptz,decision_reason text);
    create table admin_audit_events(actor_id uuid,action text,entity_type text,entity_id uuid,details jsonb);
    create table booking_policies(id bool,timezone text,normal_horizon_days int,min_duration_minutes int,max_duration_minutes int,
      academic_open_time time, academic_close_time time,operating_days int[],eligible_roles text[]);
    create table room_closures(room_id uuid,starts_at timestamptz,ends_at timestamptz);
    create table priority_allocations(id uuid,room_id uuid,claimed_booking_id uuid,release_at timestamptz,starts_at timestamptz,ends_at timestamptz,eligible_role text);
    create table faculty_profiles(id uuid,department_id uuid);
  `);
}
