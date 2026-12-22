-- sc_discounts: sibling and scholarship discounts, part 1 (SC2 build steps 1 to 3).
-- Rules (sc_discount_rules) and who gets them (sc_student_discounts); manual assignments by the owner or a manager;
-- sibling discounts found automatically from the shared parent. Invoices get two snapshot columns that the billing
-- run will fill in step 4 (default 0 / null, so nothing changes for existing bills).
-- Additive only: two new tables, two new columns on this app's own sc_fee_invoices, new functions. No core object
-- is changed; no DROP.
--
-- Priority: when a student has several active discounts for a bill, the one with the HIGHEST priority number wins
-- (ties: larger discount, then rule name). Used by step 4.
-- Sibling order: within one parent's active children, the child in the highest class (sc_classes.sort_order of this
-- year's enrollment) pays in full; then older by date of birth; then the earlier enrollment. 2nd and later children
-- get the active sibling rule with the highest priority.

create table public.sc_discount_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 60),
  kind text not null check (kind in ('sibling', 'staff_child', 'scholarship', 'sponsor', 'custom')),
  pct numeric(5,2) check (pct > 0 and pct <= 100),
  amount numeric(12,2) check (amount > 0 and amount <= 1000000),
  priority integer not null default 100 check (priority between 0 and 1000),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  check (num_nonnulls(pct, amount) = 1),
  unique (tenant_id, id)
);

create table public.sc_student_discounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  student_id uuid not null,
  rule_id uuid not null,
  source text not null default 'manual' check (source in ('manual', 'auto_sibling')),
  note text check (note is null or length(note) <= 200),
  approved_by uuid default auth.uid(),
  active boolean not null default true,
  excluded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  unique (tenant_id, student_id, rule_id),
  foreign key (tenant_id, student_id) references public.sc_students (tenant_id, id) on delete cascade,
  foreign key (tenant_id, rule_id) references public.sc_discount_rules (tenant_id, id) on delete cascade
);
create index sc_student_discounts_rule_idx on public.sc_student_discounts (tenant_id, rule_id);

alter table public.sc_fee_invoices
  add column discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  add column discount_rule_name text check (discount_rule_name is null or length(discount_rule_name) <= 60);

-- Everyone in the school reads (the clerk sees why a bill is lower); only the functions below write.
alter table public.sc_discount_rules enable row level security;
alter table public.sc_student_discounts enable row level security;
create policy sc_discount_rules_sel on public.sc_discount_rules for select to authenticated
  using (tenant_id = (select private.current_tenant()));
create policy sc_student_discounts_sel on public.sc_student_discounts for select to authenticated
  using (tenant_id = (select private.current_tenant()));
revoke all on public.sc_discount_rules, public.sc_student_discounts from anon, authenticated;
grant select on public.sc_discount_rules, public.sc_student_discounts to authenticated;

create function private.sc_discount_guard()
returns uuid
language plpgsql
stable
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.current_tenant();
begin
  if v_tenant is null or private.current_app_role() is null or private.current_app_role() not in ('owner', 'manager') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v_tenant;
end
$$;

create function private.sc_save_discount_rule_impl(
  p_id uuid, p_name text, p_kind text, p_pct numeric, p_amount numeric, p_priority integer)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.sc_discount_guard();
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if length(v_name) not between 2 and 60 then raise exception 'bad_name' using errcode = '22023'; end if;
  if p_kind is null or p_kind not in ('sibling', 'staff_child', 'scholarship', 'sponsor', 'custom') then
    raise exception 'bad_kind' using errcode = '22023';
  end if;
  if num_nonnulls(p_pct, p_amount) <> 1
     or (p_pct is not null and (p_pct <= 0 or p_pct > 100))
     or (p_amount is not null and (p_amount <= 0 or p_amount > 1000000)) then
    raise exception 'bad_value' using errcode = '22023';
  end if;
  if p_priority is not null and p_priority not between 0 and 1000 then
    raise exception 'bad_priority' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.sc_discount_rules (tenant_id, name, kind, pct, amount, priority)
    values (v_tenant, v_name, p_kind, round(p_pct, 2), round(p_amount, 2), coalesce(p_priority, 100))
    returning id into v_id;
  else
    update public.sc_discount_rules
       set name = v_name, kind = p_kind, pct = round(p_pct, 2), amount = round(p_amount, 2),
           priority = coalesce(p_priority, priority), updated_at = now()
     where tenant_id = v_tenant and id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'rule_not_found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end
