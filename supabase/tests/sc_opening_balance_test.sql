-- Rollback test for 20261206163000_sc_opening_balance.sql. Run with `execute_sql` as ONE statement.
-- Applies the migration, runs the checks, then RAISES so everything (DDL included) rolls back.
do $test$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ta uuid; tb uuid; c1 uuid; c2 uuid; cb uuid; s1 uuid; s2 uuid; sb uuid; e1 uuid; e2 uuid; eb uuid;
  inv uuid; n int; v numeric; d text; msg text; res text := '';
begin
  execute $mig$-- sc_opening_balance: what a student already owed before the school started using the app.
-- When a school moves over mid-year, the owner or a manager enters each student's balance
-- from the old notebook once; it becomes a normal fee the parent can pay, with a receipt,
-- and shows on the unpaid board for the student's class.
-- Additive only: one new column on this app's own fee plans, a partial unique index, and new
-- functions. No core object is changed; no DROP.

alter table public.sc_fee_plans add column is_opening boolean not null default false;
create unique index sc_fee_plans_one_opening on public.sc_fee_plans (tenant_id) where is_opening;

create function private.sc_add_opening_balance_impl(p_enrollment uuid, p_amount numeric, p_note text)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.current_tenant();
  v_year integer;
  v_plan uuid;
  v_lang text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_amount numeric(12,2);
  v_id uuid;
begin
  if v_tenant is null or private.current_app_role() not in ('owner', 'manager') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then
    raise exception 'bad_amount' using errcode = '22023';
  end if;
  v_amount := round(p_amount, 2);
  if v_note is not null and length(v_note) not between 2 and 80 then
    raise exception 'bad_note' using errcode = '22023';
  end if;

  select e.academic_year into v_year
  from public.sc_enrollments e
  where e.tenant_id = v_tenant and e.id = p_enrollment;
  if v_year is null then
    raise exception 'enrollment_not_found' using errcode = 'P0002';
  end if;

  -- One hidden plan per school carries every opening balance; generators skip it (inactive).
  select id into v_plan from public.sc_fee_plans where tenant_id = v_tenant and is_opening;
  if v_plan is null then
    insert into public.sc_fee_plans (tenant_id, name, period, amount, active, is_opening)
    values (v_tenant, 'Balance from before', 'annual', 1, false, true)
    on conflict (tenant_id) where is_opening do nothing;
    select id into v_plan from public.sc_fee_plans where tenant_id = v_tenant and is_opening;
  end if;

  select coalesce(t.default_lang, 'am') into v_lang from public.tenants t where t.id = v_tenant;

  insert into public.sc_fee_invoices (tenant_id, enrollment_id, fee_plan_id, period_key, description, amount)
  values (
    v_tenant, p_enrollment, v_plan, v_year::text,
    coalesce(v_note, case v_lang when 'om' then 'Liqii duraa' when 'en' then 'Balance from before' else 'ያለፈ ቀሪ ዕዳ' end),
    v_amount
  )
  on conflict (tenant_id, enrollment_id, fee_plan_id, period_key) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'already_entered' using errcode = '23505';
  end if;
  return v_id;
end
$$;

revoke all on function private.sc_add_opening_balance_impl(uuid, numeric, text) from public, anon;
grant execute on function private.sc_add_opening_balance_impl(uuid, numeric, text) to authenticated;

create function public.sc_add_opening_balance(p_enrollment uuid, p_amount numeric, p_note text default null)
returns uuid language sql security invoker set search_path = public, private
as $$ select private.sc_add_opening_balance_impl(p_enrollment, p_amount, p_note) $$;

