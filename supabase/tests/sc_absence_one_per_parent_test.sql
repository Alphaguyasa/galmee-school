-- Rollback test for 20261206124500_sc_absence_one_per_parent.sql. Run with `execute_sql` as ONE statement.
-- Applies the migration, runs the checks, then RAISES so everything (DDL included) rolls back.
do $test$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ta uuid; tb uuid; tc uuid; cz uuid; gk uuid; k1 uuid; k2 uuid; ek1 uuid; ek2 uuid; cx uuid; cy uuid; gg uuid; gh uuid;
  st1 uuid; st2 uuid; st3 uuid; st4 uuid; st5 uuid;
  e1 uuid; e2 uuid; e3 uuid; e4 uuid; e5 uuid;
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  r jsonb; n int; b text; res text := '';
begin
  execute $mig$-- sc_absence_one_per_parent: at most one absence SMS per parent per day.
-- Brothers and sisters absent in the same save are named in one message ("A and B");
-- a parent already told today about one child gets no second SMS for another child
-- (the absence is still recorded in sc_absence_notices). Everything else is unchanged.
-- New version of private.sc_save_attendance_impl only; no table, no core object, no DROP.

create or replace function private.sc_save_attendance_impl(p_day date, p_marks jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private'
as $function$
declare
  v_tenant uuid := private.current_tenant();
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_may_change boolean;
  v_entry jsonb; v_enr uuid; v_status text; v_old text;
  v_saved int := 0; v_changed int := 0; v_locked int := 0; v_sms int := 0;
  v_absent uuid[] := '{}';
  v_school text; v_lang text; v_and text;
  r record; v_phone text; v_body text; v_names text; v_count int; v_all_f boolean;
begin
  if v_tenant is null then raise exception 'not_authenticated'; end if;
  if p_day is null or p_day > v_today then raise exception 'bad_day'; end if;
  if p_marks is null or jsonb_typeof(p_marks) <> 'array' or jsonb_array_length(p_marks) > 300 then
    raise exception 'bad_status';
  end if;
  v_may_change := p_day = v_today
    or private.current_app_role() = any (array['owner'::user_role, 'manager'::user_role]);

  for v_entry in select * from jsonb_array_elements(p_marks) loop
    begin
      v_enr := (v_entry->>'enrollment_id')::uuid;
    exception when others then raise exception 'bad_status';
    end;
    v_status := v_entry->>'status';
    if v_enr is null or v_status is null or v_status not in ('present','absent','late','excused') then
      raise exception 'bad_status';
    end if;
    if not exists (select 1 from public.sc_enrollments where tenant_id = v_tenant and id = v_enr) then
      raise exception 'enrollment_not_found';
    end if;

    select status into v_old from public.sc_attendance
      where tenant_id = v_tenant and enrollment_id = v_enr and day = p_day
      for update;
    if not found then
      insert into public.sc_attendance(tenant_id, enrollment_id, day, status)
        values (v_tenant, v_enr, p_day, v_status)
        on conflict (tenant_id, enrollment_id, day) do nothing;
      v_saved := v_saved + 1;
      if v_status = 'absent' then v_absent := v_absent || v_enr; end if;
    elsif v_old = v_status then
      null;
    elsif v_may_change then
      update public.sc_attendance set status = v_status
        where tenant_id = v_tenant and enrollment_id = v_enr and day = p_day;
      v_changed := v_changed + 1;
      if v_status = 'absent' then v_absent := v_absent || v_enr; end if;
    else
      v_locked := v_locked + 1;
    end if;
  end loop;

  if p_day = v_today and cardinality(v_absent) > 0 then
    select t.name, coalesce(t.default_lang, 'am') into v_school, v_lang from public.tenants t where t.id = v_tenant;
    v_and := case v_lang when 'om' then ' fi ' when 'en' then ' and ' else ' እና ' end;

    -- One message per parent: children absent in this save are grouped by parent.
    for r in
      select s.guardian_id, min(g.phone) as phone,
             array_agg(e.id order by s.full_name, e.id) as enrollments
      from public.sc_enrollments e
      join public.sc_students s on s.tenant_id = e.tenant_id and s.id = e.student_id
      left join public.sc_guardians g on g.tenant_id = s.tenant_id and g.id = s.guardian_id
      where e.tenant_id = v_tenant and e.id = any (v_absent)
      group by s.guardian_id, case when s.guardian_id is null then e.id end
    loop
      v_phone := regexp_replace(coalesce(r.phone, ''), '[\s-]', '', 'g');
      continue when r.guardian_id is null or v_phone !~ '^\+?[0-9]{9,15}$';

      -- Parent already told today about another child: record these absences, no second SMS.
      if exists (
        select 1 from public.sc_absence_notices n
        join public.sc_enrollments e2 on e2.tenant_id = n.tenant_id and e2.id = n.enrollment_id
        join public.sc_students s2 on s2.tenant_id = e2.tenant_id and s2.id = e2.student_id
        where n.tenant_id = v_tenant and n.day = p_day and s2.guardian_id = r.guardian_id
          and not (n.enrollment_id = any (r.enrollments))
      ) then
        insert into public.sc_absence_notices (tenant_id, enrollment_id, day)
          select v_tenant, x, p_day from unnest(r.enrollments) x
          on conflict (tenant_id, enrollment_id, day) do nothing;
        continue;
      end if;

      -- Children not yet told about today (absent -> present -> absent sends nothing twice).
      with ins as (
        insert into public.sc_absence_notices (tenant_id, enrollment_id, day)
          select v_tenant, x, p_day from unnest(r.enrollments) x
          on conflict (tenant_id, enrollment_id, day) do nothing
          returning enrollment_id
      )
      select string_agg(s.full_name, v_and order by s.full_name), count(*), bool_and(s.gender = 'f')
        into v_names, v_count, v_all_f
      from ins
      join public.sc_enrollments e on e.tenant_id = v_tenant and e.id = ins.enrollment_id
      join public.sc_students s on s.tenant_id = e.tenant_id and s.id = e.student_id;
      continue when coalesce(v_count, 0) = 0;

      v_body := case v_lang
        when 'om' then v_school || ': ' || v_names || ' har''a mana barumsaa hin dhufne. Gaaffii yoo qabaattan mana barumsaa bilbilaa.'
        when 'en' then v_school || ': ' || v_names || case when v_count > 1 then ' were' else ' was' end
             || ' marked absent today. Please call the school if you have questions.'
        else v_school || '፡ ' || v_names || ' ዛሬ ትምህርት ቤት '
             || case when v_count > 1 then 'አልተገኙም' when v_all_f then 'አልተገኘችም' else 'አልተገኘም' end
             || '። ጥያቄ ካለዎት ትምህርት ቤቱን ይደውሉ።'
      end;
      begin
        perform private.bot_queue_notification(v_tenant, 'sms', v_phone, v_body);
        v_sms := v_sms + 1;
      exception when others then
        null;
      end;
    end loop;
  end if;

  return jsonb_build_object('saved', v_saved, 'changed', v_changed, 'locked', v_locked, 'sms', v_sms);
end $function$;
$mig$;

  insert into auth.users(id, aud, role, email) values
    (ua,'authenticated','authenticated','sc-ab-a@test.invalid'), (ub,'authenticated','authenticated','sc-ab-b@test.invalid'),
    (uc,'authenticated','authenticated','sc-ab-c@test.invalid');
  insert into public.tenants(name, vertical, default_lang) values ('AB School','school','en') returning id into ta;
  insert into public.tenants(name, vertical, default_lang) values ('AB Other','school','am') returning id into tb;
  insert into public.tenants(name, vertical, default_lang) values ('AB Amharic','school','am') returning id into tc;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'A owner','owner'), (ub, tb, 'B owner','owner'), (uc, tc, 'C owner','owner');
  insert into public.sc_classes(tenant_id, grade) values (tc,'Grade 2') returning id into cz;
  insert into public.sc_guardians(tenant_id, full_name, phone) values (tc,'Parent K','0911000003') returning id into gk;
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (tc,'Abel', gk) returning id into k1;
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (tc,'Bethel', gk) returning id into k2;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (tc, k1, cz, 2019) returning id into ek1;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (tc, k2, cz, 2019) returning id into ek2;
  insert into public.sc_classes(tenant_id, grade) values (ta,'Grade 1') returning id into cx;
  insert into public.sc_classes(tenant_id, grade) values (ta,'Grade 4') returning id into cy;
  insert into public.sc_guardians(tenant_id, full_name, phone) values (ta,'Parent G','0911000001') returning id into gg;
  insert into public.sc_guardians(tenant_id, full_name, phone) values (ta,'Parent H','0911000002') returning id into gh;
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (ta,'Abel', gg) returning id into st1;
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (ta,'Bethel', gg) returning id into st2;
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (ta,'Chaltu', gg) returning id into st3;
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (ta,'Dawit', gh) returning id into st4;
  insert into public.sc_students(tenant_id, full_name) values (ta,'Eyob') returning id into st5;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, st1, cx, 2019) returning id into e1;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, st2, cx, 2019) returning id into e2;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, st3, cy, 2019) returning id into e3;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, st4, cx, 2019) returning id into e4;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, st5, cx, 2019) returning id into e5;

  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);

  -- Class X: twins of parent G, Dawit of parent H, Eyob without a parent, all absent.
  r := public.sc_save_attendance(v_today, jsonb_build_array(
    jsonb_build_object('enrollment_id', e1, 'status', 'absent'), jsonb_build_object('enrollment_id', e2, 'status', 'absent'),
    jsonb_build_object('enrollment_id', e4, 'status', 'absent'), jsonb_build_object('enrollment_id', e5, 'status', 'absent')));
  res := res || 'one per parent ' || case when (r->>'sms')::int = 2 and (r->>'saved')::int = 4 then 'ok' else 'FAIL '||r::text end || '; ';
  perform set_config('role','postgres', true);
  select count(*), max(body) filter (where to_addr = '0911000001') into n, b from public.notifications where tenant_id = ta and channel = 'sms';
  res := res || 'rows ' || case when n = 2 then 'ok' else 'FAIL '||n end || '; ';
  res := res || 'twins named ' || case when b = 'AB School: Abel and Bethel were marked absent today. Please call the school if you have questions.' then 'ok' else 'FAIL '||coalesce(b,'null') end || '; ';
  select body into b from public.notifications where tenant_id = ta and to_addr = '0911000002';
  res := res || 'single ' || case when b like 'AB School: Dawit was marked absent today.%' then 'ok' else 'FAIL '||coalesce(b,'null') end || '; ';
  perform set_config('role','authenticated', true);

  -- Class Y later: parent G's third child absent -> recorded, no second SMS.
  r := public.sc_save_attendance(v_today, jsonb_build_array(jsonb_build_object('enrollment_id', e3, 'status', 'absent')));
  res := res || 'sibling other class ' || case when (r->>'sms')::int = 0 then 'ok' else 'FAIL '||r::text end || '; ';
  perform set_config('role','postgres', true);
  select count(*) into n from public.sc_absence_notices where tenant_id = ta and enrollment_id = e3 and day = v_today;
  res := res || 'still recorded ' || case when n = 1 then 'ok' else 'FAIL '||n end || '; ';
  perform set_config('role','authenticated', true);

  -- Absent -> present -> absent: nothing sent again.
  r := public.sc_save_attendance(v_today, jsonb_build_array(jsonb_build_object('enrollment_id', e4, 'status', 'present')));
  r := public.sc_save_attendance(v_today, jsonb_build_array(jsonb_build_object('enrollment_id', e4, 'status', 'absent')));
  res := res || 'no repeat ' || case when (r->>'sms')::int = 0 and (r->>'changed')::int = 1 then 'ok' else 'FAIL '||r::text end || '; ';

  -- A past day never sends.
  r := public.sc_save_attendance(v_today - 1, jsonb_build_array(jsonb_build_object('enrollment_id', e1, 'status', 'absent')));
  res := res || 'past day ' || case when (r->>'sms')::int = 0 and (r->>'saved')::int = 1 then 'ok' else 'FAIL '||r::text end || '; ';

  perform set_config('role','postgres', true);
  select count(*) into n from public.notifications where tenant_id = ta and channel = 'sms';
  res := res || 'total ' || case when n = 2 then 'ok' else 'FAIL '||n end || '; ';

  -- Amharic plural wording (a school whose language is Amharic), and another school cannot save for this one.
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role','authenticated')::text, true);
  r := public.sc_save_attendance(v_today, jsonb_build_array(
    jsonb_build_object('enrollment_id', ek1, 'status', 'absent'), jsonb_build_object('enrollment_id', ek2, 'status', 'absent')));
  perform set_config('role','postgres', true);
  select count(*) into n from public.notifications where tenant_id = tc and to_addr = '0911000003'
    and body = 'AB Amharic፡ Abel እና Bethel ዛሬ ትምህርት ቤት አልተገኙም። ጥያቄ ካለዎት ትምህርት ቤቱን ይደውሉ።';
  res := res || 'amharic plural ' || case when n = 1 then 'ok' else 'FAIL '||n end || '; ';
  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  begin
    perform public.sc_save_attendance(v_today, jsonb_build_array(jsonb_build_object('enrollment_id', e1, 'status', 'absent')));
    b := 'ran';
  exception when others then b := sqlerrm; end;
  res := res || 'other school ' || case when b = 'enrollment_not_found' then 'ok' else 'FAIL '||b end || '; ';

  raise exception 'RESULTS: %', res;
end $test$;
