-- sc_cancel_receipt: a fee payment recorded by mistake (wrong child, wrong amount, paid twice) can be cancelled.
-- Until now a wrong receipt could not be corrected: the bill stayed paid and the parent was not reminded.
--
-- * The receipt is never changed or deleted. A cancellation is its own row, one per receipt, with a reason and who did
--   it, and cannot be edited or undone (record the right payment instead). Owner and managers only.
-- * The bill is open again for that amount.
-- * Money: the cancellation counts on its own day, by the receipt's method. A day already handed over stays as it was.
-- * The parent got "payment received" for this receipt, so they are told it was cancelled (same queue; never blocks).
-- * Pressing twice changes nothing: the second call answers with the first cancellation.
-- sc_owner_summary: money net of today's cancellations; extra.cancelled_count / cancelled_total show the owner that it
-- happened. tx_count stays the number of receipts given.

create table public.sc_receipt_cancellations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  receipt_id uuid not null unique references public.sc_fee_receipts(id) on delete cascade,
  invoice_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  method public.pay_method not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 200),
  cancelled_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, invoice_id) references public.sc_fee_invoices(tenant_id, id) on delete cascade
);
create index sc_receipt_cancellations_day_idx on public.sc_receipt_cancellations (tenant_id, created_at);
create index sc_receipt_cancellations_invoice_idx on public.sc_receipt_cancellations (tenant_id, invoice_id);

