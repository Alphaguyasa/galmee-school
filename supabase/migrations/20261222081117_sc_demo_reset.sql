-- sc_demo_reset: the "Galmee School Demo" business gets its sample school as a function, and a reset
-- (W4_GROWTH build step 12, school part).
--
-- sc_load_demo_data(): the sample school that was loaded by hand on 2026-12-06 (supabase/demo/school_demo_data.sql),
-- now as a function the demo owner can run: one KG class and grades 1 to 5 (section A), 120 made-up students in 100
-- families, fee plans, this school year's registration + first three monthly fees with payments and receipts (later
-- months have more families who paid part or nothing: the unpaid board has something to show), first-term marks in
-- six subjects, two weeks of attendance. The school year and its dates follow today (Meskerem 1 = 11 September, or
-- 12 September before a Gregorian leap year), so the demo looks the same in any year. Nobody is contacted: no SMS or
-- Telegram row is queued.
-- sc_demo_reset(): removes every school row of the demo business and loads the sample school again.
--
-- Guards for both: signed in, owner, and the business is named exactly 'Galmee School Demo' with vertical school;
-- any other business raises not_demo_tenant before anything is touched. The loader refuses a demo that already has
-- classes (demo_not_empty). Every statement is filtered on that one tenant id. Staff accounts, the business, its
-- settings, Telegram links and the notifications history stay. Student photos in storage are not removed (the
-- sample students have none).
--
-- House pattern: SECURITY DEFINER bodies in private, thin SECURITY INVOKER wrappers with the same names in public.

create or replace function private.sc_demo_guard()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.current_tenant();
begin
  if v_tenant is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if (select private.current_app_role()) is distinct from 'owner'::public.user_role then
    raise exception 'owner_only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenants t
                 where t.id = v_tenant and t.name = 'Galmee School Demo' and t.vertical = 'school') then
    raise exception 'not_demo_tenant' using errcode = '42501';
  end if;
  return v_tenant;
end;
$$;

create or replace function private.sc_load_demo_data()
returns integer
language plpgsql
security definer
set search_path = ''
as $demo$
declare
  v_tenant uuid;
  v_owner uuid;
  v_today date := (now() at time zone 'Africa/Addis_Ababa')::date;
  v_gy int;                                         -- Gregorian year in which this school year began
  v_year int;                                       -- Ethiopian school year
  v_meskerem1 date;                                 -- Meskerem 1 of this school year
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
  v_tenant := private.sc_demo_guard();
  v_owner := auth.uid();
  if exists (select 1 from public.sc_classes where tenant_id = v_tenant) then
    raise exception 'demo_not_empty' using errcode = '55000';
  end if;
  -- Meskerem 1 is 11 September, or 12 September before a Gregorian leap year.
  v_gy := extract(year from v_today)::int;
  if v_today < make_date(v_gy, 9, case when (v_gy + 1) % 4 = 0 then 12 else 11 end) then v_gy := v_gy - 1; end if;
  v_meskerem1 := make_date(v_gy, 9, case when (v_gy + 1) % 4 = 0 then 12 else 11 end);
  v_year := v_gy - 7;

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

  return (select count(*)::int from public.sc_students where tenant_id = v_tenant);
end;
$demo$;

create or replace function private.sc_demo_reset()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid := private.sc_demo_guard();
begin
  -- discounts (sc_discounts, if applied before or after this change)
  if to_regclass('public.sc_student_discounts') is not null then
    execute 'delete from public.sc_student_discounts where tenant_id = $1' using v_tenant;
    execute 'delete from public.sc_discount_rules where tenant_id = $1' using v_tenant;
  end if;
  delete from public.sc_absence_notices where tenant_id = v_tenant;
  delete from public.sc_report_card_notices where tenant_id = v_tenant;
  delete from public.sc_fee_reminders where tenant_id = v_tenant;
  delete from public.sc_mark_changes where tenant_id = v_tenant;
  delete from public.sc_attendance where tenant_id = v_tenant;
  delete from public.sc_grades where tenant_id = v_tenant;
  delete from public.sc_fee_receipts where tenant_id = v_tenant;
  delete from public.payments where tenant_id = v_tenant;
  delete from public.sc_fee_invoices where tenant_id = v_tenant;
  delete from public.sc_fee_plans where tenant_id = v_tenant;
  delete from public.sc_teacher_subjects where tenant_id = v_tenant;
  delete from public.sc_enrollments where tenant_id = v_tenant;
  delete from public.sc_students where tenant_id = v_tenant;
  delete from public.sc_guardians where tenant_id = v_tenant;
  delete from public.sc_subjects where tenant_id = v_tenant;
  delete from public.sc_classes where tenant_id = v_tenant;
  return private.sc_load_demo_data();
end;
$$;

create or replace function public.sc_load_demo_data()
returns integer
language sql
security invoker
set search_path = ''
as $$ select private.sc_load_demo_data() $$;

create or replace function public.sc_demo_reset()
returns integer
language sql
security invoker
set search_path = ''
as $$ select private.sc_demo_reset() $$;

revoke all on function private.sc_demo_guard() from public, anon;
revoke all on function private.sc_load_demo_data() from public, anon;
revoke all on function private.sc_demo_reset() from public, anon;
grant execute on function private.sc_demo_guard() to authenticated;
grant execute on function private.sc_load_demo_data() to authenticated;
grant execute on function private.sc_demo_reset() to authenticated;
revoke all on function public.sc_load_demo_data() from public, anon;
revoke all on function public.sc_demo_reset() from public, anon;
grant execute on function public.sc_load_demo_data() to authenticated;
grant execute on function public.sc_demo_reset() to authenticated;

comment on function public.sc_load_demo_data() is
  'Galmee School: loads the sample school into the empty "Galmee School Demo" business. Owner only; refuses any other business.';
comment on function public.sc_demo_reset() is
  'Galmee School: removes every school row of the "Galmee School Demo" business and loads the sample school again. Owner only; refuses any other business.';
