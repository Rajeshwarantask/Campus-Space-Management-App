begin;

-- HOD assignments keep an inactive history row when an appointment ends. The original unique
-- constraint (department_id, hod_user_id) blocked re-appointing the same faculty member to the
-- same department later. Uniqueness now applies only to active assignments; the partial unique
-- indexes from 20261227000100 already guarantee one active HOD per department and per person.
alter table public.department_hod_assignments
  drop constraint if exists department_hod_assignments_department_user_unique;

create unique index if not exists department_hod_assignments_active_pair_unique
  on public.department_hod_assignments (department_id, hod_user_id)
  where is_active;

commit;