revoke all on function public.sc_add_opening_balance(uuid, numeric, text) from public, anon;
grant execute on function public.sc_add_opening_balance(uuid, numeric, text) to authenticated;
$mig$;

  insert into auth.users(id, aud, role, email) values
    (ua,'authenticated','authenticated','sc-ob-a@test.invalid'),
    (ub,'authenticated','authenticated','sc-ob-b@test.invalid'),
    (uc,'authenticated','authenticated','sc-ob-c@test.invalid');
  insert into public.tenants(name, vertical) values ('OB School A','school') returning id into ta;
  insert into public.tenants(name, vertical) values ('OB School B','school') returning id into tb;
  insert into public.profiles(user_id, tenant_id, full_name, role) values
    (ua, ta, 'A owner','owner'), (ub, tb, 'B owner','owner'), (uc, ta, 'A teacher','staff');
  insert into public.sc_classes(tenant_id, grade, section) values (ta,'Grade 1','A') returning id into c1;
  insert into public.sc_classes(tenant_id, grade, section) values (ta,'Grade 2','A') returning id into c2;
  insert into public.sc_classes(tenant_id, grade) values (tb,'Grade 1') returning id into cb;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S one') returning id into s1;
  insert into public.sc_students(tenant_id, full_name) values (ta,'S two') returning id into s2;
  insert into public.sc_students(tenant_id, full_name) values (tb,'B student') returning id into sb;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (ta, s1, c1, 2019, 1) returning id into e1;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (ta, s2, c2, 2019, 1) returning id into e2;
  insert into public.sc_enrollments(tenant_id, student_id, class_id, academic_year, roll_no) values (tb, sb, cb, 2019, 1) returning id into eb;

  perform set_config('role','authenticated', true);

  -- Staff may not enter balances.
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role','authenticated')::text, true);
  begin perform public.sc_add_opening_balance(e1, 500); msg := 'ran';
  exception when others then msg := sqlstate; end;
  res := res || 'staff ' || case when msg='42501' then 'ok' else 'FAIL '||msg end || '; ';

  -- Direct writes stay closed.
  begin insert into public.sc_fee_invoices(enrollment_id, fee_plan_id, period_key, description, amount)
    values (e1, gen_random_uuid(), '2019', 'x', 5); msg := 'ran';
  exception when others then msg := sqlstate; end;
  res := res || 'direct insert ' || case when msg='42501' then 'ok' else 'FAIL '||msg end || '; ';

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role','authenticated')::text, true);
  begin perform public.sc_add_opening_balance(eb, 500); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'other school student ' || case when msg='enrollment_not_found' then 'ok' else 'FAIL '||msg end || '; ';
  begin perform public.sc_add_opening_balance(e1, 0); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'zero ' || case when msg='bad_amount' then 'ok' else 'FAIL '||msg end || '; ';
  begin perform public.sc_add_opening_balance(e1, 2000000); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'too big ' || case when msg='bad_amount' then 'ok' else 'FAIL '||msg end || '; ';

  inv := public.sc_add_opening_balance(e1, 1250.555);
  select amount, description into v, d from public.sc_fee_invoices where id = inv;
  res := res || 'entered ' || case when v = 1250.56 and d = 'ያለፈ ቀሪ ዕዳ' then 'ok' else 'FAIL '||v||' '||d end || '; ';
  perform public.sc_add_opening_balance(e2, 300, 'Notebook 2018');
  select count(*) into n from public.sc_fee_plans where tenant_id = ta and is_opening;
  res := res || 'one hidden plan ' || case when n = 1 then 'ok' else 'FAIL '||n end || '; ';
  select count(*) into n from public.sc_fee_plans where tenant_id = ta and is_opening and not active;
  res := res || 'plan inactive ' || case when n = 1 then 'ok' else 'FAIL' end || '; ';
  select description into d from public.sc_fee_invoices where enrollment_id = e2;
  res := res || 'note ' || case when d = 'Notebook 2018' then 'ok' else 'FAIL '||d end || '; ';

  begin perform public.sc_add_opening_balance(e1, 100); msg := 'ran';
  exception when others then msg := sqlerrm; end;
  res := res || 'twice ' || case when msg='already_entered' then 'ok' else 'FAIL '||msg end || '; ';

  -- The unpaid board shows each balance on its own class only.
  select owed into v from public.sc_unpaid_by_class where class_id = c1 and period_key = '2019';
  res := res || 'board class 1 ' || case when v = 1250.56 then 'ok' else 'FAIL '||coalesce(v::text,'none') end || '; ';
  select owed into v from public.sc_unpaid_by_class where class_id = c2 and period_key = '2019';
  res := res || 'board class 2 ' || case when v = 300 then 'ok' else 'FAIL '||coalesce(v::text,'none') end || '; ';

  -- Paying it works like any fee.
  perform public.sc_record_fee_payment(inv, 250, 'cash', null, gen_random_uuid());
  select amount - paid into v from public.sc_fee_invoices where id = inv;
  res := res || 'payment ' || case when v = 1000.56 then 'ok' else 'FAIL '||v end || '; ';

  -- Generating annual fees skips the hidden plan.
  insert into public.sc_fee_plans(tenant_id, name, period, amount) values (ta, 'Annual', 'annual', 900);
  n := public.sc_generate_invoices(2019, 'annual', '2019', null);
  res := res || 'generator skips it ' || case when n = 2 then 'ok' else 'FAIL '||n end || '; ';

  -- The other school sees none of it.
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role','authenticated')::text, true);
  select count(*) into n from public.sc_fee_invoices;
  res := res || 'other school reads ' || case when n = 0 then 'ok' else 'FAIL '||n end || '; ';

  raise exception 'RESULTS: %', res;
end
$test$;
