-- sc_teacher_marks: teachers enter marks only for their own subjects, and every saved or changed mark is logged.
-- New tables only (prefix sc_), plus a new version of private.sc_save_marks_impl. No core object is changed.

-- Which staff member teaches which subject. Owner/manager assign; everyone in the school can read.
create table public.sc_teacher_subjects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id, subject_id),
  foreign key (tenant_id, subject_id) references public.sc_subjects(tenant_id, id) on delete cascade
);
create index sc_teacher_subjects_subject_idx on public.sc_teacher_subjects (tenant_id, subject_id);
create index sc_teacher_subjects_user_idx on public.sc_teacher_subjects (user_id);
alter table public.sc_teacher_subjects enable row level security;

create policy sc_teacher_subjects_select on public.sc_teacher_subjects for select to authenticated
  using (tenant_id = (select private.current_tenant()));
create policy sc_teacher_subjects_insert on public.sc_teacher_subjects for insert to authenticated
  with check (tenant_id = (select private.current_tenant())
    and (select private.current_app_role()) = any (array['owner'::user_role, 'manager'::user_role])
    and exists (select 1 from public.profiles p where p.user_id = sc_teacher_subjects.user_id and p.tenant_id = sc_teacher_subjects.tenant_id));
create policy sc_teacher_subjects_delete on public.sc_teacher_subjects for delete to authenticated
  using (tenant_id = (select private.current_tenant())
    and (select private.current_app_role()) = any (array['owner'::user_role, 'manager'::user_role]));
revoke all on public.sc_teacher_subjects from anon;
grant select, insert, delete on public.sc_teacher_subjects to authenticated;

-- Log of marks saved for the first time or changed: written only by the marks function, read by owner/manager.
create table public.sc_mark_changes (
  id bigint generated always as identity primary key,
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  enrollment_id uuid not null,
  subject_id uuid not null,
  term integer not null check (term between 1 and 4),
  old_mark numeric(6,2),
  new_mark numeric(6,2) not null,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index sc_mark_changes_lookup_idx on public.sc_mark_changes (tenant_id, subject_id, term, changed_at desc);
create index sc_mark_changes_changed_by_idx on public.sc_mark_changes (changed_by);
alter table public.sc_mark_changes enable row level security;

create policy sc_mark_changes_select on public.sc_mark_changes for select to authenticated
  using (tenant_id = (select private.current_tenant())
    and (select private.current_app_role()) = any (array['owner'::user_role, 'manager'::user_role]));
revoke all on public.sc_mark_changes from anon;
revoke insert, update, delete on public.sc_mark_changes from authenticated;
grant select on public.sc_mark_changes to authenticated;

create or replace function private.sc_save_marks_impl(p_subject uuid, p_term integer, p_marks jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.current_tenant();
  v_manager boolean := private.current_app_role() = any (array['owner'::user_role, 'manager'::user_role]);
  v_max numeric;
  v_entry jsonb; v_enr uuid; v_mark numeric; v_old numeric;
  v_saved int := 0; v_changed int := 0; v_locked int := 0;
begin
  if v_tenant is null then raise exception 'not_authenticated'; end if;
  if p_term is null or p_term < 1 or p_term > 4 then raise exception 'bad_term'; end if;
  if p_marks is null or jsonb_typeof(p_marks) <> 'array' or jsonb_array_length(p_marks) > 300 then
    raise exception 'bad_mark';
  end if;
  select max_mark into v_max from public.sc_subjects where tenant_id = v_tenant and id = p_subject;
  if not found then raise exception 'subject_not_found'; end if;
  -- Once the school has given any teacher a subject, staff may enter marks only for their own subjects.
  if not v_manager
     and exists (select 1 from public.sc_teacher_subjects where tenant_id = v_tenant)
     and not exists (select 1 from public.sc_teacher_subjects
                     where tenant_id = v_tenant and user_id = auth.uid() and subject_id = p_subject) then
    raise exception 'not_your_subject';
  end if;

  for v_entry in select * from jsonb_array_elements(p_marks) loop
    begin
      v_enr := (v_entry->>'enrollment_id')::uuid;
      v_mark := (v_entry->>'mark')::numeric;
    exception when others then raise exception 'bad_mark';
    end;
    if v_enr is null or v_mark is null or v_mark < 0 or v_mark > v_max or v_mark <> round(v_mark, 2) then
      raise exception 'bad_mark';
    end if;
    if not exists (select 1 from public.sc_enrollments where tenant_id = v_tenant and id = v_enr) then
      raise exception 'enrollment_not_found';
    end if;

    select mark into v_old from public.sc_grades
      where tenant_id = v_tenant and enrollment_id = v_enr and subject_id = p_subject and term = p_term
      for update;
    if not found then
      insert into public.sc_grades(tenant_id, enrollment_id, subject_id, term, mark, updated_at)
        values (v_tenant, v_enr, p_subject, p_term, v_mark, now())
        on conflict (tenant_id, enrollment_id, subject_id, term) do nothing;
      insert into public.sc_mark_changes(tenant_id, enrollment_id, subject_id, term, old_mark, new_mark, changed_by)
        values (v_tenant, v_enr, p_subject, p_term, null, v_mark, auth.uid());
      v_saved := v_saved + 1;
    elsif v_old = v_mark then
      null; -- unchanged
    elsif v_manager then
      update public.sc_grades set mark = v_mark, updated_at = now()
        where tenant_id = v_tenant and enrollment_id = v_enr and subject_id = p_subject and term = p_term;
      insert into public.sc_mark_changes(tenant_id, enrollment_id, subject_id, term, old_mark, new_mark, changed_by)
        values (v_tenant, v_enr, p_subject, p_term, v_old, v_mark, auth.uid());
      v_changed := v_changed + 1;
    else
      v_locked := v_locked + 1;
    end if;
  end loop;

  return jsonb_build_object('saved', v_saved, 'changed', v_changed, 'locked', v_locked);
end $$;
