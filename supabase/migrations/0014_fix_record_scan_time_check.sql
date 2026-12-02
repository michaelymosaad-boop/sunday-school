-- ============================================================
-- 0014: إصلاح record_scan — منع التسجيل قبل بداية الفعالية
--       المشكلة: لو الفعالية من 9 PM لـ 11 PM والوقت الحالي 12 PM،
--       الكود القديم كان بيشوف 12:00 < 23:00 ويسمح بالتسجيل.
-- ============================================================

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

  select * into v_ver from public.event_version_on(p_event_id, v_today);
  if v_ver.id is null then
    return jsonb_build_object('type', 'not_today');
  end if;

  -- منع التسجيل قبل بداية الفعالية (الإضافة الجديدة)
  if v_now < v_ver.start_time then
    return jsonb_build_object('type', 'not_today',
      'reason', 'not_started',
      'start_time', v_ver.start_time);
  end if;

  -- منع التسجيل بعد نهاية الفعالية
  if v_ver.end_time is not null and v_now > v_ver.end_time then
    return jsonb_build_object('type', 'closed', 'end_time', v_ver.end_time);
  end if;

  select * into v_prev from public.scans
    where kid_id = v_kid.id and event_id = p_event_id and service_date = v_today;
  if found then
    return jsonb_build_object('type', 'duplicate', 'kid', v_kid.full_name,
                              'scanned_at', v_prev.scanned_at, 'points', v_prev.points);
  end if;

  v_late := floor(extract(epoch from (
              now() - ((v_today + v_ver.start_time) at time zone 'Africa/Cairo')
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
  values (v_kid.id, p_event_id, v_today, v_late, v_pos, v_points, (select auth.uid()));

  return jsonb_build_object('type', 'ok', 'kid', v_kid.full_name,
                            'points', v_points, 'position', v_pos);
end;
$$;
