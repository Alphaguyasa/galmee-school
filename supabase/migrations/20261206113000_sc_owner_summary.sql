-- sc_owner_summary: the school's row of the owner-summary contract (E3 step 11), read by the Telegram bot's /today
-- and by the evening summary. One row per school tenant the caller can see (security_invoker: RLS of the tables
-- underneath decides), for today in Africa/Addis_Ababa.
--   tx_count / sales_total = fee receipts issued today and their total (fees collected)
--   cash_total             = collected in cash today
--   credit_total           = 0 (a school does not sell on credit; unpaid fees are owed_total)
--   owed_total             = unpaid fees on all invoices
--   attention_count        = invoices past their due date and not fully paid
--   extra                  = telebirr_total, other_total, overdue_total, unpaid_students, present_today, absent_today
-- Figures only: no student or guardian names cross this view.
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
       coalesce(r.total, 0)::numeric(14,2) as sales_total,
       coalesce(r.cash, 0)::numeric(14,2) as cash_total,
       0::numeric(14,2) as credit_total,
       coalesce(i.owed, 0)::numeric(14,2) as owed_total,
       coalesce(i.overdue_n, 0)::integer as attention_count,
       jsonb_build_object(
         'telebirr_total', coalesce(r.telebirr, 0)::numeric(14,2),
         'other_total', coalesce(r.other, 0)::numeric(14,2),
         'overdue_total', coalesce(i.overdue, 0)::numeric(14,2),
         'unpaid_students', coalesce(i.students, 0),
         'present_today', coalesce(a.present, 0),
         'absent_today', coalesce(a.absent, 0)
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
 where t.vertical = 'school';

revoke all on public.sc_owner_summary from public, anon, authenticated;
grant select on public.sc_owner_summary to authenticated, service_role;
