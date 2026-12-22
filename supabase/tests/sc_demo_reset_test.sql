-- sc_demo_reset test (W4_GROWTH build step 12, school). Run after 20261213170000_sc_demo_reset.sql; it RAISES so
-- everything rolls back. Uses the "Galmee School Demo" business and its owner; works whether the demo is empty or
-- already loaded.
do $$
declare v_demo uuid; v_owner uuid; v_staff uuid := gen_random_uuid(); v_other uuid; v_other_owner uuid := gen_random_uuid();
  v_fake uuid; v_fake_owner uuid := gen_random_uuid();
  r text := ''; msg text; n int; m numeric; snap1 text; snap2 text; other_rows int; v_class uuid;
begin
  select t.id into v_demo from public.tenants t where t.name = 'Galmee School Demo' and t.vertical = 'school' limit 1;
  select p.user_id into v_owner from public.profiles p where p.tenant_id = v_demo and p.role = 'owner' and p.active limit 1;
  insert into auth.users(id, aud, role, email) values (v_staff, 'authenticated', 'authenticated', 'screset-s@test.invalid'),
    (v_other_owner, 'authenticated', 'authenticated', 'screset-o@test.invalid'),
    (v_fake_owner, 'authenticated', 'authenticated', 'screset-f@test.invalid');
  insert into public.profiles(user_id, tenant_id, full_name, role) values (v_staff, v_demo, 'Demo staff', 'staff');
  insert into public.tenants(name, vertical) values ('Bright Future School (real)', 'school') returning id into v_other;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (v_other_owner, v_other, 'Real owner', 'owner');
  insert into public.tenants(name, vertical) values ('Galmee School Demo', 'wholesale') returning id into v_fake;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (v_fake_owner, v_fake, 'Fake owner', 'owner');
  insert into public.sc_classes(tenant_id, grade, section, sort_order) values (v_other, 'Grade 1', 'A', 0);
  select count(*) into other_rows from public.sc_classes where tenant_id <> v_demo;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  n := public.sc_demo_reset();
  r := r || 'first reset students=' || n || ' (expect 120); ';
  begin perform public.sc_load_demo_data(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'load on a loaded demo=' || msg || ' (expect demo_not_empty); ';
  perform set_config('role', 'postgres', true);

  select count(*) into n from public.sc_classes where tenant_id = v_demo;
  r := r || 'classes=' || n || ' (expect 6); ';
  select count(*) into n from public.sc_guardians where tenant_id = v_demo;
  r := r || 'families=' || n || ' (expect 100); ';
  select count(*) into n from public.sc_fee_invoices where tenant_id = v_demo;
  r := r || 'fee bills=' || n || ' (expect 480); ';
  select count(*) into n from public.sc_fee_invoices f where f.tenant_id = v_demo and f.paid < f.amount;
  r := r || 'bills not fully paid >0=' || (n > 0) || ' (expect true); ';
  select count(*) into n from public.sc_fee_invoices f where f.tenant_id = v_demo and f.paid > 0
    and not exists (select 1 from public.sc_fee_receipts x where x.invoice_id = f.id);
  r := r || 'paid bills without a receipt=' || n || ' (expect 0); ';
  select (select coalesce(sum(paid), 0) from public.sc_fee_invoices where tenant_id = v_demo)
       - (select coalesce(sum(amount), 0) from public.payments where tenant_id = v_demo) into m;
  r := r || 'paid = payments=' || (m = 0) || ' (expect true); ';
  select count(distinct receipt_no) - count(*) + max(receipt_no) - min(receipt_no) + 1 into n from public.sc_fee_receipts where tenant_id = v_demo;
  select count(*) - n into n from public.sc_fee_receipts where tenant_id = v_demo;
  r := r || 'receipt numbers 1..N without gaps=' || (n = 0) || ' (expect true); ';
  select count(*) into n from public.sc_grades where tenant_id = v_demo;
  r := r || 'marks=' || n || ' (expect 720); ';
  select count(distinct day) into n from public.sc_attendance where tenant_id = v_demo;
  r := r || 'attendance days=' || n || ' (expect 10); ';
  select count(*) into n from public.sc_attendance where tenant_id = v_demo and day >= (now() at time zone 'Africa/Addis_Ababa')::date;
  r := r || 'attendance today or later=' || n || ' (expect 0); ';
  select count(*) into n from public.payments where tenant_id = v_demo and created_at > now();
  r := r || 'payments in the future=' || n || ' (expect 0); ';
  select count(*) into n from public.notifications where tenant_id = v_demo;
  r := r || 'messages queued=' || n || ' (expect 0); ';
  select count(*) into n from public.sc_enrollments e join public.sc_students s on s.id = e.student_id
    where e.tenant_id = v_demo and e.academic_year = (select max(academic_year) from public.sc_enrollments where tenant_id = v_demo);
  r := r || 'enrolled this year=' || n || ' (expect 120); ';

  -- scribble, then reset again: same school
  select string_agg(c.grade || ':' || (select count(*) from public.sc_enrollments e where e.class_id = c.id) || ':' ||
    (select coalesce(sum(f.amount), 0) from public.sc_fee_invoices f join public.sc_enrollments e on e.id = f.enrollment_id where e.class_id = c.id) || ':' ||
    (select coalesce(sum(f.paid), 0) from public.sc_fee_invoices f join public.sc_enrollments e on e.id = f.enrollment_id where e.class_id = c.id), ',' order by c.sort_order)
    into snap1 from public.sc_classes c where c.tenant_id = v_demo;
  insert into public.sc_classes(tenant_id, grade, section, sort_order) values (v_demo, 'Scribble class', 'Z', 99) returning id into v_class;
  insert into public.sc_guardians(tenant_id, full_name, phone, relation) values (v_demo, 'Scribble parent', '0900000999', 'father');
  perform set_config('role', 'authenticated', true);
  n := public.sc_demo_reset();
  r := r || 'second reset students=' || n || ' (expect 120); ';
  perform set_config('role', 'postgres', true);
  select string_agg(c.grade || ':' || (select count(*) from public.sc_enrollments e where e.class_id = c.id) || ':' ||
    (select coalesce(sum(f.amount), 0) from public.sc_fee_invoices f join public.sc_enrollments e on e.id = f.enrollment_id where e.class_id = c.id) || ':' ||
    (select coalesce(sum(f.paid), 0) from public.sc_fee_invoices f join public.sc_enrollments e on e.id = f.enrollment_id where e.class_id = c.id), ',' order by c.sort_order)
    into snap2 from public.sc_classes c where c.tenant_id = v_demo;
  r := r || 'same classes, bills and payments after two resets=' || (snap1 is not null and snap1 = snap2) || ' (expect true); ';
  select count(*) into n from public.sc_guardians where tenant_id = v_demo and full_name = 'Scribble parent';
  r := r || 'scribbles gone=' || (n = 0) || ' (expect true); ';
  select count(*) into n from public.profiles where tenant_id = v_demo and user_id in (v_owner, v_staff);
  r := r || 'accounts kept=' || n || ' (expect 2); ';
  select count(*) into n from public.sc_classes where tenant_id <> v_demo;
  r := r || 'other businesses untouched=' || (n = other_rows) || ' (expect true); ';

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);
  begin perform public.sc_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'staff=' || msg || ' (expect owner_only); ';
  perform set_config('request.jwt.claims', json_build_object('sub', v_other_owner, 'role', 'authenticated')::text, true);
  begin perform public.sc_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'real school owner=' || msg || ' (expect not_demo_tenant); ';
  perform set_config('request.jwt.claims', json_build_object('sub', v_fake_owner, 'role', 'authenticated')::text, true);
  begin perform public.sc_load_demo_data(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'demo name but wholesale=' || msg || ' (expect not_demo_tenant); ';
  perform set_config('request.jwt.claims', '{}', true);
  begin perform public.sc_demo_reset(); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'no user=' || msg || ' (expect not_signed_in); ';
  perform set_config('role', 'anon', true);
  begin perform public.sc_demo_reset(); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'anon=' || msg || ' (expect denied); ';
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.sc_classes where tenant_id = v_other;
  r := r || 'real school classes=' || n || ' (expect 1); ';

  raise exception 'RESULTS: %', r;
end $$;
