create table public.training_days (
  training_date date primary key,
  phase text not null default 'entry' check (phase in ('entry', 'exit', 'closed'))
);

create table public.daily_attendance (
  training_date date not null references public.training_days(training_date),
  trainee_id uuid not null references public.trainees(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz check (checked_out_at >= checked_in_at),
  primary key (training_date, trainee_id)
);

alter table public.training_days enable row level security;
alter table public.daily_attendance enable row level security;
revoke all on public.training_days, public.daily_attendance from anon, authenticated;
grant select, insert, update on public.training_days to authenticated;
grant select on public.daily_attendance to authenticated;
grant select on public.training_days to service_role;

create policy training_days_admin on public.training_days
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy daily_attendance_admin_read on public.daily_attendance
  for select to authenticated using ((select public.is_admin()));

create function public.record_daily_attendance(civil text, day date, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_phase text;
  person uuid;
  entry_time timestamptz;
  exit_time timestamptz;
begin
  if day is distinct from (now() at time zone 'Asia/Riyadh')::date
     or action is null or action not in ('entry', 'exit') then
    return jsonb_build_object('error', 'الجلسة غير متاحة. حدّث الصفحة وحاول مجددًا.');
  end if;
  select phase into current_phase from public.training_days
    where training_date = day for share;
  if current_phase is distinct from action then
    return jsonb_build_object('error', 'تغيّرت مرحلة التحضير. حدّث الصفحة وحاول مجددًا.');
  end if;
  select id into person from public.trainees where civil_id = civil and active for share;
  if person is null then
    return jsonb_build_object('error', 'تعذر تسجيل الحضور بهذا السجل المدني.');
  end if;
  if action = 'entry' then
    insert into public.daily_attendance(training_date, trainee_id) values (day, person)
      on conflict (training_date, trainee_id) do nothing;
  else
    update public.daily_attendance set checked_out_at = greatest(clock_timestamp(), checked_in_at)
      where training_date = day and trainee_id = person and checked_out_at is null;
  end if;
  select checked_in_at, checked_out_at into entry_time, exit_time
    from public.daily_attendance where training_date = day and trainee_id = person;
  if entry_time is null then
    return jsonb_build_object('error', 'يلزم تسجيل الدخول أولًا. راجع المشرف.');
  end if;
  return jsonb_build_object('recorded_at', case when action = 'entry' then entry_time else exit_time end);
end;
$$;

revoke all on function public.record_daily_attendance(text, date, text) from public, anon, authenticated;
grant execute on function public.record_daily_attendance(text, date, text) to service_role;

create function public.daily_attendance_report(day date)
returns jsonb language sql stable set search_path = '' as $$
  select case when (select public.is_admin()) then
    coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.full_name,
      'entry', a.checked_in_at, 'exit', a.checked_out_at
    ) order by t.full_name, t.id), '[]'::jsonb)
  end
  from public.trainees t
  left join public.daily_attendance a on a.trainee_id = t.id and a.training_date = day
  where t.active or a.trainee_id is not null;
$$;
revoke all on function public.daily_attendance_report(date) from public, anon;
grant execute on function public.daily_attendance_report(date) to authenticated;
