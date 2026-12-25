-- Every message to a parent goes to Telegram when the parent is there. Run AFTER core_bot_26 and sc_report_card_safe_text; it RAISES so everything rolls back.
do $t$
declare ua uuid := gen_random_uuid(); ta uuid; tb uuid; cl uuid; g1 uuid; g2 uuid; gb uuid; s1 uuid; s2 uuid; e1 uuid; e2 uuid; pl uuid; i1 uuid; i2 uuid; sj uuid; a jsonb; x jsonb; r text := ''; t text; m record;
begin
  insert into auth.users(id, aud, role, email) values (ua, 'authenticated', 'authenticated', 'tg-a@test.invalid');
  insert into public.tenants(name, vertical, default_lang) values ('A & B School', 'school', 'en') returning id into ta;
  insert into public.tenants(name, vertical) values ('Other', 'school') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'Owner', 'owner');
  insert into public.sc_classes(tenant_id, grade, section) values (ta, '1', 'A') returning id into cl;
  insert into public.sc_guardians(tenant_id, full_name, phone, relation, telegram_chat_id) values (ta, 'On Telegram', '+251900000001', 'mother', '555111') returning id into g1;
  insert into public.sc_guardians(tenant_id, full_name, phone, relation) values (ta, 'By SMS', '+251900000002', 'father') returning id into g2;
  -- the same number in another school, on Telegram there: must not matter here
  insert into public.sc_guardians(tenant_id, full_name, phone, relation, telegram_chat_id) values (tb, 'Elsewhere', '+251900000002', 'father', '999999') returning id into gb;
  insert into public.bot_links(tenant_id, kind, guardian_id, chat_id) values (ta, 'guardian', g1, '555111'), (tb, 'guardian', gb, '999999');
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (ta, 'Sara <S>', g1) returning id into s1;
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (ta, 'Tola', g2) returning id into s2;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, s1, cl, 2019) returning id into e1;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, s2, cl, 2019) returning id into e2;
  insert into public.sc_fee_plans(tenant_id, name, period, amount) values (ta, 'Tuition', 'monthly', 1000) returning id into pl;
  insert into public.sc_fee_invoices(tenant_id, enrollment_id, fee_plan_id, period_key, description, amount) values (ta, e1, pl, '2019-04', 'Tuition', 1000) returning id into i1;
  insert into public.sc_fee_invoices(tenant_id, enrollment_id, fee_plan_id, period_key, description, amount) values (ta, e2, pl, '2019-04', 'Tuition', 1000) returning id into i2;
  insert into public.sc_subjects(tenant_id, name) values (ta, 'Maths') returning id into sj;
  insert into public.sc_grades(tenant_id, enrollment_id, subject_id, term, mark) values (ta, e1, sj, 1, 80), (ta, e2, sj, 1, 70);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  a := public.sc_record_fee_payment(i1, 600, 'cash', null, gen_random_uuid());
  perform public.sc_record_fee_payment(i2, 400, 'cash', null, gen_random_uuid());
  perform set_config('role', 'postgres', true);
  select * into m from public.notifications where tenant_id = ta and channel = 'telegram';
  r := r || 'payment to telegram=' || (m.to_addr = '555111' and position('Receipt no. ' || (a ->> 'receipt_no') in m.body) > 0) || ' (expect true); safe names=' || (position('A &amp; B School' in m.body) > 0 and position('Sara &lt;S&gt;' in m.body) > 0) || ' (expect true); ';
  select * into m from public.notifications where tenant_id = ta and channel = 'sms';
  r := r || 'payment by sms=' || m.to_addr || ' (expect +251900000002); sms as written=' || (position('A & B School' in m.body) > 0) || ' (expect true); ';

  perform set_config('role', 'authenticated', true);
  x := public.sc_queue_fee_reminders(cl, '2019-04');
  perform set_config('role', 'postgres', true);
  select count(*) filter (where channel = 'telegram') || '/' || count(*) filter (where channel = 'sms') into t from public.notifications where tenant_id = ta and body like '%Reminder%';
  r := r || 'reminders=' || (x ->> 'queued') || ':' || t || ' (expect 2:1/1); ';

  perform set_config('role', 'authenticated', true);
  x := public.sc_save_attendance((now() at time zone 'Africa/Addis_Ababa')::date, jsonb_build_array(jsonb_build_object('enrollment_id', e1, 'status', 'absent'), jsonb_build_object('enrollment_id', e2, 'status', 'absent')));
  perform set_config('role', 'postgres', true);
  select count(*) filter (where channel = 'telegram') || '/' || count(*) filter (where channel = 'sms') into t from public.notifications where tenant_id = ta and body like '%marked absent%';
  r := r || 'absent=' || (x ->> 'sms') || ':' || t || ' (expect 2:1/1); ';

  perform set_config('role', 'authenticated', true);
  perform public.sc_cancel_receipt((a ->> 'receipt_id')::uuid, 'Wrong child');
  perform set_config('role', 'postgres', true);
  select string_agg(channel, ',') into t from public.notifications where tenant_id = ta and body like '%was cancelled%';
  r := r || 'cancelled receipt=' || t || ' (expect telegram); ';

  perform set_config('role', 'authenticated', true);
  x := public.sc_queue_report_card_notices(cl, 2019, 1::smallint);
  perform set_config('role', 'postgres', true);
  select body into t from public.notifications where tenant_id = ta and channel = 'telegram' and body like '%report card%';
  r := r || 'report cards=' || (x ->> 'telegram') || '/' || (x ->> 'sms') || ' (expect 1/1); report card safe=' || (position('Sara &lt;S&gt;' in t) > 0) || ' (expect true); ';

  r := r || 'other school untouched=' || (select count(*) from public.notifications where to_addr = '999999') || ' (expect 0); ';
  raise exception 'RESULTS: %', r;
end $t$;
