-- sc_owner_summary test. Run with Supabase `execute_sql` after the migration (or wrapped with it in one block);
-- it RAISES so everything rolls back. Uses the existing demo owners (no auth.users writes) and compares
-- before/after, so demo data already in the school is fine.
do $$
declare
  ts uuid := '02f0ef3d-cbe1-42df-b84c-7cb9cfe85317';  -- Galmee School Demo
  us uuid := '44893152-2818-48a7-b4fd-dfe9bcdbf32e';  -- its owner
  up uuid := 'b2a3e6ed-0def-44d1-89da-37d08f451de2';  -- Galmee Pharmacy Demo owner
  cls uuid; plan uuid; s1 uuid; s2 uuid; e1 uuid; e2 uuid; i1 uuid; i2 uuid;
  b record; x record; r text := '';
  today date := (now() at time zone 'Africa/Addis_Ababa')::date;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true);
  select * into b from public.sc_owner_summary;
  r := r || 'rows=' || (select count(*) from public.sc_owner_summary) || ' (expect 1); ';
  r := r || 'day=' || (b.day = today) || ' (expect true); ';

  perform set_config('role', 'postgres', true);
  insert into public.sc_classes(tenant_id, grade, section) values (ts, 'T9', 'Z') returning id into cls;
  insert into public.sc_fee_plans(tenant_id, name, amount) values (ts, 'Test plan', 500) returning id into plan;
  insert into public.sc_students(tenant_id, full_name) values (ts, 'Test One') returning id into s1;
  insert into public.sc_students(tenant_id, full_name) values (ts, 'Test Two') returning id into s2;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (ts, s1, cls, 2018, 901) returning id into e1;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (ts, s2, cls, 2018, 902) returning id into e2;
  insert into public.sc_fee_invoices(tenant_id, enrollment_id, fee_plan_id, period_key, description, amount, due_date)
    values (ts, e1, plan, '2018-T4', 'Test fee', 500, today - 3) returning id into i1;
  insert into public.sc_fee_invoices(tenant_id, enrollment_id, fee_plan_id, period_key, description, amount, due_date)
    values (ts, e2, plan, '2018-T4', 'Test fee', 500, today + 10) returning id into i2;
  insert into public.sc_attendance(tenant_id, enrollment_id, day, status) values (ts, e1, today, 'present'), (ts, e2, today, 'absent');

  perform set_config('role', 'authenticated', true);
  perform public.sc_record_fee_payment(i1, 200, 'cash', null, gen_random_uuid());
  perform public.sc_record_fee_payment(i2, 150, 'telebirr', 'TX1', gen_random_uuid());
  select * into x from public.sc_owner_summary;
  r := r || 'tx+' || (x.tx_count - b.tx_count) || ' sales+' || (x.sales_total - b.sales_total) || ' cash+' || (x.cash_total - b.cash_total)
       || ' credit=' || x.credit_total || ' (expect tx+2 sales+350.00 cash+200.00 credit=0.00); ';
  r := r || 'owed+' || (x.owed_total - b.owed_total) || ' attention+' || (x.attention_count - b.attention_count)
       || ' (expect owed+650.00 attention+1); ';
  r := r || 'telebirr+' || ((x.extra->>'telebirr_total')::numeric - (b.extra->>'telebirr_total')::numeric)
       || ' overdue+' || ((x.extra->>'overdue_total')::numeric - (b.extra->>'overdue_total')::numeric)
       || ' unpaid+' || ((x.extra->>'unpaid_students')::int - (b.extra->>'unpaid_students')::int)
       || ' present+' || ((x.extra->>'present_today')::int - (b.extra->>'present_today')::int)
       || ' absent+' || ((x.extra->>'absent_today')::int - (b.extra->>'absent_today')::int)
       || ' (expect telebirr+150.00 overdue+300.00 unpaid+2 present+1 absent+1); ';
  r := r || 'no names=' || (x.extra::text not like '%Test One%') || ' (expect true); ';

  perform set_config('request.jwt.claims', json_build_object('sub', up, 'role', 'authenticated')::text, true);
  r := r || 'pharmacy owner sees school=' || (select count(*) from public.sc_owner_summary) || ' (expect 0); ';

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform 1 from public.sc_owner_summary;
    r := r || 'anon=allowed (expect permission denied); ';
  exception when insufficient_privilege then r := r || 'anon=permission denied (expect permission denied); ';
  end;
  perform set_config('role', 'postgres', true);
  r := r || 'authenticated may write=' || (has_table_privilege('authenticated', 'public.sc_owner_summary', 'UPDATE')
       or has_table_privilege('authenticated', 'public.sc_owner_summary', 'INSERT')) || ' (expect false); ';
  raise exception 'SC_SUMMARY_TEST_RESULTS: %', r;
end $$;
