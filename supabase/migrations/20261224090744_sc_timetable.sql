-- The weekly timetable of each class, and the hours of the lessons.
--
-- * Everybody in the school reads it; owner and managers write it, one class at a time, as a whole week.
-- * A teacher is a name, and also an account when that person uses the app ("my lessons"). Many teachers have no login.
-- * Two classes with the same teacher at the same time are shown by the app, not refused: classes are sometimes joined.

create table public.sc_lesson_times (
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  period smallint not null check (period between 1 and 12),
  starts time not null,
  ends time not null check (ends > starts),
  primary key (tenant_id, period)
);
create table public.sc_timetable_slots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default private.current_tenant() references public.tenants(id) on delete cascade,
  class_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6), -- Monday = 0
  period smallint not null check (period between 1 and 12),
  subject_id uuid not null,
  teacher_id uuid references auth.users(id) on delete set null,
  teacher_name text check (char_length(teacher_name) between 2 and 80),
  created_at timestamptz not null default now(),
  unique (tenant_id, class_id, weekday, period),
  foreign key (tenant_id, class_id) references public.sc_classes(tenant_id, id) on delete cascade,
  foreign key (tenant_id, subject_id) references public.sc_subjects(tenant_id, id) on delete cascade
);
create index sc_timetable_slots_subject_idx on public.sc_timetable_slots (tenant_id, subject_id);
create index sc_timetable_slots_teacher_idx on public.sc_timetable_slots (teacher_id) where teacher_id is not null;

alter table public.sc_lesson_times enable row level security;
alter table public.sc_timetable_slots enable row level security;
revoke all on public.sc_lesson_times, public.sc_timetable_slots from anon;
revoke insert, update, delete, truncate on public.sc_lesson_times, public.sc_timetable_slots from authenticated;
grant select on public.sc_lesson_times, public.sc_timetable_slots to authenticated;
create policy sc_lesson_times_sel on public.sc_lesson_times for select to authenticated using (tenant_id = (select private.current_tenant()));
create policy sc_timetable_slots_sel on public.sc_timetable_slots for select to authenticated using (tenant_id = (select private.current_tenant()));

create function private.sc_save_timetable(p_class uuid, p_slots jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); v_grade text; v_rows int; v_good int;
begin
  if private.current_app_role()::text not in ('owner', 'manager') then raise exception 'forbidden' using errcode = '42501'; end if;
  select c.grade into v_grade from public.sc_classes c where c.id = p_class and c.tenant_id = v_tenant;
  if not found then raise exception 'class_not_found' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots) > 84 then raise exception 'bad_slots' using errcode = '22023'; end if;
  -- One save at a time per class, so two people cannot mix their weeks.
  perform pg_advisory_xact_lock(hashtextextended('sc_timetable:' || p_class::text, 0));
  delete from public.sc_timetable_slots s where s.tenant_id = v_tenant and s.class_id = p_class;
  begin
    insert into public.sc_timetable_slots (tenant_id, class_id, weekday, period, subject_id, teacher_id, teacher_name)
    select v_tenant, p_class, x.weekday, x.period, x.subject, p.user_id, coalesce(p.full_name, nullif(btrim(x.teacher_name), ''))
    from jsonb_to_recordset(p_slots) as x(weekday smallint, period smallint, subject uuid, teacher uuid, teacher_name text)
    join public.sc_subjects j on j.id = x.subject and j.tenant_id = v_tenant and (j.grade is null or j.grade = v_grade)
    left join public.profiles p on p.user_id = x.teacher and p.tenant_id = v_tenant;
    get diagnostics v_good = row_count;
  exception when others then raise exception 'bad_slots' using errcode = '22023';
  end;
  v_rows := jsonb_array_length(p_slots);
  -- A subject of another grade or school was in it: nothing is saved.
  if v_good <> v_rows then raise exception 'bad_subject' using errcode = '22023'; end if;
  return v_good;
end $$;

create function private.sc_save_lesson_times(p_times jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := private.core_require_tenant(); v_n int;
begin
  if private.current_app_role()::text not in ('owner', 'manager') then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_times) is distinct from 'array' or jsonb_array_length(p_times) > 12 then raise exception 'bad_times' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('sc_lesson_times:' || v_tenant::text, 0));
  delete from public.sc_lesson_times t where t.tenant_id = v_tenant;
  begin
    insert into public.sc_lesson_times (tenant_id, period, starts, ends)
    select v_tenant, x.period, x.starts, x.ends from jsonb_to_recordset(p_times) as x(period smallint, starts time, ends time);
    get diagnostics v_n = row_count;
  exception when others then raise exception 'bad_times' using errcode = '22023';
  end;
  if exists (select 1 from public.sc_lesson_times a join public.sc_lesson_times b on b.tenant_id = a.tenant_id and b.period > a.period and b.starts < a.ends where a.tenant_id = v_tenant) then
    raise exception 'times_overlap' using errcode = '22023';
  end if;
  return v_n;
end $$;

create function public.sc_save_timetable(p_class uuid, p_slots jsonb) returns integer language sql security invoker set search_path = '' as $$ select private.sc_save_timetable(p_class, p_slots) $$;
create function public.sc_save_lesson_times(p_times jsonb) returns integer language sql security invoker set search_path = '' as $$ select private.sc_save_lesson_times(p_times) $$;
revoke all on function private.sc_save_timetable(uuid, jsonb), public.sc_save_timetable(uuid, jsonb), private.sc_save_lesson_times(jsonb), public.sc_save_lesson_times(jsonb) from public, anon;
grant execute on function private.sc_save_timetable(uuid, jsonb), public.sc_save_timetable(uuid, jsonb), private.sc_save_lesson_times(jsonb), public.sc_save_lesson_times(jsonb) to authenticated;

do $$ begin
  if to_regprocedure('private.apply_write_locks()') is not null then perform private.apply_write_locks(); end if;
  if to_regprocedure('private.apply_hold_policies()') is not null then perform private.apply_hold_policies(); end if;
end $$;
