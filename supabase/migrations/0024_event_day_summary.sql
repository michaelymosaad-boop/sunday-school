-- ============================================================
-- 0024: ملخص اليوم للفعالية (نقط الفروق مع الحضور في صف واحد) + نقل الحضور بين الفعاليات
--
-- صف لكل مخدوم عنده حضور أو فروق في الفعالية واليوم ده:
--   scan_id      → id الحضور (null لو الفروق لوحدها، ومفيش زرار رجّع)
--   scan_points  → نقط الحضور
--   bonus_points → نقط الفروق (5 أو 10)
--   total_points → المجموع اللي بيظهر في الصف
--
-- بتشتغل للـ staff بس (الخادم والأدمن) عن طريق is_staff() + RLS
-- ============================================================

create or replace function public.event_day_summary(p_event_id bigint, p_date date)
returns table (
  scan_id      bigint,
  kid_id       bigint,
  full_name    text,
  class_id     bigint,
  scanned_by   uuid,
  scanned_at   timestamptz,
  "position"   smallint,
  scan_points  int,
  bonus_points int,
  total_points int
)
language sql stable security definer set search_path = ''
as $$
  select
    s.id,
    k.id,
    k.full_name,
    k.class_id,
    s.scanned_by,
    coalesce(s.scanned_at, a.created_at),
    s.position,
    coalesce(s.points, 0),
    coalesce(a.points, 0),
    coalesce(s.points, 0) + coalesce(a.points, 0)
  from public.kids k
  left join public.scans s
    on s.kid_id = k.id and s.event_id = p_event_id and s.service_date = p_date
  left join public.point_adjustments a
    on a.kid_id = k.id and a.event_id = p_event_id
   and a.service_date = p_date and a.kind = 'missed_registration'
  where public.is_staff()
    and (s.id is not null or a.id is not null)
  order by coalesce(s.scanned_at, a.created_at) desc
$$;

revoke execute on function public.event_day_summary(bigint, date) from public, anon;
grant  execute on function public.event_day_summary(bigint, date) to authenticated;

-- ============================================================
-- نقل الحضور لفعالية تانية في نفس اليوم
--   - الأدمن: أي حضور
--   - الخادم: الحضور اللي هو سجّله بس
--   - النقط والترتيب بيتحسبوا من جديد على الفعالية الجديدة بنفس وقت التسجيل الأصلي
-- ============================================================

-- دالة النقل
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

  if not public.is_admin() then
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

revoke execute on function public.move_scan(bigint, bigint) from public, anon;
grant  execute on function public.move_scan(bigint, bigint) to authenticated;
