-- sc_promote_students: move the whole school into the next academic year in one step.
-- The owner or a manager says, for each class, which class its students go to next year
-- (or that the class finishes school), and lists the students who repeat or leave.
-- New functions only. No table or core object is changed; no DROP.

create function private.sc_promote_students_impl(p_from_year integer, p_moves jsonb, p_repeat jsonb, p_leave jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.current_tenant();
  v_to integer := p_from_year + 1;
  v_repeat uuid[];
  v_leave uuid[];
  v_moves jsonb := '{}'::jsonb; -- from class id -> to class id (json null = finishes school)
  v_entry jsonb;
  v_from uuid; v_dest uuid; v_roll integer;
  r record;
  v_promoted int := 0; v_repeated int := 0; v_left int := 0; v_graduated int := 0;
  v_already int := 0; v_not_moved int := 0;
begin
  if v_tenant is null or private.current_app_role() not in ('owner', 'manager') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from_year is null or p_from_year < 2000 or p_from_year > 2099 then raise exception 'bad_year'; end if;
  if jsonb_typeof(coalesce(p_moves, 'null')) <> 'array' or jsonb_array_length(p_moves) > 300
     or jsonb_typeof(coalesce(p_repeat, '[]')) <> 'array' or jsonb_array_length(coalesce(p_repeat, '[]')) > 5000
     or jsonb_typeof(coalesce(p_leave, '[]')) <> 'array' or jsonb_array_length(coalesce(p_leave, '[]')) > 5000 then
    raise exception 'bad_input';
  end if;

  begin
    select coalesce(array_agg(x::uuid), '{}') into v_repeat from jsonb_array_elements_text(coalesce(p_repeat, '[]')) x;
    select coalesce(array_agg(x::uuid), '{}') into v_leave from jsonb_array_elements_text(coalesce(p_leave, '[]')) x;
  exception when others then raise exception 'bad_input';
  end;
  if v_repeat && v_leave then raise exception 'bad_input'; end if;

  -- Every class named must belong to this school.
  for v_entry in select * from jsonb_array_elements(p_moves) loop
    begin
      v_from := (v_entry->>'from')::uuid;
      v_dest := (v_entry->>'to')::uuid;
    exception when others then raise exception 'bad_input';
    end;
    if v_from is null
       or not exists (select 1 from public.sc_classes where tenant_id = v_tenant and id = v_from)
       or (v_dest is not null and not exists (select 1 from public.sc_classes where tenant_id = v_tenant and id = v_dest and active)) then
      raise exception 'class_not_found';
    end if;
    v_moves := v_moves || jsonb_build_object(v_from::text, coalesce(to_jsonb(v_dest::text), 'null'::jsonb));
  end loop;

  -- One promotion at a time per school.
  perform pg_advisory_xact_lock(hashtextextended('sc_promote:' || v_tenant::text, v_to));

  for r in
    select e.id, e.student_id, e.class_id
    from public.sc_enrollments e
    join public.sc_students s on s.tenant_id = e.tenant_id and s.id = e.student_id
    where e.tenant_id = v_tenant and e.academic_year = p_from_year and s.status = 'active'
    order by e.class_id, e.roll_no nulls last, s.full_name, e.id
  loop
    if exists (select 1 from public.sc_enrollments where tenant_id = v_tenant and student_id = r.student_id and academic_year = v_to) then
      v_already := v_already + 1;
      continue;
    end if;

    if r.id = any (v_leave) then
      update public.sc_students set status = 'left' where tenant_id = v_tenant and id = r.student_id;
      v_left := v_left + 1;
      continue;
    end if;

    if r.id = any (v_repeat) then
      v_dest := r.class_id;
      v_repeated := v_repeated + 1;
    elsif not (v_moves ? r.class_id::text) then
      v_not_moved := v_not_moved + 1;
      continue;
    elsif jsonb_typeof(v_moves -> r.class_id::text) = 'null' then
      update public.sc_students set status = 'graduated' where tenant_id = v_tenant and id = r.student_id;
      v_graduated := v_graduated + 1;
      continue;
    else
      v_dest := (v_moves ->> r.class_id::text)::uuid;
      v_promoted := v_promoted + 1;
    end if;

    -- Same lock as sc_add_student, so roll numbers never clash with a student added at the same time.
    perform pg_advisory_xact_lock(hashtextextended('sc_roll:' || v_dest::text, v_to));
    select coalesce(max(roll_no), 0) + 1 into v_roll from public.sc_enrollments
      where tenant_id = v_tenant and class_id = v_dest and academic_year = v_to;
    insert into public.sc_enrollments (tenant_id, student_id, class_id, academic_year, roll_no)
      values (v_tenant, r.student_id, v_dest, v_to, v_roll);
  end loop;

  return jsonb_build_object('promoted', v_promoted, 'repeated', v_repeated, 'left', v_left, 'graduated', v_graduated,
                            'already', v_already, 'not_moved', v_not_moved, 'to_year', v_to);
end
$$;

revoke all on function private.sc_promote_students_impl(integer, jsonb, jsonb, jsonb) from public, anon;
grant execute on function private.sc_promote_students_impl(integer, jsonb, jsonb, jsonb) to authenticated;

create function public.sc_promote_students(p_from_year integer, p_moves jsonb, p_repeat jsonb default '[]', p_leave jsonb default '[]')
returns jsonb language sql security invoker set search_path = public, private
as $$ select private.sc_promote_students_impl(p_from_year, p_moves, p_repeat, p_leave) $$;

revoke all on function public.sc_promote_students(integer, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.sc_promote_students(integer, jsonb, jsonb, jsonb) to authenticated;