$$;

create function private.sc_toggle_discount_rule_impl(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.sc_discount_guard();
begin
  if p_active is null then raise exception 'bad_value' using errcode = '22023'; end if;
  update public.sc_discount_rules set active = p_active, updated_at = now()
   where tenant_id = v_tenant and id = p_id;
  if not found then raise exception 'rule_not_found' using errcode = 'P0002'; end if;
end
$$;

create function private.sc_assign_discount_impl(p_student uuid, p_rule uuid, p_note text)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.sc_discount_guard();
  v_kind text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_row public.sc_student_discounts;
begin
  if not exists (select 1 from public.sc_students s where s.tenant_id = v_tenant and s.id = p_student and s.status = 'active') then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  select r.kind into v_kind from public.sc_discount_rules r where r.tenant_id = v_tenant and r.id = p_rule and r.active;
  if v_kind is null then raise exception 'rule_not_found' using errcode = 'P0002'; end if;
  -- Sibling discounts are found by the refresh, never given by hand.
  if v_kind = 'sibling' then raise exception 'sibling_is_automatic' using errcode = '22023'; end if;
  if v_kind in ('scholarship', 'sponsor') and (v_note is null or length(v_note) < 2) then
    raise exception 'note_required' using errcode = '22023';
  end if;
  if v_note is not null and length(v_note) > 200 then raise exception 'bad_note' using errcode = '22023'; end if;

  select * into v_row from public.sc_student_discounts
   where tenant_id = v_tenant and student_id = p_student and rule_id = p_rule;
  if found then
    if v_row.active then raise exception 'already_assigned' using errcode = '23505'; end if;
    update public.sc_student_discounts
       set active = true, excluded = false, note = v_note, approved_by = auth.uid(), updated_at = now()
     where id = v_row.id;
    return v_row.id;
  end if;
  insert into public.sc_student_discounts (tenant_id, student_id, rule_id, source, note)
  values (v_tenant, p_student, p_rule, 'manual', v_note)
  returning id into v_row.id;
  return v_row.id;
end
$$;

create function private.sc_remove_discount_impl(p_assignment uuid)
returns void
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.sc_discount_guard();
begin
  -- A sibling row is marked excluded, so the next refresh leaves the child at full price.
  update public.sc_student_discounts
     set active = false, excluded = (source = 'auto_sibling'), approved_by = auth.uid(), updated_at = now()
   where tenant_id = v_tenant and id = p_assignment;
  if not found then raise exception 'assignment_not_found' using errcode = 'P0002'; end if;
end
$$;

create function private.sc_refresh_sibling_discounts_impl()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private'
as $$
declare
  v_tenant uuid := private.sc_discount_guard();
  v_rule uuid;
  v_year integer;
  v_added integer := 0;
  v_removed integer := 0;
  v_excluded integer := 0;
  r record;
begin
  select id into v_rule from public.sc_discount_rules
   where tenant_id = v_tenant and kind = 'sibling' and active
   order by priority desc, created_at, id limit 1;
  select max(academic_year) into v_year from public.sc_enrollments where tenant_id = v_tenant;

  create temporary table if not exists sc_sibling_due (student_id uuid primary key) on commit drop;
  truncate sc_sibling_due;
  if v_rule is not null and v_year is not null then
    insert into sc_sibling_due (student_id)
    select x.student_id from (
      select s.id as student_id,
             row_number() over (partition by s.guardian_id
                                order by c.sort_order desc, s.date_of_birth asc nulls last, e.created_at, s.id) as rn
        from public.sc_students s
        join public.sc_enrollments e on e.tenant_id = s.tenant_id and e.student_id = s.id and e.academic_year = v_year
        join public.sc_classes c on c.tenant_id = e.tenant_id and c.id = e.class_id
       where s.tenant_id = v_tenant and s.status = 'active' and s.guardian_id is not null
    ) x where x.rn > 1;

    for r in select d.student_id, sd.id, sd.active, sd.excluded
               from sc_sibling_due d
               left join public.sc_student_discounts sd
                 on sd.tenant_id = v_tenant and sd.student_id = d.student_id and sd.rule_id = v_rule loop
      if r.id is null then
        insert into public.sc_student_discounts (tenant_id, student_id, rule_id, source)
        values (v_tenant, r.student_id, v_rule, 'auto_sibling');
        v_added := v_added + 1;
      elsif r.excluded then
        v_excluded := v_excluded + 1;
      elsif not r.active then
        update public.sc_student_discounts set active = true, updated_at = now() where id = r.id;
        v_added := v_added + 1;
      end if;
    end loop;
  end if;

  -- Children who no longer qualify (left, parent changed, first child now, or the rule was switched off).
  with gone as (
    update public.sc_student_discounts sd
       set active = false, updated_at = now()
     where sd.tenant_id = v_tenant and sd.source = 'auto_sibling' and sd.active
       and (sd.rule_id is distinct from v_rule or sd.student_id not in (select student_id from sc_sibling_due))
    returning 1)
  select count(*) into v_removed from gone;

  return jsonb_build_object('added', v_added, 'removed', v_removed, 'excluded', v_excluded, 'rule', v_rule is not null);
end
$$;

revoke all on function private.sc_discount_guard() from public, anon;
revoke all on function private.sc_save_discount_rule_impl(uuid, text, text, numeric, numeric, integer) from public, anon;
revoke all on function private.sc_toggle_discount_rule_impl(uuid, boolean) from public, anon;
revoke all on function private.sc_assign_discount_impl(uuid, uuid, text) from public, anon;
revoke all on function private.sc_remove_discount_impl(uuid) from public, anon;
revoke all on function private.sc_refresh_sibling_discounts_impl() from public, anon;
grant execute on function private.sc_discount_guard() to authenticated;
grant execute on function private.sc_save_discount_rule_impl(uuid, text, text, numeric, numeric, integer) to authenticated;
grant execute on function private.sc_toggle_discount_rule_impl(uuid, boolean) to authenticated;
grant execute on function private.sc_assign_discount_impl(uuid, uuid, text) to authenticated;
grant execute on function private.sc_remove_discount_impl(uuid) to authenticated;
grant execute on function private.sc_refresh_sibling_discounts_impl() to authenticated;

create function public.sc_save_discount_rule(
  p_id uuid, p_name text, p_kind text, p_pct numeric default null, p_amount numeric default null, p_priority integer default null)
returns uuid language sql security invoker set search_path = public, private
as $$ select private.sc_save_discount_rule_impl(p_id, p_name, p_kind, p_pct, p_amount, p_priority) $$;
create function public.sc_toggle_discount_rule(p_id uuid, p_active boolean)
returns void language sql security invoker set search_path = public, private
as $$ select private.sc_toggle_discount_rule_impl(p_id, p_active) $$;
create function public.sc_assign_discount(p_student uuid, p_rule uuid, p_note text default null)
returns uuid language sql security invoker set search_path = public, private
as $$ select private.sc_assign_discount_impl(p_student, p_rule, p_note) $$;
create function public.sc_remove_discount(p_assignment uuid)
returns void language sql security invoker set search_path = public, private
as $$ select private.sc_remove_discount_impl(p_assignment) $$;
create function public.sc_refresh_sibling_discounts()
returns jsonb language sql security invoker set search_path = public, private
as $$ select private.sc_refresh_sibling_discounts_impl() $$;

revoke all on function public.sc_save_discount_rule(uuid, text, text, numeric, numeric, integer) from public, anon;
revoke all on function public.sc_toggle_discount_rule(uuid, boolean) from public, anon;
revoke all on function public.sc_assign_discount(uuid, uuid, text) from public, anon;
revoke all on function public.sc_remove_discount(uuid) from public, anon;
revoke all on function public.sc_refresh_sibling_discounts() from public, anon;
grant execute on function public.sc_save_discount_rule(uuid, text, text, numeric, numeric, integer) to authenticated;
grant execute on function public.sc_toggle_discount_rule(uuid, boolean) to authenticated;
grant execute on function public.sc_assign_discount(uuid, uuid, text) to authenticated;
grant execute on function public.sc_remove_discount(uuid) to authenticated;
grant execute on function public.sc_refresh_sibling_discounts() to authenticated;
