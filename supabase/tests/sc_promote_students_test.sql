-- Rollback test for 20261206123000_sc_promote_students.sql. Run with `execute_sql` as ONE statement.
-- Applies the migration, runs the checks, then RAISES so everything (DDL included) rolls back.
do $test$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ta uuid; tb uuid; g1a uuid; g1b uuid; g1c uuid; g2a uuid; g3a uuid; old uuid; cb uuid;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; s5 uuid; s6 uuid; s7 uuid; s8 uuid; s9 uuid; s10 uuid; sbx uuid;
  e6 uuid; e7 uuid; eb uuid;
  moves jsonb; r jsonb; n int; m int; res text := ''; msg text; st text;
begin
  execute $mig$-- sc_promote_students: move the whole school into the next academic year in one step.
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
$mig$;

  insert into auth.users(id, aud, role, email) values
    (ua,'authenticated','authenticated','sc-pr-a@test.invalid'),
    (ub,'authenticated','authenticated','sc-pr-b@test.invalid'),
    (uc,'authenticated','authenticated','sc-pr-c@test.invalid');
  insert into public.tenants(name, vertical) values ('PR School A','school') returning id into ta;
  insert into public.tenants(name, vertical) values ('PR School B','school') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values
    (ua, ta, 'A owner','owner'), (ub, tb, 'B owner','owner'), (uc, ta, 'A teacher','staff');
  insert into public.sc_classes(tenant_id, grade, section) values (ta,'Grade 1','A') returning id into g1a;
  insert into public.sc_classes(tenant_id, grade, section) values (ta,'Grade 1','B') returning id into g1b;
  insert into public.sc_classes(tenant_id, grade, section) values (ta,'Grade 1','C') returning id into g1c;
  insert into public.sc_classes(tenant_id, grade, section) values (ta,'Grade 2','A') returning id into g2a;
  insert into public.sc_classes(tenant_id, grade, section) values (ta,'Grade 3','A') returning id into g3a;
  insert into public.sc_classes(tenant_id, grade, section, active) values (ta,'Old','A', false) returning id into old;
  insert into public.sc_classes(tenant_id, grade) values (tb,'Grade 1') returning id into cb;

  insert into public.sc_students(tenant_id, full_name) values (ta,'S one') returning id into s1;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S two') returning id into s2;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S three') returning id into s3;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S four') returning id into s4;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S five') returning id into s5;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S six') returning id into s6;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S seven') returning id into s7;
  insert into public.sc_students(tenant_id, full_name, status) values (ta,'S eight','left') returning id into s8;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S nine') returning id into s9;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S ten') returning id into s10;
  insert into public.sc_students(tenant_id, full_name) values (tb,'B student') returning id into sbx;

  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values
    (ta, s1, g1a, 2018, 1), (ta, s2, g1a, 2018, 2), (ta, s3, g1b, 2018, 1), (ta, s4, g2a, 2018, 1),
    (ta, s5, g3a, 2018, 1), (ta, s8, g1a, 2018, 4), (ta, s9, g1a, 2018, 5), (ta, s10, g1c, 2018, 1);
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (ta, s6, g1a, 2018, 3) returning id into e6;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (ta, s7, g2a, 2018, 2) returning id into e7;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (ta, s9, g2a, 2019, 1);
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (tb, sbx, cb, 2018, 1) returning id into eb;

  moves := jsonb_build_array(
    jsonb_build_object('from', g1a, 'to', g2a), jsonb_build_object('from', g1b, 'to', g2a),
    jsonb_build_object('from', g2a, 'to', g3a), jsonb_build_object('from', g3a, 'to', null));

  perform set_config('role','authenticated', true);

  -- Staff may not promote.
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role','authenticated')::text, true);
  begin perform public.sc_promote_students(2018, moves); msg := 'ran';
  exception when others then msg := sqlstate; end;
  res := res || 'staff ' || case when msg='42501' then 'ok' else 'FAIL '||msg end || '; ';

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  begin perform public.sc_promote_students(2018, moves || jsonb_build_array(jsonb_build_object('from', g1c, 'to', cb))); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'other school class ' || case when msg='class_not_found' then 'ok' else 'FAIL '||msg end || '; ';
  begin perform public.sc_promote_students(2018, moves || jsonb_build_array(jsonb_build_object('from', g1c, 'to', old))); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'inactive class ' || case when msg='class_not_found' then 'ok' else 'FAIL '||msg end || '; ';
  begin perform public.sc_promote_students(2018, moves, jsonb_build_array(e6), jsonb_build_array(e6)); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'repeat and leave ' || case when msg='bad_input' then 'ok' else 'FAIL '||msg end || '; ';
  begin perform public.sc_promote_students(2018, '{}'::jsonb); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'moves not array ' || case when msg='bad_input' then 'ok' else 'FAIL '||msg end || '; ';

  r := public.sc_promote_students(2018, moves, jsonb_build_array(e6), jsonb_build_array(e7, eb));
  res := res || 'counts ' || case when r = jsonb_build_object('promoted',4,'repeated',1,'left',1,'graduated',1,'already',1,'not_moved',1,'to_year',2019)
    then 'ok' else 'FAIL '||r::text end || '; ';
  select class_id into cb from public.sc_enrollments where student_id = s6 and academic_year = 2019;
  res := res || 'repeater stays ' || case when cb = g1a then 'ok' else 'FAIL' end || '; ';
  select class_id into cb from public.sc_enrollments where student_id = s4 and academic_year = 2019;
  res := res || 'moved up ' || case when cb = g3a then 'ok' else 'FAIL' end || '; ';
  select status into st from public.sc_students where id = s5;
  res := res || 'graduated ' || case when st = 'graduated' then 'ok' else 'FAIL '||st end || '; ';
  select status into st from public.sc_students where id = s7;
  res := res || 'left ' || case when st = 'left' then 'ok' else 'FAIL '||st end || '; ';
  select count(*) into n from public.sc_enrollments where student_id in (s5, s7, s8, s10) and academic_year = 2019;
  res := res || 'no new year for out ' || case when n = 0 then 'ok' else 'FAIL '||n end || '; ';
  select count(*), count(distinct roll_no) into n, m from public.sc_enrollments where class_id = g2a and academic_year = 2019;
  res := res || 'rolls ' || case when n = 4 and m = 4 then 'ok' else 'FAIL '||n||'/'||m end || '; ';
  select roll_no into n from public.sc_enrollments where student_id = s9 and academic_year = 2019;
  res := res || 'existing roll kept ' || case when n = 1 then 'ok' else 'FAIL '||n end || '; ';

  -- Safe to repeat.
  r := public.sc_promote_students(2018, moves);
  res := res || 'repeat run ' || case when (r->>'promoted')::int = 0 and (r->>'already')::int = 6 and (r->>'not_moved')::int = 1 then 'ok' else 'FAIL '||r::text end || '; ';

  -- Other school: untouched, and its own call sees nothing of A.
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select status into st from public.sc_students where id = sbx;
  res := res || 'B student untouched ' || case when st = 'active' then 'ok' else 'FAIL '||coalesce(st,'null') end || '; ';
  begin perform public.sc_promote_students(2018, moves); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'B uses A classes ' || case when msg='class_not_found' then 'ok' else 'FAIL '||msg end || '; ';
  r := public.sc_promote_students(2018, '[]'::jsonb);
  res := res || 'B empty moves ' || case when (r->>'not_moved')::int = 1 and (r->>'promoted')::int = 0 then 'ok' else 'FAIL '||r::text end || '; ';

  raise exception 'RESULTS: %', res;
end $test$;
