-- sc_timetable test. Run AFTER the migration (or in one rolled-back block with it); it RAISES so everything rolls back.
do $t$
declare ua uuid := gen_random_uuid(); um uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ta uuid; tb uuid; c1 uuid; cb uuid; s1 uuid; s2 uuid; s3 uuid; sb uuid; r text := ''; msg text; k int; x record;
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@test.invalid' from unnest(array[ua, um, us, ub]) u;
  insert into public.tenants(name, vertical) values ('TT A','school') returning id into ta;
  insert into public.tenants(name, vertical) values ('TT B','school') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'A owner','owner'), (um, ta, 'A manager','manager'), (us, ta, 'Teacher Tola','staff'), (ub, tb, 'B owner','owner');
  insert into public.sc_classes(tenant_id, grade, section) values (ta, '5', 'A') returning id into c1;
  insert into public.sc_classes(tenant_id, grade, section) values (tb, '5', 'A') returning id into cb;
  insert into public.sc_subjects(tenant_id, name, grade) values (ta, 'Maths', null) returning id into s1;
  insert into public.sc_subjects(tenant_id, name, grade) values (ta, 'English', '5') returning id into s2;
  insert into public.sc_subjects(tenant_id, name, grade) values (ta, 'Physics', '9') returning id into s3;
  insert into public.sc_subjects(tenant_id, name, grade) values (tb, 'Maths', null) returning id into sb;
  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', um, 'role','authenticated')::text, true);
  k := public.sc_save_timetable(c1, jsonb_build_array(jsonb_build_object('weekday',0,'period',1,'subject',s1,'teacher',us), jsonb_build_object('weekday',0,'period',2,'subject',s2,'teacher_name',' Aster '), jsonb_build_object('weekday',4,'period',1,'subject',s1)));
  select string_agg(weekday || '.' || period || ' ' || coalesce(teacher_name,'-') || (teacher_id is not null)::text, ', ' order by weekday, period) into msg from public.sc_timetable_slots;
  r := r || 'saved=' || k || ' ' || msg || ' (expect 3 0.1 Teacher Tolatrue, 0.2 Asterfalse, 4.1 -false); ';
  k := public.sc_save_timetable(c1, jsonb_build_array(jsonb_build_object('weekday',1,'period',1,'subject',s2)));
  select count(*) into k from public.sc_timetable_slots;
  r := r || 'the new week replaces the old=' || k || ' (expect 1); ';
  for x in select * from (values
    ('subject of another grade', jsonb_build_array(jsonb_build_object('weekday',1,'period',2,'subject',s3)), 'bad_subject'),
    ('subject of another school', jsonb_build_array(jsonb_build_object('weekday',1,'period',2,'subject',sb)), 'bad_subject'),
    ('two lessons at once', jsonb_build_array(jsonb_build_object('weekday',1,'period',2,'subject',s1), jsonb_build_object('weekday',1,'period',2,'subject',s2)), 'bad_slots'),
    ('eighth day', jsonb_build_array(jsonb_build_object('weekday',7,'period',2,'subject',s1)), 'bad_slots'),
    ('no list', '{}'::jsonb, 'bad_slots')) v(label, slots, want) loop
    begin perform public.sc_save_timetable(c1, x.slots); msg := 'ok'; exception when others then msg := sqlerrm; end;
    r := r || x.label || '=' || msg || ' (expect ' || x.want || '); ';
  end loop;
  select count(*) into k from public.sc_timetable_slots;
  r := r || 'refused weeks changed nothing=' || k || ' (expect 1); ';
  begin perform public.sc_save_timetable(cb, '[]'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'class of another school=' || msg || ' (expect class_not_found); ';
  k := public.sc_save_lesson_times('[{"period":1,"starts":"08:00","ends":"08:45"},{"period":2,"starts":"08:45","ends":"09:30"}]');
  r := r || 'lesson times=' || k || ' (expect 2); ';
  begin perform public.sc_save_lesson_times('[{"period":1,"starts":"08:00","ends":"08:45"},{"period":2,"starts":"08:30","ends":"09:30"}]'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'lessons over each other=' || msg || ' (expect times_overlap); ';
  begin perform public.sc_save_lesson_times('[{"period":1,"starts":"09:00","ends":"08:45"}]'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'ends before it starts=' || msg || ' (expect bad_times); ';
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  select (select count(*) from public.sc_timetable_slots) * 10 + (select count(*) from public.sc_lesson_times) into k;
  r := r || 'teacher reads=' || k || ' (expect 12); ';
  begin perform public.sc_save_timetable(c1, '[]'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'teacher writes=' || msg || ' (expect forbidden); ';
  begin perform public.sc_save_lesson_times('[]'); msg := 'ok'; exception when others then msg := sqlerrm; end;
  r := r || 'teacher changes the hours=' || msg || ' (expect forbidden); ';
  begin delete from public.sc_timetable_slots; msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'delete past the function=' || msg || ' (expect denied); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select (select count(*) from public.sc_timetable_slots) + (select count(*) from public.sc_lesson_times) into k;
  r := r || 'other school sees=' || k || ' (expect 0); ';
  perform set_config('role','anon', true);
  begin perform 1 from public.sc_timetable_slots; msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'logged out reads=' || msg || ' (expect denied); ';
  begin perform public.sc_save_timetable(c1, '[]'); msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'logged out writes=' || msg || ' (expect denied)';
  perform set_config('role','postgres', true);
  raise exception 'RESULTS: %', r;
end $t$;
