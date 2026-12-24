-- sc_change_bills: correct fee bills that were already made. Until now a bill could never change: a wrong amount in the fee
-- plan made hundreds of wrong bills, and a student who left owed the whole year for ever, in every unpaid list and total.
--
-- * sc_change_bills(bills, change, amount, reason), owner and managers only, up to 2000 bills at once:
--     'cancel'  nothing more is owed: the bill goes down to what was already paid (0 when nothing was).
--     'price'   the fee should have been this much: each bill is worked out again with the discount it was made with.
--               A cancelled bill stays cancelled (counted as kept).
--     'amount'  one bill to exactly this amount, whatever its discount.
-- * Money already received is never touched: a bill cannot go below what was paid on it. Those are left as they are and
--   counted in the answer (kept), so the office can cancel a receipt first when that is what is wrong.
-- * Every change is written down (sc_bill_changes): old and new amount, reason, who and when. It cannot be edited.
-- * The bill keeps its row, so making the bills of that month again does not bring a cancelled one back.
-- * All lists, reminders and the owner's summary read amount - paid and are right by themselves.

alter table public.sc_fee_invoices
  drop constraint sc_fee_invoices_amount_check,
  add constraint sc_fee_invoices_amount_check check (amount >= 0);  -- a cancelled bill without a discount is 0

create table public.sc_bill_changes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  invoice_id uuid not null,
  change text not null check (change in ('cancel', 'price', 'amount')),
  old_amount numeric(12,2) not null,
  new_amount numeric(12,2) not null,
  old_discount numeric(12,2) not null,
  new_discount numeric(12,2) not null,
  reason text not null check (char_length(reason) between 3 and 200),
  created_by uuid not null,
  created_by_name text,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (tenant_id, invoice_id) references public.sc_fee_invoices(tenant_id, id) on delete cascade
);
create index sc_bill_changes_invoice_idx on public.sc_bill_changes (tenant_id, invoice_id, created_at);
create index sc_bill_changes_day_idx on public.sc_bill_changes (tenant_id, created_at);

alter table public.sc_bill_changes enable row level security;
revoke all on public.sc_bill_changes from anon, authenticated;
grant select on public.sc_bill_changes to authenticated;
create policy sc_bill_changes_sel on public.sc_bill_changes for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.sc_change_bills_impl(p_invoices uuid[], p_change text, p_amount numeric, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.current_tenant();
  v_reason text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
  v_amount numeric(12,2);
  v_name text;
  v_changed int := 0; v_kept int := 0; v_same int := 0;
  v_new numeric(12,2); v_off numeric(12,2);
  i record;
begin
  if v_tenant is null then raise exception 'not_authenticated'; end if;
  if private.current_app_role() is null or private.current_app_role() not in ('owner', 'manager') then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(v_reason) not between 3 and 200 then raise exception 'reason_required' using errcode = '22023'; end if;
  if p_change is null or p_change not in ('cancel', 'price', 'amount') then raise exception 'bad_change' using errcode = '22023'; end if;
  if coalesce(cardinality(p_invoices), 0) not between 1 and 2000 or (p_change = 'amount' and cardinality(p_invoices) <> 1) then raise exception 'bad_bills' using errcode = '22023'; end if;
  if p_change <> 'cancel' then
    if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'bad_amount' using errcode = '22023'; end if;
    v_amount := round(p_amount, 2);
  end if;
  select p.full_name into v_name from profiles p where p.user_id = auth.uid();

  -- The lock a payment and a cancelled receipt take, so none of them cross.
  perform pg_advisory_xact_lock(hashtextextended('sc_receipt:' || v_tenant::text, 0));
  if (select count(*) from sc_fee_invoices f where f.tenant_id = v_tenant and f.id = any (p_invoices)) <> (select count(distinct x) from unnest(p_invoices) x) then
    raise exception 'bill_not_found' using errcode = 'P0002';
  end if;

  for i in
    select f.id, f.amount, f.paid, f.discount_amount as off, f.discount_rule_name as rule, r.pct, r.amount as rule_amount, c.change as last_change
      from sc_fee_invoices f
      left join lateral (select b.change from sc_bill_changes b where b.tenant_id = v_tenant and b.invoice_id = f.id order by b.created_at desc, b.id desc limit 1) c on true
      left join lateral (select d.pct, d.amount from sc_discount_rules d where d.tenant_id = v_tenant and d.name = f.discount_rule_name order by d.active desc, d.updated_at desc limit 1) r on true
     where f.tenant_id = v_tenant and f.id = any (p_invoices)
     order by f.id
  loop
    if p_change = 'price' and i.last_change is not distinct from 'cancel' then v_kept := v_kept + 1; continue; end if;
    if p_change = 'cancel' then
      v_new := i.paid; v_off := i.off;
    elsif p_change = 'amount' then
      v_new := v_amount; v_off := i.off;
    else
      -- The same discount on the right price: a percentage is taken again, a fixed sum stays; a rule that is gone keeps its share.
      v_off := case when i.off = 0 then 0
                    when i.pct is not null then round(v_amount * i.pct / 100, 2)
                    when i.rule_amount is not null then least(v_amount, i.rule_amount)
                    else round(v_amount * i.off / (i.amount + i.off), 2) end;
      v_new := v_amount - v_off;
    end if;
    if v_new = i.amount and v_off = i.off then v_same := v_same + 1; continue; end if;
    if v_new < i.paid then v_kept := v_kept + 1; continue; end if;
    update sc_fee_invoices set amount = v_new, discount_amount = v_off where tenant_id = v_tenant and id = i.id;
    insert into sc_bill_changes (tenant_id, invoice_id, change, old_amount, new_amount, old_discount, new_discount, reason, created_by, created_by_name)
    values (v_tenant, i.id, p_change, i.amount, v_new, i.off, v_off, v_reason, auth.uid(), v_name);
    v_changed := v_changed + 1;
  end loop;
  return jsonb_build_object('changed', v_changed, 'kept', v_kept, 'same', v_same);
end $$;
create function public.sc_change_bills(p_invoices uuid[], p_change text, p_reason text, p_amount numeric default null)
returns jsonb language sql security invoker set search_path = public, private as
$$ select private.sc_change_bills_impl(p_invoices, p_change, p_amount, p_reason) $$;
revoke all on function private.sc_change_bills_impl(uuid[], text, numeric, text) from public, anon;
revoke all on function public.sc_change_bills(uuid[], text, text, numeric) from public, anon;
grant execute on function private.sc_change_bills_impl(uuid[], text, numeric, text) to authenticated;
grant execute on function public.sc_change_bills(uuid[], text, text, numeric) to authenticated;

do $$
begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $$;
