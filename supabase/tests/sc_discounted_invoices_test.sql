-- sc_discounted_invoices test (SC2 step 4). Run after sc_discounts + sc_discounted_invoices; it RAISES (rolls back).
do $$
declare
  t1 uuid; own uuid := gen_random_uuid(); c1 uuid; c2 uuid; g uuid;
  sa uuid; sb uuid; sc uuid; sd uuid; se uuid; sf uuid;
  r_sib uuid; r_sch uuid; r_staff uuid; r_spon uuid; r_off uuid; r_third uuid; n int; r text := ''; msg text; v_year int := 2019;
begin
  insert into auth.users(id, aud, role, email) values (own,'authenticated','authenticated','inv-o@test.invalid');
  insert into public.tenants(name, vertical) values ('Billing School','school') returning id into t1;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (own,t1,'Owner','owner');
  insert into public.sc_classes(tenant_id, grade, section, sort_order) values (t1,'Grade 1','A',1) returning id into c1;
  insert into public.sc_classes(tenant_id, grade, section, sort_order) values (t1,'Grade 2','A',2) returning id into c2;
  insert into public.sc_fee_plans(tenant_id, name, grade, period, amount) values (t1,'Monthly fee','Grade 1','monthly',1000),(t1,'Monthly fee','Grade 2','monthly',750);
  insert into public.sc_guardians(tenant_id, full_name, phone, relation) values (t1,'Parent','0900000501','father') returning id into g;
  insert into public.sc_students(tenant_id, full_name) values (t1,'Student A') returning id into sa;
  insert into public.sc_students(tenant_id, full_name) values (t1,'Student B') returning id into sb;
  insert into public.sc_students(tenant_id, full_name) values (t1,'Student C') returning id into sc;
  insert into public.sc_students(tenant_id, full_name) values (t1,'Student D') returning id into sd;
  insert into public.sc_students(tenant_id, full_name) values (t1,'Student E') returning id into se;
  insert into public.sc_students(tenant_id, full_name) values (t1,'Student F') returning id into sf;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values
    (t1,sa,c1,v_year),(t1,sb,c1,v_year),(t1,sc,c1,v_year),(t1,sd,c1,v_year),(t1,se,c1,v_year),(t1,sf,c2,v_year);

  perform set_config('role','authenticated',true);
  perform set_config('request.jwt.claims', json_build_object('sub', own, 'role','authenticated')::text, true);
  r_sib := public.sc_save_discount_rule(null,'Sibling','custom',20,null,100);
  r_sch := public.sc_save_discount_rule(null,'Kebele scholarship','scholarship',null,300,200);
  r_staff := public.sc_save_discount_rule(null,'Staff child','staff_child',50,null,150);
  r_spon := public.sc_save_discount_rule(null,'Full sponsor','sponsor',null,1500,100);
  r_off := public.sc_save_discount_rule(null,'Old promo','custom',10,null,500);
  r_third := public.sc_save_discount_rule(null,'Third','custom',33.33,null,100);
  perform public.sc_assign_discount(sa, r_sib, null);                       -- A: 20% -> 800
  perform public.sc_assign_discount(sb, r_sch, 'Kebele 04');                -- B: scholarship (prio 200) beats staff child (150)
  perform public.sc_assign_discount(sb, r_staff, null);
  perform public.sc_assign_discount(sc, r_spon, 'Mission school fund');     -- C: 1500 off a 1000 fee -> 0
  perform public.sc_assign_discount(sd, r_sib, null);                       -- D: removed -> no discount
  perform public.sc_remove_discount((select id from public.sc_student_discounts where student_id = sd));
  perform public.sc_assign_discount(se, r_off, null);                       -- E: rule switched off -> no discount
  perform public.sc_toggle_discount_rule(r_off, false);
  perform public.sc_assign_discount(sf, r_third, null);                     -- F: 33.33% of 750 -> 249.98 off

  n := public.sc_generate_invoices(v_year, 'monthly', v_year || '-04', null);
  r := r || 'bills made=' || n || ' (expect 6); ';
  perform set_config('role','postgres',true);
  select string_agg(s.full_name || ':' || f.amount || '/' || f.discount_amount || '/' || coalesce(f.discount_rule_name,'-') || '/' || f.status, ', ' order by s.full_name)
    into msg from public.sc_fee_invoices f join public.sc_enrollments e on e.id = f.enrollment_id join public.sc_students s on s.id = e.student_id
   where f.tenant_id = t1;
  r := r || 'A=' || split_part(msg, ', ', 1) || ' (expect Student A:800.00/200.00/Sibling/unpaid); ';
  r := r || 'B=' || split_part(msg, ', ', 2) || ' (expect Student B:700.00/300.00/Kebele scholarship/unpaid); ';
  r := r || 'C=' || split_part(msg, ', ', 3) || ' (expect Student C:0.00/1000.00/Full sponsor/paid); ';
  r := r || 'D=' || split_part(msg, ', ', 4) || ' (expect Student D:1000.00/0.00/-/unpaid); ';
  r := r || 'E=' || split_part(msg, ', ', 5) || ' (expect Student E:1000.00/0.00/-/unpaid); ';
  r := r || 'F=' || split_part(msg, ', ', 6) || ' (expect Student F:500.02/249.98/Third/unpaid); ';

  -- re-run makes nothing; changing a rule does not touch bills already made
  perform set_config('role','authenticated',true);
  n := public.sc_generate_invoices(v_year, 'monthly', v_year || '-04', null);
  r := r || 're-run bills=' || n || ' (expect 0); ';
  perform public.sc_save_discount_rule(r_sib,'Sibling','custom',50,null,100);
  perform set_config('role','postgres',true);
  select f.amount::text into msg from public.sc_fee_invoices f join public.sc_enrollments e on e.id = f.enrollment_id where e.student_id = sa;
  r := r || 'old bill after rule change=' || msg || ' (expect 800.00); ';
  perform set_config('role','authenticated',true);
  n := public.sc_generate_invoices(v_year, 'monthly', v_year || '-05', null);
  perform set_config('role','postgres',true);
  select f.amount::text into msg from public.sc_fee_invoices f join public.sc_enrollments e on e.id = f.enrollment_id where e.student_id = sa and f.period_key = v_year || '-05';
  r := r || 'next month uses the new rule=' || msg || ' (expect 500.00); ';
  select count(*) into n from public.sc_fee_invoices where tenant_id = t1 and amount < 0;
  r := r || 'negative bills=' || n || ' (expect 0); ';
  begin
    insert into public.sc_fee_invoices(tenant_id, enrollment_id, fee_plan_id, period_key, description, amount)
      select t1, e.id, p.id, v_year || '-06', 'Zero', 0 from public.sc_enrollments e, public.sc_fee_plans p where e.student_id = sa and p.grade = 'Grade 1';
    msg := 'inserted';
  exception when check_violation then msg := 'refused'; end;
  r := r || 'zero bill with nothing taken off=' || msg || ' (expect refused); ';

  raise exception 'RESULTS: %', r;
end $$;
