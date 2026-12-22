-- sc_discounted_invoices: the billing run takes discounts off (SC2 build step 4). Apply after sc_discounts.
-- For each student and fee plan, the student's active, not-excluded discount whose rule is switched on and has the
-- highest priority (ties: the larger discount, then the rule name) is taken off the plan amount: a percentage
-- (rounded to the cent) or a fixed amount, never more than the fee. The bill keeps a snapshot: discount_amount and
-- discount_rule_name, so the receipt still shows the name if the rule is renamed later. Bills already made are never
-- touched (same "on conflict do nothing" as before), so a rule change applies from the next billing run.
-- A fully discounted fee (scholarship of 100%) is still billed, at 0 (its status is then 'paid', nothing to remind),
-- so it shows on the student's list; for that the amount check becomes amount >= 0 with "something was billed or taken off".
-- Additive apart from that one check on this app's own table; the function keeps its name, arguments and grants.

alter table public.sc_fee_invoices drop constraint sc_fee_invoices_amount_check;
alter table public.sc_fee_invoices add constraint sc_fee_invoices_amount_check
  check (amount >= 0 and amount + discount_amount > 0);

create or replace function private.sc_generate_invoices_impl(p_academic_year integer, p_period text, p_period_key text, p_due date)
returns integer language plpgsql security definer set search_path = public, private as $$
declare v_tenant uuid := private.current_tenant(); v_count integer;
begin
  if v_tenant is null then raise exception 'not_authenticated'; end if;
  if private.current_app_role() not in ('owner','manager') then raise exception 'owner_or_manager_only'; end if;
  if p_period not in ('monthly','term','annual') then raise exception 'invalid_period'; end if;
  if (p_period = 'monthly' and p_period_key !~ '^[0-9]{4}-(0[1-9]|1[0-3])$')
    or (p_period = 'term' and p_period_key !~ '^[0-9]{4}-T[1-4]$')
    or (p_period = 'annual' and p_period_key !~ '^[0-9]{4}$')
    or left(p_period_key, 4)::int <> p_academic_year then
    raise exception 'invalid_period_key';
  end if;

  insert into public.sc_fee_invoices (tenant_id, enrollment_id, fee_plan_id, period_key, description, amount, due_date,
                                      discount_amount, discount_rule_name)
  select v_tenant, e.id, p.id, p_period_key, p.name, p.amount - coalesce(d.off, 0), p_due,
         coalesce(d.off, 0), d.rule_name
  from public.sc_enrollments e
  join public.sc_students s on s.tenant_id = e.tenant_id and s.id = e.student_id and s.status = 'active'
  join public.sc_classes c on c.tenant_id = e.tenant_id and c.id = e.class_id
  join public.sc_fee_plans p on p.tenant_id = e.tenant_id and p.active and p.period = p_period
    and (p.grade is null or p.grade = c.grade)
  left join lateral (
    select r.name as rule_name,
           least(p.amount, case when r.pct is not null then round(p.amount * r.pct / 100, 2) else r.amount end) as off
      from public.sc_student_discounts sd
      join public.sc_discount_rules r on r.tenant_id = sd.tenant_id and r.id = sd.rule_id and r.active
     where sd.tenant_id = v_tenant and sd.student_id = s.id and sd.active and not sd.excluded
     order by r.priority desc, 2 desc, r.name
     limit 1
  ) d on true
  where e.tenant_id = v_tenant and e.academic_year = p_academic_year
  on conflict (tenant_id, enrollment_id, fee_plan_id, period_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
