begin;

create or replace function public.current_hod_department()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select a.department_id
  from public.department_hod_assignments a
  join public.user_roles ur on ur.user_id = a.hod_user_id
  join public.departments d on d.id = a.department_id and d.institution_id = ur.institution_id
  where a.hod_user_id = auth.uid() and a.is_active and d.is_active
    and ur.role = 'hod' and ur.account_status = 'active'
$$;

-- Restrict direct reads as well as the shared search and timetable screens.
create policy academic_sections_role_scope on public.academic_sections
  as restrictive for select to authenticated
  using (
    public.current_role() in ('admin', 'faculty')
    or (public.current_role() = 'hod' and department_id = public.current_hod_department())
    or (public.current_role() = 'student' and is_active and exists (
      select 1 from public.section_enrollments e
      where e.student_id = auth.uid() and e.is_active
        and e.section_id = academic_sections.id and e.term_id = academic_sections.term_id
    ))
  );

-- Institution-level completeness remains available for campus room checks.
-- Section-level completeness follows the same access as the section itself.
create policy timetable_completeness_section_scope on public.timetable_completeness
  as restrictive for select to authenticated
  using (
    scope_type = 'institution'
    or exists (
      select 1 from public.academic_sections s
      where s.id = timetable_completeness.section_id and s.term_id = timetable_completeness.term_id
    )
  );

commit;
