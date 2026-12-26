begin;

-- Service-role helper used by the identifier-sign-in Edge Function. Confirms that the department
-- chosen during sign-in matches the student's authoritative admission programme or active
-- enrolment. It is not executable by anon or authenticated clients and returns only a boolean.
create or replace function public.login_student_in_department(p_student_id uuid, p_department_code text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
      from public.student_profiles sp
      join public.admission_cohorts c on c.id = sp.admission_cohort_id
      join public.academic_programmes p on p.id = c.programme_id
      join public.departments d on d.id = p.department_id
     where sp.id = p_student_id and upper(d.code) = upper(coalesce(p_department_code, ''))
  ) or exists (
    select 1
      from public.section_enrollments e
      join public.academic_sections s on s.id = e.section_id
      join public.departments d on d.id = s.department_id
     where e.student_id = p_student_id and e.is_active and upper(d.code) = upper(coalesce(p_department_code, ''))
  )
$$;

revoke all on function public.login_student_in_department(uuid, text) from public, anon, authenticated;
grant execute on function public.login_student_in_department(uuid, text) to service_role;

commit;
