-- sc_change_bills test. Run AFTER the migration (or in one rolled-back block with it); it RAISES so everything rolls back.
do $t$
declare ua uuid := gen_random_uuid(); us uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ta uuid; tb uuid; cl uuid; pl uuid; r text := ''; msg text; j jsonb; x record; n int;
  st uuid[]; en uuid[]; iv uuid[]; other uuid; s uuid; e uuid; k int; a jsonb; rp uuid; rf uuid;
begin
  insert into auth.users(id, aud, role, email) select u, 'authenticated', 'authenticated', u || '@test.invalid' from unnest(array[ua, us, ub]) u;
  insert into public.tenants(name, vertical) values ('BILL A','school') returning id into ta;
  insert into public.tenants(name, vertical) values ('BILL B','school') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (ua, ta, 'A owner','owner'), (us, ta, 'A clerk','staff'), (ub, tb, 'B owner','owner');
  insert into public.sc_classes(tenant_id, grade, section) values (ta, '1', 'A') returning id into cl;
  insert into public.sc_fee_plans(tenant_id, name, grade, period, amount) values (ta, 'Tuition', '1', 'monthly', 10000) returning id into pl; -- meant to be 1,000
  insert into public.sc_discount_rules(tenant_id, name, kind, pct) values (ta, 'Sibling 10%', 'sibling', 10) returning id into rp;
  insert into public.sc_discount_rules(tenant_id, name, kind, amount) values (ta, 'Sponsor 300', 'sponsor', 300) returning id into rf;
  -- 1 plain, 2 sibling 10%, 3 fixed 300, 4 plain with 2,000 paid, 5 leaves the school
  for k in 1..5 loop
    insert into public.sc_students(tenant_id, full_name) values (ta, 'Child ' || k) returning id into s; st := st || s;
    insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (ta, s, cl, 2019) returning id into e; en := en || e;
  end loop;
  insert into public.sc_student_discounts(tenant_id, student_id, rule_id, source, approved_by) values (ta, st[2], rp, 'manual', ua), (ta, st[3], rf, 'manual', ua);

  perform set_config('role','authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  perform public.sc_generate_invoices(2019, 'monthly', '2019-04');
  select array_agg(i.id order by array_position(en, i.enrollment_id)) into iv from public.sc_fee_invoices i where i.tenant_id = ta;
  a := public.sc_record_fee_payment(iv[4], 2000, 'cash', null, gen_random_uuid());
  select string_agg(trim_scale(i.amount)::text, '/' order by array_position(iv, i.id)) into msg from public.sc_fee_invoices i where i.tenant_id = ta;
  r := r || 'made wrong=' || msg || ' (expect 10000/9000/9700/10000/10000); ';

  perform set_config('request.jwt.claims', json_build_object('sub', us, 'role','authenticated')::text, true);
  begin perform public.sc_change_bills(iv, 'price', 'Wrong price', 1000); msg := 'ok'; exception when others then msg := sqlerrm; end; r := r || 'clerk=' || msg || ' (expect forbidden); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  begin perform public.sc_change_bills(iv, 'price', 'Wrong price', 1000); msg := 'ok'; exception when others then msg := sqlerrm; end; r := r || 'other school=' || msg || ' (expect bill_not_found); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  for x in select * from (values ('no reason', iv, 'price', ' ', 1000.0, 'reason_required'), ('unknown change', iv, 'gift', 'Wrong price', 1000, 'bad_change'), ('zero price', iv, 'price', 'Wrong price', 0, 'bad_amount'),
    ('no price', iv, 'price', 'Wrong price', null, 'bad_amount'), ('too much', iv, 'price', 'Wrong price', 1000001, 'bad_amount'), ('nothing chosen', '{}'::uuid[], 'cancel', 'Wrong price', null, 'bad_bills'),
    ('one amount for many', iv, 'amount', 'Wrong price', 5, 'bad_bills'), ('an unknown bill', iv || gen_random_uuid(), 'cancel', 'Wrong price', null, 'bill_not_found')) v(label, bills, change, why, amount, want) loop
    begin perform public.sc_change_bills(x.bills, x.change, x.why, x.amount); msg := 'ok'; exception when others then msg := sqlerrm; end; r := r || x.label || '=' || msg || ' (expect ' || x.want || '); ';
  end loop;

  j := public.sc_change_bills(iv, 'price', '  Typed one zero   too many ', 1000);
  r := r || 'answer=' || (j->>'changed') || '/' || (j->>'kept') || '/' || (j->>'same') || ' (expect 4/1/0); ';
  select string_agg(trim_scale(i.amount) || '-' || trim_scale(i.discount_amount), '/' order by array_position(iv, i.id)) into msg from public.sc_fee_invoices i where i.tenant_id = ta;
  r := r || 'right price with each discount=' || msg || ' (expect 1000-0/900-100/700-300/10000-0/1000-0); ';
  j := public.sc_change_bills(iv[1:3], 'price', 'Again', 1000);
  r := r || 'twice changes nothing=' || (j->>'changed') || '/' || (j->>'same') || ' (expect 0/3); ';
  select * into x from public.sc_bill_changes where invoice_id = iv[2];
  r := r || 'written down=' || trim_scale(x.old_amount) || '>' || trim_scale(x.new_amount) || ',' || x.reason || ',' || x.created_by_name || ' (expect 9000>900,Typed one zero too many,A owner); ';
  -- The one that had paid 2,000: cancel the receipt, then the price fits.
  perform public.sc_cancel_receipt((a->>'receipt_id')::uuid, 'Paid too much');
  j := public.sc_change_bills(array[iv[4]], 'price', 'Wrong price', 1000);
  r := r || 'after the receipt is cancelled=' || (j->>'changed') || ' (expect 1); ';

  j := public.sc_change_bills(array[iv[5]], 'cancel', 'Left the school');
  select status || '/' || trim_scale(amount) into msg from public.sc_fee_invoices where id = iv[5]; r := r || 'cancelled=' || msg || ' (expect paid/0); ';
  j := public.sc_change_bills(iv[5:5], 'price', 'Wrong price', 1200);
  r := r || 'a new price does not bring it back=' || (j->>'changed') || '/' || (j->>'kept') || ' (expect 0/1); ';
  n := public.sc_generate_invoices(2019, 'monthly', '2019-04');
  r := r || 'making the bills again adds=' || n || ' (expect 0); ';
  perform public.sc_record_fee_payment(iv[1], 400, 'cash', null, gen_random_uuid());
  perform public.sc_change_bills(array[iv[1]], 'cancel', 'Left the school');
  select status || '/' || trim_scale(amount) || '/' || trim_scale(paid) into msg from public.sc_fee_invoices where id = iv[1]; r := r || 'cancelled after a part was paid=' || msg || ' (expect paid/400/400); ';
  perform public.sc_change_bills(array[iv[3]], 'amount', 'Agreed with the parents', 250.555);
  select trim_scale(amount) || '-' || trim_scale(discount_amount) into msg from public.sc_fee_invoices where id = iv[3]; r := r || 'one amount=' || msg || ' (expect 250.56-300); ';
  begin perform public.sc_record_fee_payment(iv[5], 10, 'cash', null, gen_random_uuid()); msg := 'ok'; exception when others then msg := 'refused'; end; r := r || 'paying a cancelled bill=' || msg || ' (expect refused); ';
  select trim_scale(owed) || '/' || unpaid_students into msg from public.sc_unpaid_by_class where class_id = cl; r := r || 'unpaid list=' || msg || ' (expect 2150.56/3); ';
  select trim_scale(owed_total) || '/' || (extra->>'unpaid_students') into msg from public.sc_owner_summary where tenant_id = ta; r := r || 'owner summary=' || msg || ' (expect 2150.56/3); ';

  begin update public.sc_bill_changes set reason = 'other'; msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end; r := r || 'edit=' || msg || ' (expect denied); ';
  begin delete from public.sc_bill_changes; msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end; r := r || 'delete=' || msg || ' (expect denied); ';
  -- Bills are kept safe by row rules (no update rule for signed-in people), so a direct change reaches no bill.
  begin update public.sc_fee_invoices set amount = 1; get diagnostics n = row_count; msg := n::text; exception when insufficient_privilege then msg := '0'; end; r := r || 'direct bill changed=' || msg || ' (expect 0); ';
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select count(*) into n from public.sc_bill_changes; r := r || 'other school sees=' || n || ' (expect 0); ';
  perform set_config('role','anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.sc_change_bills(iv, 'cancel', 'Nobody'); msg := 'ok'; exception when insufficient_privilege then msg := 'denied'; end; r := r || 'signed out=' || msg || ' (expect denied); ';
  perform set_config('role','postgres', true);
  raise exception 'RESULTS: %', r;
end $t$;
