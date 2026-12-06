-- Sample school for the demo tenant: one kindergarten class and grades 1 to 5 (section A),
-- 120 fictional students with their parents, fee plans, this year's fees with payments and
-- receipts, the first term's marks in six subjects, and two weeks of attendance.
--
-- Runs only on the tenant named exactly "Galmee School Demo", and only once (it stops when
-- the KG class is already there). Run it as the database owner (SQL editor), one statement.
-- It only adds rows; nothing that is already in the tenant is touched.
--
-- Every name is made up. Parent phone numbers are in the unassigned 0900 000 3xx range, and
-- no SMS or Telegram message is queued: attendance is only for past days and payments are
-- written as history, so nobody is contacted.
do $demo$
declare
  v_tenant uuid;
  v_owner uuid;
  v_year int := 2019;                               -- Ethiopian school year 2019 (Sept 2026 to Sept 2027)
  v_meskerem1 date := date '2026-09-11';            -- Meskerem 1, 2019
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_grades text[] := array['KG', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5'];
  v_monthly numeric[] := array[600, 700, 700, 750, 800, 800];
  v_subjects text[] := array['Amharic', 'Afaan Oromo', 'English', 'Mathematics', 'Environmental Science', 'Art and Physical Education'];
  v_boys text[] := array['Abel', 'Biruk', 'Chala', 'Dawit', 'Ebisa', 'Fikru', 'Gemechu', 'Hailu', 'Iyasu', 'Kaleb',
                         'Lencho', 'Mikiyas', 'Nahom', 'Obsa', 'Robel', 'Samuel', 'Tolera', 'Yonas', 'Bereket', 'Dagim',
                         'Ermias', 'Firaol', 'Gutu', 'Henok', 'Jalata', 'Kirubel', 'Leul', 'Natnael', 'Olana', 'Yeabsira'];
  v_girls text[] := array['Aster', 'Bontu', 'Chaltu', 'Dibora', 'Eden', 'Feven', 'Gadise', 'Hana', 'Hawi', 'Kidist',
                          'Lidiya', 'Meron', 'Nardos', 'Obse', 'Ruth', 'Saron', 'Tigist', 'Yordanos', 'Bethel', 'Ayantu',
                          'Ebise', 'Fikirte', 'Galane', 'Helen', 'Liya', 'Mahlet', 'Rahel', 'Selam', 'Tsion', 'Yadeni'];
  v_men text[] := array['Tesfaye', 'Gudeta', 'Mulugeta', 'Abdisa', 'Girma', 'Bekele', 'Dereje', 'Fekadu', 'Lemma', 'Negash',
                        'Tadesse', 'Wakjira', 'Assefa', 'Bulcha', 'Kebede', 'Regassa', 'Shiferaw', 'Tufa', 'Alemu', 'Daba',
                        'Getachew', 'Hirpa', 'Kassahun', 'Mekonnen', 'Teshome', 'Wondimu', 'Yohannes', 'Belay', 'Desta', 'Fayisa',
                        'Gemeda', 'Haile', 'Kumsa', 'Megersa', 'Seyoum', 'Tolossa', 'Worku', 'Zewdu', 'Asfaw', 'Bedasa'];
  v_classes uuid[] := '{}';
  v_plans uuid[] := '{}';
  v_subject_ids uuid[] := '{}';
  v_guardians uuid[] := '{}';
  v_id uuid; v_student uuid; v_enr uuid;
  v_fam int; v_class int; v_name text; v_gender text; v_father text;
  v_reg_plan uuid; v_base int;
  i int; s int; d date;
begin
  select id into v_tenant from public.tenants where name = 'Galmee School Demo';
  if v_tenant is null then raise exception 'The tenant "Galmee School Demo" does not exist'; end if;
  select user_id into v_owner from public.profiles where tenant_id = v_tenant and role = 'owner' order by created_at limit 1;
  if v_owner is null then raise exception 'The demo tenant has no owner'; end if;
  if exists (select 1 from public.sc_classes where tenant_id = v_tenant and grade = 'KG') then
    raise exception 'The sample school is already loaded';
  end if;

  -- Classes, and one monthly fee plan per grade.
  for s in 1..6 loop
    insert into public.sc_classes (tenant_id, grade, section, sort_order) values (v_tenant, v_grades[s], 'A', s - 1)
      returning id into v_id;
    v_classes := v_classes || v_id;
    insert into public.sc_fee_plans (tenant_id, name, grade, period, amount)
      values (v_tenant, 'Monthly fee', v_grades[s], 'monthly', v_monthly[s]) returning id into v_id;
    v_plans := v_plans || v_id;
  end loop;
  insert into public.sc_fee_plans (tenant_id, name, grade, period, amount)
    values (v_tenant, 'Registration and books', null, 'annual', 500) returning id into v_reg_plan;

  for s in 1..6 loop
    insert into public.sc_subjects (tenant_id, name, grade, max_mark, sort_order) values (v_tenant, v_subjects[s], null, 100, s)
      returning id into v_id;
    v_subject_ids := v_subject_ids || v_id;
  end loop;

  -- 100 families. Every fourth one is registered by the mother.
  for i in 1..100 loop
    v_father := v_men[1 + (i * 7) % 40];
    v_name := case when i % 4 = 0
      then v_girls[1 + (i * 3) % 30] || ' ' || v_men[1 + (i * 13 + 5) % 40]
      else v_father || ' ' || v_men[1 + (i * 11 + 3) % 40] end;
    insert into public.sc_guardians (tenant_id, full_name, phone, relation)
      values (v_tenant, v_name, '0900000' || (300 + i)::text, case when i % 4 = 0 then 'mother' else 'father' end)
      returning id into v_id;
    v_guardians := v_guardians || v_id;
  end loop;

  -- 120 students, 20 per class. Students 101 to 120 (grade 5) are brothers and sisters of
  -- younger children in families 5, 10, ..., 100, so one parent can have two children.
  for i in 1..120 loop
    v_class := 1 + (i - 1) / 20;
    v_fam := case when i > 100 then (i - 100) * 5 else i end;
    v_father := v_men[1 + (v_fam * 7) % 40];
    if abs(hashtext('g' || i)) % 2 = 0 then
      v_gender := 'm'; v_name := v_boys[1 + (i * 13) % 30] || ' ' || v_father;
    else
      v_gender := 'f'; v_name := v_girls[1 + (i * 17) % 30] || ' ' || v_father;
    end if;
    insert into public.sc_students (tenant_id, full_name, gender, student_no, guardian_id, date_of_birth)
      values (v_tenant, v_name, v_gender, 'GS' || lpad(i::text, 3, '0'), v_guardians[v_fam],
              date '2021-03-01' - ((v_class - 1) * 365) - (abs(hashtext('b' || i)) % 300))
      returning id into v_student;
    insert into public.sc_enrollments (tenant_id, student_id, class_id, academic_year, roll_no)
      values (v_tenant, v_student, v_classes[v_class], v_year, 1 + (i - 1) % 20)
      returning id into v_enr;

    -- Fees: registration, then Meskerem, Tikimt and Hidar. Most parents pay; later months
    -- have more parents who have paid part or nothing yet.
    insert into public.sc_fee_invoices (tenant_id, enrollment_id, fee_plan_id, period_key, description, amount, paid, due_date, created_at)
    values
      (v_tenant, v_enr, v_reg_plan, v_year::text, 'Registration and books', 500,
       case when abs(hashtext('p' || i)) % 100 < 3 then 250 else 500 end, v_meskerem1 + 9, v_meskerem1),
      (v_tenant, v_enr, v_plans[v_class], v_year || '-01', 'Monthly fee', v_monthly[v_class],
       case when abs(hashtext('p' || i)) % 100 < 5 then 0 else v_monthly[v_class] end, v_meskerem1 + 9, v_meskerem1),
      (v_tenant, v_enr, v_plans[v_class], v_year || '-02', 'Monthly fee', v_monthly[v_class],
       case when abs(hashtext('p' || i)) % 100 < 5 then 0
            when abs(hashtext('p' || i)) % 100 < 12 then v_monthly[v_class] / 2
            else v_monthly[v_class] end, v_meskerem1 + 39, v_meskerem1 + 30),
      (v_tenant, v_enr, v_plans[v_class], v_year || '-03', 'Monthly fee', v_monthly[v_class],
       case when abs(hashtext('p' || i || 'h')) % 100 < 30 then 0
            when abs(hashtext('p' || i || 'h')) % 100 < 40 then v_monthly[v_class] / 2
            else v_monthly[v_class] end, v_meskerem1 + 69, v_meskerem1 + 60);

    -- First-term marks: each child has a level, each subject moves around it.
    for s in 1..6 loop
      insert into public.sc_grades (tenant_id, enrollment_id, subject_id, term, mark, updated_at)
      values (v_tenant, v_enr, v_subject_ids[s], 1,
              least(100, greatest(32, 52 + abs(hashtext('a' || i)) % 40 + abs(hashtext('m' || i || '-' || s)) % 21 - 10)),
              now() - interval '2 days');
    end loop;
  end loop;

  -- One payment and one receipt for each fee paid, in the order they came in.
  select coalesce(max(receipt_no), 0) into v_base from public.sc_fee_receipts where tenant_id = v_tenant;
  with paid as (
    select f.id, f.paid,
           least(f.due_date - 8 + abs(hashtext('d' || f.id)) % 15, v_today - 1)::timestamp
             + make_interval(hours => 8 + abs(hashtext('h' || f.id)) % 9, mins => abs(hashtext('n' || f.id)) % 60)
             - interval '3 hours' as paid_at,
           (case when abs(hashtext('w' || f.id)) % 100 < 60 then 'cash'
                 when abs(hashtext('w' || f.id)) % 100 < 85 then 'telebirr'
                 when abs(hashtext('w' || f.id)) % 100 < 95 then 'cbe_birr'
                 else 'bank' end)::public.pay_method as method
    from public.sc_fee_invoices f
    join public.sc_enrollments e on e.tenant_id = f.tenant_id and e.id = f.enrollment_id
    where f.tenant_id = v_tenant and f.paid > 0 and e.class_id = any (v_classes)
  ), pay as (
    insert into public.payments (tenant_id, amount, method, ref_table, ref_id, user_id, created_at)
    select v_tenant, paid, method, 'sc_fee_invoices', id, v_owner, paid_at at time zone 'UTC' from paid
    returning id, ref_id, amount, method, created_at
  )
  insert into public.sc_fee_receipts (tenant_id, invoice_id, payment_id, receipt_no, amount, method, received_by, created_at)
  select v_tenant, ref_id, id, v_base + row_number() over (order by created_at, id), amount, method, v_owner, created_at
  from pay;

  -- Attendance for the ten school days before today (Monday to Friday).
  for d in
    select x::date from generate_series(v_today - 16, v_today - 1, interval '1 day') x
    where extract(isodow from x) < 6 order by x desc limit 10
  loop
    insert into public.sc_attendance (tenant_id, enrollment_id, day, status, created_at)
    select v_tenant, e.id, d,
           case when abs(hashtext('t' || e.id || d)) % 100 < 90 then 'present'
                when abs(hashtext('t' || e.id || d)) % 100 < 95 then 'late'
                when abs(hashtext('t' || e.id || d)) % 100 < 99 then 'absent'
                else 'excused' end,
           d + time '05:30'
    from public.sc_enrollments e
    where e.tenant_id = v_tenant and e.academic_year = v_year and e.class_id = any (v_classes);
  end loop;

  raise notice 'Sample school loaded: 6 classes, 120 students, 100 parents';
end $demo$;
