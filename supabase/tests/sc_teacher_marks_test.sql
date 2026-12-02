-- Rollback test for 20261130182000_sc_teacher_marks.sql. Run with `execute_sql` as ONE statement.
-- Applies the migration, runs the checks, then RAISES so everything (DDL included) rolls back.
do $test$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ta uuid; tb uuid; ca uuid; sa uuid; ea uuid; s1 uuid; s2 uuid; sb uuid;
  r jsonb; n int; res text := ''; msg text; old numeric;
begin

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

  insert into auth.users(id, aud, role, email) values
    (ua,'authenticated','authenticated','sc-tm-a@test.invalid'),
    (ub,'authenticated','authenticated','sc-tm-b@test.invalid'),
    (uc,'authenticated','authenticated','sc-tm-c@test.invalid');
  insert into public.tenants(name, vertical) values ('TM School A','school') returning id into ta;
  insert into public.tenants(name, vertical) values ('TM School B','school') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values
    (ua, ta, 'A owner','owner'), (ub, tb, 'B owner','owner'), (uc, ta, 'A teacher','staff');
  insert into public.sc_classes(tenant_id, grade) values (ta,'Grade 1') returning id into ca;
  insert into public.sc_students(tenant_id, full_name) values (ta,'Student A') returning id into sa;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, sa, ca, 2019) returning id into ea;
  insert into public.sc_subjects(tenant_id, name) values (ta,'Maths') returning id into s1;
  insert into public.sc_subjects(tenant_id, name) values (ta,'English') returning id into s2;
  insert into public.sc_subjects(tenant_id, name) values (tb,'Maths') returning id into sb;

  perform set_config('role','authenticated', true);

  -- No assignments yet: a teacher may still enter any subject (nothing changes for schools that do not use this).
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role','authenticated')::text, true);
  r := public.sc_save_marks(s2, 1, jsonb_build_array(jsonb_build_object('enrollment_id', ea, 'mark', 70)));
  res := res || 'no assignments ' || case when (r->>'saved')::int = 1 then 'ok' else 'FAIL '||r::text end || '; ';
  begin insert into public.sc_teacher_subjects(user_id, subject_id) values (uc, s1); msg := 'inserted';
  exception when others then msg := 'denied'; end;
  res := res || 'staff assigns self ' || case when msg='denied' then 'ok' else 'FAIL' end || '; ';
  select count(*) into n from public.sc_mark_changes;
  res := res || 'staff reads log ' || case when n=0 then 'ok' else 'FAIL '||n end || '; ';

  -- Owner assigns Maths to the teacher; a teacher from another school cannot be assigned.
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  insert into public.sc_teacher_subjects(user_id, subject_id) values (uc, s1);
  begin insert into public.sc_teacher_subjects(user_id, subject_id) values (ub, s1); msg := 'inserted';
  exception when others then msg := 'denied'; end;
  res := res || 'assign other school user ' || case when msg='denied' then 'ok' else 'FAIL' end || '; ';
  begin insert into public.sc_teacher_subjects(user_id, subject_id) values (uc, sb); msg := 'inserted';
  exception when others then msg := 'denied'; end;
  res := res || 'assign other school subject ' || case when msg='denied' then 'ok' else 'FAIL' end || '; ';
  begin insert into public.sc_mark_changes(enrollment_id, subject_id, term, new_mark) values (ea, s1, 1, 1); msg := 'inserted';
  exception when others then msg := 'denied'; end;
  res := res || 'forge log row ' || case when msg='denied' then 'ok' else 'FAIL' end || '; ';

  -- Teacher: own subject saves, other subject refused.
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role','authenticated')::text, true);
  r := public.sc_save_marks(s1, 1, jsonb_build_array(jsonb_build_object('enrollment_id', ea, 'mark', 55)));
  res := res || 'own subject ' || case when (r->>'saved')::int = 1 then 'ok' else 'FAIL '||r::text end || '; ';
  begin perform public.sc_save_marks(s2, 1, jsonb_build_array(jsonb_build_object('enrollment_id', ea, 'mark', 80))); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'other subject ' || case when msg='not_your_subject' then 'ok' else 'FAIL '||msg end || '; ';

  -- Owner changes the Maths mark (owners are never restricted) and sees the log with the old mark.
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  r := public.sc_save_marks(s1, 1, jsonb_build_array(jsonb_build_object('enrollment_id', ea, 'mark', 60)));
  res := res || 'owner change ' || case when (r->>'changed')::int = 1 then 'ok' else 'FAIL '||r::text end || '; ';
  r := public.sc_save_marks(s2, 1, jsonb_build_array(jsonb_build_object('enrollment_id', ea, 'mark', 70)));
  res := res || 'unchanged not logged ' || case when (r->>'changed')::int = 0 and (r->>'saved')::int = 0 then 'ok' else 'FAIL '||r::text end || '; ';
  select count(*) into n from public.sc_mark_changes;
  res := res || 'owner reads log ' || case when n=3 then 'ok' else 'FAIL '||n end || '; ';
  select old_mark into old from public.sc_mark_changes where subject_id = s1 and new_mark = 60;
  res := res || 'old mark kept ' || case when old = 55 then 'ok' else 'FAIL '||coalesce(old::text,'null') end || '; ';
  select count(*) into n from public.sc_mark_changes where changed_by = uc;
  res := res || 'who changed ' || case when n=2 then 'ok' else 'FAIL '||n end || '; ';

  -- Other school sees nothing.
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select count(*) into n from public.sc_mark_changes;
  res := res || 'B reads A log ' || case when n=0 then 'ok' else 'FAIL '||n end || '; ';
  select count(*) into n from public.sc_teacher_subjects;
  res := res || 'B reads A assignments ' || case when n=0 then 'ok' else 'FAIL '||n end || '; ';
  delete from public.sc_teacher_subjects;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  select count(*) into n from public.sc_teacher_subjects;
  res := res || 'B delete A assignments ' || case when n=1 then 'ok' else 'FAIL '||n end || '; ';

  raise exception 'RESULTS: %', res;
end $test$;
