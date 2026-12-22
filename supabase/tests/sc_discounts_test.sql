-- sc_discounts test (SC2 steps 1-3). Run after 20261213180000_sc_discounts.sql; it RAISES so everything rolls back.
do $$
declare
  t1 uuid; t2 uuid; own uuid := gen_random_uuid(); mgr uuid := gen_random_uuid(); stf uuid := gen_random_uuid(); own2 uuid := gen_random_uuid();
  g1 uuid; g2 uuid; c1 uuid; c2 uuid; c3 uuid; s1 uuid; s2 uuid; s3 uuid; s4 uuid; s5 uuid;
  r_sib uuid; r_sch uuid; r_fix uuid; r_other uuid; a uuid; j jsonb; n int; msg text; r text := ''; v_year int := 2019;
begin
  insert into auth.users(id, aud, role, email) values (own,'authenticated','authenticated','d-o@test.invalid'),(mgr,'authenticated','authenticated','d-m@test.invalid'),
    (stf,'authenticated','authenticated','d-s@test.invalid'),(own2,'authenticated','authenticated','d-o2@test.invalid');
  insert into public.tenants(name, vertical) values ('Discount School A','school') returning id into t1;
  insert into public.tenants(name, vertical) values ('Discount School B','school') returning id into t2;
  insert into public.profiles(user_id, tenant_id, full_name, role) values (own,t1,'Owner A','owner'),(mgr,t1,'Manager A','manager'),(stf,t1,'Clerk A','staff'),(own2,t2,'Owner B','owner');
  insert into public.sc_classes(tenant_id, grade, section, sort_order) values (t1,'Grade 1','A',1) returning id into c1;
  insert into public.sc_classes(tenant_id, grade, section, sort_order) values (t1,'Grade 3','A',3) returning id into c2;
  insert into public.sc_classes(tenant_id, grade, section, sort_order) values (t1,'Grade 5','A',5) returning id into c3;
  insert into public.sc_guardians(tenant_id, full_name, phone, relation) values (t1,'Parent One','0900000401','father') returning id into g1;
  insert into public.sc_guardians(tenant_id, full_name, phone, relation) values (t1,'Parent Two','0900000402','mother') returning id into g2;
  -- family 1: three children in grades 5, 3, 1; family 2: one child
  insert into public.sc_students(tenant_id, full_name, guardian_id, date_of_birth) values (t1,'Eldest Child',g1,'2014-01-01') returning id into s1;
  insert into public.sc_students(tenant_id, full_name, guardian_id, date_of_birth) values (t1,'Middle Child',g1,'2016-01-01') returning id into s2;
  insert into public.sc_students(tenant_id, full_name, guardian_id, date_of_birth) values (t1,'Youngest Child',g1,'2018-01-01') returning id into s3;
  insert into public.sc_students(tenant_id, full_name, guardian_id, date_of_birth) values (t1,'Only Child',g2,'2016-05-01') returning id into s4;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year) values (t1,s1,c3,v_year),(t1,s2,c2,v_year),(t1,s3,c1,v_year),(t1,s4,c2,v_year);

  perform set_config('role','authenticated',true);
  -- step 1: direct writes denied, values checked
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role','authenticated')::text, true);
  begin insert into public.sc_discount_rules(name, kind, pct) values ('Sneaky','custom',50); msg := 'inserted'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'clerk direct insert=' || msg || ' (expect denied); ';
  begin perform public.sc_save_discount_rule(null,'Sibling','sibling',20,null,100); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'clerk save rule=' || msg || ' (expect forbidden); ';
  perform set_config('request.jwt.claims', json_build_object('sub', own, 'role','authenticated')::text, true);
  begin perform public.sc_save_discount_rule(null,'Both set','custom',10,100,100); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'pct and amount both=' || msg || ' (expect bad_value); ';
  begin perform public.sc_save_discount_rule(null,'Too much','custom',150,null,100); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'pct over 100=' || msg || ' (expect bad_value); ';
  begin perform public.sc_save_discount_rule(null,'X','custom',10,null,100); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'short name=' || msg || ' (expect bad_name); ';
  r_sib := public.sc_save_discount_rule(null,'Sibling','sibling',20,null,100);
  r_sch := public.sc_save_discount_rule(null,'Kebele scholarship','scholarship',null,300,200);
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role','authenticated')::text, true);
  r_fix := public.sc_save_discount_rule(null,'Staff child','staff_child',50,null,150);
  perform public.sc_save_discount_rule(r_fix,'Staff child','staff_child',40,null,150);
  select count(*) into n from public.sc_discount_rules where tenant_id = t1;
  r := r || 'rules saved (owner + manager, edit)=' || n || '/' || (select pct from public.sc_discount_rules where id = r_fix) || ' (expect 3/40.00); ';

  -- step 2: manual assignments
  begin perform public.sc_assign_discount(s4, r_sch, null); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'scholarship without note=' || msg || ' (expect note_required); ';
  a := public.sc_assign_discount(s4, r_sch, 'Kebele 04 office');
  begin perform public.sc_assign_discount(s4, r_sch, 'again'); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'duplicate assignment=' || msg || ' (expect already_assigned); ';
  begin perform public.sc_assign_discount(s1, r_sib, null); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'sibling by hand=' || msg || ' (expect sibling_is_automatic); ';
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role','authenticated')::text, true);
  begin perform public.sc_assign_discount(s4, r_fix, null); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'clerk assign=' || msg || ' (expect forbidden); ';
  select count(*) into n from public.sc_student_discounts;
  r := r || 'clerk reads assignments=' || n || ' (expect 1); ';
  perform set_config('request.jwt.claims', json_build_object('sub', own, 'role','authenticated')::text, true);
  perform public.sc_remove_discount(a);
  select (active::text || '/' || excluded::text) into msg from public.sc_student_discounts where id = a;
  r := r || 'manual removed active/excluded=' || msg || ' (expect false/false); ';
  perform public.sc_assign_discount(s4, r_sch, 'Kebele 04 office');
  select active::text into msg from public.sc_student_discounts where id = a;
  r := r || 'assign again reactivates=' || msg || ' (expect true); ';

  -- step 3: siblings
  j := public.sc_refresh_sibling_discounts();
  r := r || 'first refresh=' || (j->>'added') || '/' || (j->>'removed') || ' (expect 2/0); ';
  select string_agg(s.full_name, ',' order by s.full_name) into msg from public.sc_student_discounts d join public.sc_students s on s.id = d.student_id
   where d.rule_id = r_sib and d.active;
  r := r || 'who gets the sibling discount=' || msg || ' (expect Middle Child,Youngest Child); ';
  j := public.sc_refresh_sibling_discounts();
  r := r || 'second refresh no change=' || (j->>'added') || '/' || (j->>'removed') || ' (expect 0/0); ';
  select id into a from public.sc_student_discounts where student_id = s2 and rule_id = r_sib;
  perform public.sc_remove_discount(a);
  select (active::text || '/' || excluded::text) into msg from public.sc_student_discounts where id = a;
  r := r || 'auto removed active/excluded=' || msg || ' (expect false/true); ';
  j := public.sc_refresh_sibling_discounts();
  select active::text into msg from public.sc_student_discounts where id = a;
  r := r || 'exclusion survives refresh=' || msg || '/' || (j->>'excluded') || ' (expect false/1); ';
  -- the eldest leaves: the middle child would be first now, the youngest keeps the discount
  perform set_config('role','postgres',true);
  update public.sc_students set status = 'left' where id = s1;
  update public.sc_student_discounts set excluded = false where id = a;
  perform set_config('role','authenticated',true);
  j := public.sc_refresh_sibling_discounts();
  select string_agg(s.full_name, ',' order by s.full_name) into msg from public.sc_student_discounts d join public.sc_students s on s.id = d.student_id
   where d.rule_id = r_sib and d.active;
  r := r || 'after the eldest left=' || coalesce(msg,'none') || ' (expect Youngest Child); ';
  perform public.sc_toggle_discount_rule(r_sib, false);
  j := public.sc_refresh_sibling_discounts();
  r := r || 'rule off: removed/rule=' || (j->>'removed') || '/' || (j->>'rule') || ' (expect 1/false); ';

  -- other school, anon, invoices
  perform set_config('request.jwt.claims', json_build_object('sub', own2, 'role','authenticated')::text, true);
  select count(*) into n from public.sc_discount_rules;
  r := r || 'other school sees rules=' || n || ' (expect 0); ';
  begin perform public.sc_toggle_discount_rule(r_fix, false); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'other school toggles=' || msg || ' (expect rule_not_found); ';
  begin perform public.sc_assign_discount(s4, r_fix, null); msg := 'ran'; exception when others then msg := sqlerrm; end;
  r := r || 'other school assigns=' || msg || ' (expect student_not_found); ';
  perform set_config('role','anon',true);
  begin perform public.sc_refresh_sibling_discounts(); msg := 'ran'; exception when insufficient_privilege then msg := 'denied'; end;
  r := r || 'anon=' || msg || ' (expect denied); ';
  perform set_config('role','postgres',true);
  select count(*) into n from information_schema.columns where table_name = 'sc_fee_invoices' and column_name in ('discount_amount','discount_rule_name');
  r := r || 'invoice snapshot columns=' || n || ' (expect 2); ';

  raise exception 'RESULTS: %', r;
end $$;
