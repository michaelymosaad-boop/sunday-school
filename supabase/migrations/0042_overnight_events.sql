-- 0042: الفعالية اللي بتخلص يوم تاني (مثال: سبت 9 مساءً لحد أحد 5 صباحاً)
-- end_offset = عدد الأيام بعد يوم البداية اللي بتخلص فيه (0 = نفس اليوم)
-- الحضور بيتسجل باسم يوم البداية، والفعالية بتفضل مفتوحة لحد وقت النهاية

alter table public.event_versions
  add column if not exists end_offset smallint not null default 0;
alter table public.event_versions
  drop constraint if exists event_versions_end_offset_check;
alter table public.event_versions
  add constraint event_versions_end_offset_check check (end_offset between 0 and 6);

-- 1) تطبيق التغيير على الفعالية (نفس منطق 0040 + end_offset)
create or replace function public._apply_event_change(p_action text, p_event_id bigint, p_data jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id       bigint := p_event_id;
  v_from     date := coalesce(nullif(p_data->>'effective_from', '')::date, (now() at time zone 'Africa/Cairo')::date);
  v_weekdays smallint[] := '{}';
  v_dates    date[] := '{}';
  v_offset   smallint := coalesce(nullif(p_data->>'end_offset', '')::smallint, 0);
begin
  if p_action = 'delete' then
    delete from public.events where id = p_event_id;
    if not found then raise exception 'الفعالية مش موجودة'; end if;
    return p_event_id;
  end if;

  if v_offset < 0 or v_offset > 6 then
    raise exception 'الفعالية لازم تخلص خلال أسبوع من يوم البداية';
  end if;
  if v_offset > 0 and nullif(p_data->>'end_time', '') is null then
    raise exception 'الفعالية اللي بتخلص يوم تاني لازم يبقى ليها وقت نهاية';
  end if;

  if p_data->>'kind' = 'weekly' then
    select coalesce(array_agg(x::smallint), '{}') into v_weekdays
      from jsonb_array_elements_text(coalesce(p_data->'weekdays', '[]'::jsonb)) x;
  else
    select coalesce(array_agg(x::date), '{}') into v_dates
      from jsonb_array_elements_text(coalesce(p_data->'dates', '[]'::jsonb)) x;
  end if;

  if p_action = 'add' then
    insert into public.events (name, start_time, end_time, is_active)
    values (
      p_data->>'name',
      (p_data->>'start_time')::time,
      nullif(p_data->>'end_time', '')::time,
      true
    )
    returning id into v_id;
  elsif p_action = 'edit' then
    if not exists (select 1 from public.events where id = p_event_id) then
      raise exception 'الفعالية مش موجودة';
    end if;
    update public.events
      set name = coalesce(nullif(p_data->>'name', ''), name),
          is_active = coalesce((p_data->>'is_active')::boolean, is_active)
      where id = p_event_id;
  else
    raise exception 'إجراء مش معروف';
  end if;

  insert into public.event_versions (event_id, effective_from, kind, weekdays, dates, start_time, end_time, end_offset, tiers)
  values (
    v_id,
    v_from,
    p_data->>'kind',
    v_weekdays,
    v_dates,
    (p_data->>'start_time')::time,
    nullif(p_data->>'end_time', '')::time,
    v_offset,
    coalesce(p_data->'tiers', '[]'::jsonb)
  )
  on conflict (event_id, effective_from) do update
    set kind = excluded.kind,
        weekdays = excluded.weekdays,
        dates = excluded.dates,
        start_time = excluded.start_time,
        end_time = excluded.end_time,
        end_offset = excluded.end_offset,
        tiers = excluded.tiers;

  return v_id;
end;
$$;
revoke execute on function public._apply_event_change(text, bigint, jsonb) from public, anon, authenticated;

-- 2) فعاليات النهارده للخادم: الأول فعاليات امبارح اللي لسه مفتوحة (overnight)، وبعدين فعاليات النهارده
drop function if exists public.my_events_today();
create or replace function public.my_events_today()
returns table (id bigint, name text, start_time time, end_time time, end_offset smallint, service_date date)
language sql stable security definer set search_path = ''
as $$
  with ctx as (
    select (now() at time zone 'Africa/Cairo')::date as d,
           (now() at time zone 'Africa/Cairo')::time as t
  )
  select e.id, e.name, v.start_time, v.end_time, v.end_offset, ctx.d - 1
  from ctx
  cross join public.events e
  cross join lateral public.event_version_on(e.id, ctx.d - 1) v
  where e.is_active and v.id is not null
    and v.end_offset > 0 and ctx.t <= v.end_time
    and public.is_staff() and public.can_scan_event(e.id)
  union all
  select e.id, e.name, v.start_time, v.end_time, v.end_offset, ctx.d
  from ctx
  cross join public.events e
  cross join lateral public.event_version_on(e.id, ctx.d) v
  where e.is_active and v.id is not null
    and public.is_staff() and public.can_scan_event(e.id)
  order by 6, 3;
