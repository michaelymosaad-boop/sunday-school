-- ============================================================
-- 0024: ملخص اليوم للفعالية بيعرض نقط الفروق مع الحضور في صف واحد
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
  position     smallint,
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