alter table public.sc_receipt_cancellations enable row level security;
revoke all on public.sc_receipt_cancellations from anon;
revoke insert, update, delete, truncate on public.sc_receipt_cancellations from authenticated;
grant select on public.sc_receipt_cancellations to authenticated, service_role;
create policy sc_receipt_cancellations_sel on public.sc_receipt_cancellations for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.sc_cancel_receipt_impl(p_receipt uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  v_tenant uuid := private.current_tenant();
  v_receipt sc_fee_receipts%rowtype;
  v_inv sc_fee_invoices%rowtype;
  v_old sc_receipt_cancellations%rowtype;
  v_school text; v_lang text; v_student text; v_phone text; v_amt text; v_rem text;
begin
  if v_tenant is null then raise exception 'not_authenticated'; end if;
  if private.current_app_role() is null or private.current_app_role() not in ('owner', 'manager') then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(char_length(btrim(p_reason)), 0) not between 3 and 200 then raise exception 'reason_required' using errcode = '22023'; end if;

  -- The lock sc_record_fee_payment takes, so a payment and a cancellation never cross.
  perform pg_advisory_xact_lock(hashtextextended('sc_receipt:' || v_tenant::text, 0));
  select * into v_receipt from sc_fee_receipts where tenant_id = v_tenant and id = p_receipt;
  if not found then raise exception 'receipt_not_found' using errcode = 'P0002'; end if;
  select * into v_old from sc_receipt_cancellations where receipt_id = p_receipt;
  if found then return jsonb_build_object('receipt_no', v_receipt.receipt_no, 'amount', v_old.amount, 'replayed', true); end if;

  update sc_fee_invoices set paid = paid - v_receipt.amount where tenant_id = v_tenant and id = v_receipt.invoice_id returning * into v_inv;
  insert into sc_receipt_cancellations (tenant_id, receipt_id, invoice_id, amount, method, reason, cancelled_by)
  values (v_tenant, p_receipt, v_receipt.invoice_id, v_receipt.amount, v_receipt.method, btrim(p_reason), auth.uid());

  select t.name, coalesce(t.default_lang, 'am'), s.full_name, g.phone into v_school, v_lang, v_student, v_phone
    from sc_enrollments e
    join sc_students s on s.tenant_id = e.tenant_id and s.id = e.student_id
    left join sc_guardians g on g.tenant_id = s.tenant_id and g.id = s.guardian_id
    join tenants t on t.id = e.tenant_id
   where e.tenant_id = v_tenant and e.id = v_inv.enrollment_id;
  v_phone := regexp_replace(coalesce(v_phone, ''), '[\s-]', '', 'g');
  if v_phone ~ '^\+?[0-9]{9,15}$' then
    v_amt := to_char(v_receipt.amount, 'FM999,999,990.00');
    v_rem := to_char(v_inv.amount - v_inv.paid, 'FM999,999,990.00');
    begin
      perform private.bot_queue_notification(v_tenant, 'sms', v_phone, case v_lang
        when 'om' then v_school || ': nagaheen lakk. ' || v_receipt.receipt_no || ' (qarshii ' || v_amt || ', ' || v_student || ') haqameera. Kan hafe: ' || v_rem || ' qarshii. Gaaffii yoo qabaattan mana barumsaa bilbilaa.'
        when 'en' then v_school || ': receipt no. ' || v_receipt.receipt_no || ' (' || v_amt || ' birr, ' || v_student || ') was cancelled. Still owed: ' || v_rem || ' birr. Please call the school if you have questions.'
        else v_school || '፡ ደረሰኝ ቁ. ' || v_receipt.receipt_no || ' (' || v_amt || ' ብር፣ ' || v_student || ') ተሰርዟል። ቀሪ፡ ' || v_rem || ' ብር። ጥያቄ ካለዎት ትምህርት ቤቱን ይደውሉ።' end);
    exception when others then
      null; -- a queue problem must never undo the correction
    end;
  end if;
  return jsonb_build_object('receipt_no', v_receipt.receipt_no, 'amount', v_receipt.amount, 'replayed', false);
end $$;
create function public.sc_cancel_receipt(p_receipt uuid, p_reason text) returns jsonb language sql security invoker set search_path = public, private as
$$ select private.sc_cancel_receipt_impl(p_receipt, p_reason) $$;
revoke all on function private.sc_cancel_receipt_impl(uuid, text) from public, anon;
revoke all on function public.sc_cancel_receipt(uuid, text) from public, anon;
grant execute on function private.sc_cancel_receipt_impl(uuid, text) to authenticated;
grant execute on function public.sc_cancel_receipt(uuid, text) to authenticated;

-- A cancellation with what the receipt was for: what the lists, reports and downloads read.
create view public.sc_cancellation_details with (security_invoker = true) as
select c.tenant_id, c.receipt_id, c.amount, c.method, c.reason, c.created_at, c.cancelled_by,
       d.receipt_no, d.created_at as received_at, d.invoice_id, d.period_key, d.description, d.full_name, d.grade, d.section
  from public.sc_receipt_cancellations c
  join public.sc_receipt_details d on d.tenant_id = c.tenant_id and d.receipt_id = c.receipt_id;
revoke all on public.sc_cancellation_details from public, anon;
grant select on public.sc_cancellation_details to authenticated;

create or replace view public.sc_owner_summary with (security_invoker = true) as
with bounds as (
  select x.d as day,
         (x.d::timestamp at time zone 'Africa/Addis_Ababa') as t0,
         ((x.d + 1)::timestamp at time zone 'Africa/Addis_Ababa') as t1
    from (select (now() at time zone 'Africa/Addis_Ababa')::date as d) x
)
select t.id as tenant_id,
       b.day,
       coalesce(r.n, 0)::integer as tx_count,
       (coalesce(r.total, 0) - coalesce(c.total, 0))::numeric(14,2) as sales_total,
       (coalesce(r.cash, 0) - coalesce(c.cash, 0))::numeric(14,2) as cash_total,
       0::numeric(14,2) as credit_total,
       coalesce(i.owed, 0)::numeric(14,2) as owed_total,
       coalesce(i.overdue_n, 0)::integer as attention_count,
       jsonb_build_object(
         'telebirr_total', (coalesce(r.telebirr, 0) - coalesce(c.telebirr, 0))::numeric(14,2),
         'other_total', (coalesce(r.other, 0) - coalesce(c.other, 0))::numeric(14,2),
         'overdue_total', coalesce(i.overdue, 0)::numeric(14,2),
         'unpaid_students', coalesce(i.students, 0),
         'present_today', coalesce(a.present, 0),
         'absent_today', coalesce(a.absent, 0),
         'cancelled_count', coalesce(c.n, 0),
         'cancelled_total', coalesce(c.total, 0)::numeric(14,2)
       ) as extra
  from public.tenants t
 cross join bounds b
  left join lateral (
    select count(*) as n,
           sum(fr.amount) as total,
           sum(fr.amount) filter (where fr.method = 'cash') as cash,
           sum(fr.amount) filter (where fr.method = 'telebirr') as telebirr,
           sum(fr.amount) filter (where fr.method not in ('cash', 'telebirr')) as other
      from public.sc_fee_receipts fr
     where fr.tenant_id = t.id and fr.created_at >= b.t0 and fr.created_at < b.t1
  ) r on true
  left join lateral (
    select sum(fi.amount - fi.paid) as owed,
           count(*) filter (where fi.due_date < b.day) as overdue_n,
           sum(fi.amount - fi.paid) filter (where fi.due_date < b.day) as overdue,
           count(distinct e.student_id) as students
      from public.sc_fee_invoices fi
      join public.sc_enrollments e on e.tenant_id = fi.tenant_id and e.id = fi.enrollment_id
     where fi.tenant_id = t.id and fi.paid < fi.amount
  ) i on true
  left join lateral (
    select count(*) filter (where at.status in ('present', 'late')) as present,
           count(*) filter (where at.status = 'absent') as absent
      from public.sc_attendance at
     where at.tenant_id = t.id and at.day = b.day
  ) a on true
  left join lateral (
    select count(*) as n,
           sum(rc.amount) as total,
           sum(rc.amount) filter (where rc.method = 'cash') as cash,
           sum(rc.amount) filter (where rc.method = 'telebirr') as telebirr,
           sum(rc.amount) filter (where rc.method not in ('cash', 'telebirr')) as other
      from public.sc_receipt_cancellations rc
     where rc.tenant_id = t.id and rc.created_at >= b.t0 and rc.created_at < b.t1
  ) c on true
 where t.vertical = 'school';


-- An unpaid or held school cannot cancel either (core_bill_03).
do $$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
end $$;
