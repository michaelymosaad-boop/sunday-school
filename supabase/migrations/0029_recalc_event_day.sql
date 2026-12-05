-- ============================================================
-- 0029: إعادة حساب نقط يوم فعالية بالنسخة السارية لليوم ده (الأدمن بس)
--
-- المشكلة: النقط بتتخزن وقت التسجيل، فتعديل الفعالية بعد كده مش بيغيّر الحضور اللي اتسجل قبل كده.
-- الحل:
--   - عمود manual_position: حضور الأيام اللي فاتت (الأدمن اختار ترتيبه) ماينفعش يتغيّر
--   - recalc_event_day: بتعيد حساب المركز والنقط لحضور يوم معين بوقت التسجيل الأصلي
-- ============================================================

-- 1) علامة الترتيب اليدوي
alter table public.scans add column if not exists manual_position boolean not null default false;

-- الحضور اللي اتسجل ليوم فات (تاريخ التسجيل أكبر من تاريخ الخدمة) هو حضور يدوي
update public.scans
set manual_position = true
where (scanned_at at time zone 'Africa/Cairo')::date > service_date;

-- 2) تسجيل ليوم فات بيعلّم الحضور إنه يدوي (نفس منطق 0028 + العلامة)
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

  insert into public.scans (kid_id, event_id, service_date, minutes_late, position, points, scanned_by, manual_position)
  values (v_kid.id, p_event_id, p_date, 0, p_position, v_points, (select auth.uid()), true);

  return jsonb_build_object('type', 'ok', 'kid', v_kid.full_name,
                            'points', v_points, 'position', p_position);
end;
$$;

revoke execute on function public.record_scan_past(text, bigint, date, int) from public, anon;
grant  execute on function public.record_scan_past(text, bigint, date, int) to authenticated;

-- 3) إعادة الحساب ليوم فعالية (الأدمن بس)
create or replace function public.recalc_event_day(p_event_id bigint, p_date date)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_ver   public.event_versions;
  s       record;
  k       record;
  v_late  int;
  v_pos   int;
  v_pts   int;
  v_n     int := 0;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;

  select * into v_ver from public.event_version_on(p_event_id, p_date);
  if v_ver.id is null then
    raise exception 'الفعالية مش معمولة في اليوم ده';
  end if;

  for s in
    select * from public.scans
    where event_id = p_event_id and service_date = p_date and not manual_position
  loop
    -- نفس وقت التسجيل الأصلي، على مواعيد النسخة السارية لليوم ده
    v_late := floor(extract(epoch from (
                s.scanned_at - ((s.service_date + v_ver.start_time) at time zone 'Africa/Cairo')
              )) / 60)::int;

    select (t->>'position')::int, (t->>'points')::int into v_pos, v_pts
    from jsonb_array_elements(v_ver.tiers) t
    where (t->>'up_to_minutes') is null or v_late <= (t->>'up_to_minutes')::int
    order by (t->>'position')::int
    limit 1;

    if v_pos is null then
      raise exception 'مفيش نقط معرّفة للفعالية دي';
    end if;

    update public.scans
    set minutes_late = v_late, position = v_pos, points = v_pts
    where id = s.id
      and (minutes_late, position, points) is distinct from (v_late, v_pos, v_pts);
    if found then
      v_n := v_n + 1;
    end if;
  end loop;

  -- الشارات بتتحسب تاني للمخدومين اللي اتأثروا
  for k in
    select distinct kid_id from public.scans
    where event_id = p_event_id and service_date = p_date
  loop
    perform public.check_and_award_badges(k.kid_id);
  end loop;

  return jsonb_build_object('type', 'ok', 'updated', v_n);
end;
$$;

revoke execute on function public.recalc_event_day(bigint, date) from public, anon;
grant  execute on function public.recalc_event_day(bigint, date) to authenticated;
