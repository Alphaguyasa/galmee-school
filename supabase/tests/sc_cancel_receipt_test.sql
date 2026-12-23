-- sc_cancel_receipt test. Run AFTER the migration (or in one rolled-back block with it); it RAISES so everything rolls back.
do $t$
declare ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ta uuid; tb uuid; cl uuid; st uuid; en uuid; pl uuid; iv uuid; g uuid;
  a jsonb; b jsonb; x jsonb; y jsonb; r text := ''; msg text; n numeric; o record;
begin
  insert into auth.users(id, aud, role, email) values (ua,'authenticated','authenticated','can-a@test.invalid'),(us,'authenticated','authenticated','can-s@test.invalid'),(ub,'authenticated','authenticated','can-b@test.invalid');
  insert into public.tenants(name, vertical) values ('CAN A','school') returning id into ta;
  insert into public.tenants(name, vertical) values ('CAN B','school') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'A owner','owner'), (us, ta, 'A clerk','staff'), (ub, tb, 'B owner','owner');
  insert into public.sc_classes(tenant_id, grade, section) values (ta, '1', 'A') returning id into cl;
  insert into public.sc_guardians(tenant_id, full_name, phone, relation) values (ta, 'Parent', '+251900000001', 'mother') returning id into g;
  insert into public.sc_students(tenant_id, full_name, guardian_id) values (ta, 'Child', g) returning id into st;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, st, cl, 2019) returning id into en;
  insert into public.sc_fee_plans(tenant_id, name, period, amount) values (ta, 'Tuition', 'monthly', 1000) returning id into pl;
  insert into public.sc_fee_invoices(tenant_id, enrollment_id, fee_plan_id, period_key, description, amount) values (ta, en, pl, '2019-04', 'Tuition', 1000) returning id into iv;

  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  a := public.sc_record_fee_payment(iv, 600, 'cash', null, gen_random_uuid());
  b := public.sc_record_fee_payment(iv, 400, 'telebirr', null, gen_random_uuid());
  begin perform public.sc_cancel_receipt((a ->> 'receipt_id')::uuid, 'Wrong child'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || 'staff=' || msg;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  begin perform public.sc_cancel_receipt((a ->> 'receipt_id')::uuid, ' x '); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' reason=' || msg;
  begin perform public.sc_cancel_receipt(gen_random_uuid(), 'Wrong child'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' unknown=' || msg;
  x := public.sc_cancel_receipt((a ->> 'receipt_id')::uuid, ' Wrong child ');
  y := public.sc_cancel_receipt((a ->> 'receipt_id')::uuid, 'Again');
  r := r || ' cancelled=' || (x ->> 'amount') || '/' || (x ->> 'replayed') || ' twice=' || (y ->> 'amount') || '/' || (y ->> 'replayed');
  select paid || '/' || status into msg from public.sc_fee_invoices where id = iv; r := r || ' bill=' || msg;
  select reason || '/' || method || '/' || full_name || '/' || receipt_no into msg from public.sc_cancellation_details; r := r || ' detail=' || msg;
  select count(*) into n from public.sc_fee_receipts; r := r || ' receipts_kept=' || n;
  a := public.sc_record_fee_payment(iv, 600, 'cash', null, gen_random_uuid()); r := r || ' paid_again=' || (a ->> 'receipt_no') || '/' || (a ->> 'remaining');
  select * into o from public.sc_owner_summary where tenant_id = ta;
  r := r || ' summary=' || o.tx_count || '/' || o.sales_total || '/' || o.cash_total || '/' || (o.extra ->> 'telebirr_total') || '/' || (o.extra ->> 'cancelled_count') || '/' || (o.extra ->> 'cancelled_total') || '/' || o.owed_total;
  begin update public.sc_receipt_cancellations set amount = 1; msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end; r := r || ' edit=' || msg;
  begin insert into public.sc_receipt_cancellations(receipt_id, invoice_id, amount, method, reason) values ((b ->> 'receipt_id')::uuid, iv, 1, 'cash', 'direct'); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end; r := r || ' insert=' || msg;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  begin perform public.sc_cancel_receipt((b ->> 'receipt_id')::uuid, 'Not mine'); msg := 'ran'; exception when others then msg := sqlerrm; end; r := r || ' other_school=' || msg;
  select count(*) into n from public.sc_receipt_cancellations; r := r || ' b_sees=' || n || '+' || (select count(*) from public.sc_cancellation_details);
  perform set_config('role','anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.sc_cancel_receipt((b ->> 'receipt_id')::uuid, 'Nobody'); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end; r := r || ' anon=' || msg;
  raise exception 'RESULTS: %', r;
end $t$;
