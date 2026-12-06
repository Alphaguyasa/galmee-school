-- sc_opening_balance: what a student already owed before the school started using the app.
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
