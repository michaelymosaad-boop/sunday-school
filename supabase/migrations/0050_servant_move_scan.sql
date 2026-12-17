-- نقل الحضور: الخادم اللي معاه صلاحية "تعديل النقط" (adjust) بيقدر ينقل أي حضور زي الأدمن
-- (قبل كده كان بينقل الحضور اللي سجله هو بس)
create or replace function public.move_scan(p_scan_id bigint, p_event_id bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  s        public.scans;
  v_ver    public.event_versions;
  v_late   int;
  v_pos    int;
  v_points int;
begin
  if not public.is_staff() then
    raise exception 'not allowed';
  end if;

  select * into s from public.scans where id = p_scan_id;
  if not found then
    raise exception 'الحضور ده مش موجود';
  end if;

  -- الأدمن، أو اللي معاه صلاحية تعديل النقط (adjust) زي الأدمن في النقل
  if not public.is_admin() and coalesce(public.my_permission('adjust'), 'none') not in ('direct','approve') then
    if s.scanned_by is distinct from (select auth.uid()) then
      raise exception 'تقدر تنقل الحضور اللي سجلته إنت بس';
    end if;
    if not public.can_scan_event(p_event_id) then
      raise exception 'مش مسموحلك بالفعالية دي';
    end if;
  end if;

  if p_event_id = s.event_id then
    raise exception 'الحضور ده already في الفعالية دي';
  end if;
  if not exists (select 1 from public.events where id = p_event_id and is_active) then
    raise exception 'الفعالية مش موجودة';
  end if;
  if exists (
    select 1 from public.scans
    where kid_id = s.kid_id and event_id = p_event_id and service_date = s.service_date
  ) then
    raise exception 'المخدوم متسجل في الفعالية دي قبل كده';
  end if;

  select * into v_ver from public.event_version_on(p_event_id, s.service_date);
  if v_ver.id is null then
    raise exception 'الفعالية دي مش معمولة في اليوم ده';
  end if;

  -- نفس وقت التسجيل الأصلي، بس على مواعيد الفعالية الجديدة
  v_late := floor(extract(epoch from (
              s.scanned_at - ((s.service_date + v_ver.start_time) at time zone 'Africa/Cairo')
            )) / 60)::int;

  select (t->>'position')::int, (t->>'points')::int into v_pos, v_points
  from jsonb_array_elements(v_ver.tiers) t
  where (t->>'up_to_minutes') is null or v_late <= (t->>'up_to_minutes')::int
  order by (t->>'position')::int
  limit 1;

  if v_pos is null then
    raise exception 'مفيش نقط معرّفة للفعالية دي';
  end if;

  update public.scans
  set event_id = p_event_id, minutes_late = v_late, position = v_pos, points = v_points
  where id = p_scan_id;

  -- الجلسة الجديدة تدخل الفترة المفتوحة زي أي تسجيل جديد
  insert into public.period_sessions (event_id, service_date, period_id)
  select p_event_id, s.service_date, pp.id
  from public.point_periods pp
  where pp.ends_on is null
  on conflict (event_id, service_date) do nothing;

  perform public.check_and_award_badges(s.kid_id);

  return jsonb_build_object('type', 'ok', 'position', v_pos, 'points', v_points);
end;
$$;
