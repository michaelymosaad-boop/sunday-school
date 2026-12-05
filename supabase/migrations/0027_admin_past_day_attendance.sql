-- ============================================================
-- 0028: الأدمن يسجّل حضور لفعالية في يوم فات (أي فعالية، أي موعد مجدول)
--
-- 1) event_past_dates(event, days): المواعيد المجدولة للفعالية في آخر N يوم (الأدمن بس)
-- 2) record_scan_past(card, event, date, position): تسجيل حضور ليوم فات
--    - الأدمن بيختار الترتيب بنفسه (1 في الموعد، 2 متأخر شوية، 3 متأخر)
--    - النقط بتتحسب من الترتيب ده حسب نقط الفعالية في اليوم ده
--    - ماينفعش نسجل مرتين لنفس المخدوم في نفس الفعالية واليوم
-- الخادم مش متأثر: record_scan بتفضل لليوم الحالي بس
-- ============================================================

-- 1) المواعيد السابقة للفعالية (الأدمن بس)
create or replace function public.event_past_dates(p_event_id bigint, p_days int default 120)
returns table (service_date date)
language sql stable security definer set search_path = ''
as $$
  select distinct sed.event_day
  from generate_series(
         date_trunc('month', ((now() at time zone 'Africa/Cairo')::date - p_days)::timestamp),
         date_trunc('month', (now() at time zone 'Africa/Cairo')::timestamp),
         interval '1 month') gs
  cross join lateral public.scheduled_event_days(gs::date) sed
  where public.is_admin()
    and sed.event_id = p_event_id
    and sed.event_day < (now() at time zone 'Africa/Cairo')::date
    and sed.event_day >= (now() at time zone 'Africa/Cairo')::date - p_days
  order by sed.event_day desc
$$;

revoke execute on function public.event_past_dates(bigint, int) from public, anon;
grant  execute on function public.event_past_dates(bigint, int) to authenticated;

-- 2) تسجيل حضور ليوم فات (الأدمن بس)
create or replace function public.record_scan_past(
  p_card_code text,
  p_event_id  bigint,
  p_date      date,
  p_position  int
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kid    public.kids;
  v_ver    public.event_versions;
  v_prev   public.scans;
  v_today  date := (now() at time zone 'Africa/Cairo')::date;
  v_points int;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  if p_date is null or p_date >= v_today then
    raise exception 'الدالة دي لأيام فاتت بس';
  end if;
  if p_position not in (1, 2, 3) then
    raise exception 'الترتيب لازم يكون 1 أو 2 أو 3';
  end if;

  select * into v_ver from public.event_version_on(p_event_id, p_date);
  if v_ver.id is null then
    raise exception 'الفعالية مش معمولة في اليوم ده';
  end if;

  select * into v_kid from public.kids where card_code = p_card_code and is_active;
  if not found then
    select * into v_kid from public.kids where short_code = p_card_code and is_active;
  end if;
  if not found then
    return jsonb_build_object('type', 'unknown');
  end if;

  select * into v_prev from public.scans
  where kid_id = v_kid.id and event_id = p_event_id and service_date = p_date;
  if found then
    return jsonb_build_object('type', 'duplicate', 'kid', v_kid.full_name,
                              'scanned_at', v_prev.scanned_at, 'points', v_prev.points);
  end if;

  select (t->>'points')::int into v_points
  from jsonb_array_elements(v_ver.tiers) t
  where (t->>'position')::int = p_position
  limit 1;

  if v_points is null then
    raise exception 'الترتيب ده مش معرّف للفعالية دي';
  end if;

  insert into public.scans (kid_id, event_id, service_date, minutes_late, position, points, scanned_by)
  values (v_kid.id, p_event_id, p_date, 0, p_position, v_points, (select auth.uid()));

  return jsonb_build_object('type', 'ok', 'kid', v_kid.full_name,
                            'points', v_points, 'position', p_position);
end;
$$;

revoke execute on function public.record_scan_past(text, bigint, date, int) from public, anon;
grant  execute on function public.record_scan_past(text, bigint, date, int) to authenticated;