$$;
revoke execute on function public.my_events_today() from public, anon;
grant execute on function public.my_events_today() to authenticated;

-- 3) تسجيل الحضور: الأول شوف لو فعالية امبارح لسه مفتوحة، وبعدين فعالية النهارده
drop function if exists public.record_scan(text, bigint);
create or replace function public.record_scan(p_card_code text, p_event_id bigint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_kid    public.kids;
  v_ev     public.events;
  v_ver    public.event_versions;
  v_prev   public.scans;
  v_today  date := (now() at time zone 'Africa/Cairo')::date;
  v_now    time := (now() at time zone 'Africa/Cairo')::time;
  v_day    date;
  v_late   int;
  v_pos    int;
  v_points int;
begin
  if not public.is_staff() then
    raise exception 'not allowed';
  end if;
  if not public.can_scan_event(p_event_id) then
    raise exception 'event not allowed for this staff';
  end if;

  select * into v_kid from public.kids where card_code = p_card_code and is_active;
  if not found then
    select * into v_kid from public.kids where short_code = p_card_code and is_active;
  end if;
  if not found then
    return jsonb_build_object('type', 'unknown');
  end if;

  select * into v_ev from public.events where id = p_event_id and is_active;
  if not found then
    raise exception 'event not found';
  end if;

  -- فعالية امبارح اللي لسه مفتوحة (بتخلص بعد نص الليل): الحضور بيتسجل باسم امبارح
  select * into v_ver from public.event_version_on(p_event_id, v_today - 1);
  if v_ver.id is not null and v_ver.end_offset > 0 and v_now <= v_ver.end_time then
    v_day := v_today - 1;
  else
    select * into v_ver from public.event_version_on(p_event_id, v_today);
    if v_ver.id is null then
      return jsonb_build_object('type', 'not_today');
    end if;
    v_day := v_today;

    if v_now < v_ver.start_time then
      return jsonb_build_object('type', 'not_today',
        'reason', 'not_started',
        'start_time', v_ver.start_time);
    end if;

    -- بعد النهاية: بس لو الفعالية بتخلص في نفس اليوم
    if v_ver.end_offset = 0 and v_ver.end_time is not null and v_now > v_ver.end_time then
      return jsonb_build_object('type', 'closed', 'end_time', v_ver.end_time);
    end if;
  end if;

  select * into v_prev from public.scans
    where kid_id = v_kid.id and event_id = p_event_id and service_date = v_day;
  if found then
    return jsonb_build_object('type', 'duplicate', 'kid', v_kid.full_name,
                              'scanned_at', v_prev.scanned_at, 'points', v_prev.points);
  end if;

  v_late := floor(extract(epoch from (
              now() - ((v_day + v_ver.start_time) at time zone 'Africa/Cairo')
            )) / 60)::int;

  select (t->>'position')::int, (t->>'points')::int into v_pos, v_points
  from jsonb_array_elements(v_ver.tiers) t
  where (t->>'up_to_minutes') is null or v_late <= (t->>'up_to_minutes')::int
  order by (t->>'position')::int
  limit 1;

  if v_pos is null then
    raise exception 'no points tier configured for this event';
  end if;

  insert into public.scans (kid_id, event_id, service_date, minutes_late, position, points, scanned_by)
  values (v_kid.id, p_event_id, v_day, v_late, v_pos, v_points, (select auth.uid()));

  return jsonb_build_object('type', 'ok', 'kid', v_kid.full_name,
                            'points', v_points, 'position', v_pos);
end;
$$;
revoke execute on function public.record_scan(text, bigint) from public, anon;
grant execute on function public.record_scan(text, bigint) to authenticated;
