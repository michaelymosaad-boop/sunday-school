-- ============================================================
-- 0021: صور المخدومين للأدمن بس
--
-- قبل كده: أي حد عامل تسجيل دخول (أو حتى بالـ anon key) كان يقدر يشوف
-- صور كل المخدومين من شاشة الترتيب وصفحة الترتيب العامة.
-- دلوقتي: الـ photo_url بيرجع null لغير الأدمن على مستوى الداتابيز.
-- (المخدوم يشوف صورته هو من kid_lookup بكود الكارت بتاعه، ده مش اتغير.)
-- ============================================================

-- 1) لوحة الترتيب: الصورة للأدمن بس
create or replace view public.public_leaderboard as
select
  k.id            as kid_id,
  k.full_name,
  case when public.is_admin() then k.photo_url end as photo_url,
  c.name          as class_name,
  (select coalesce(sum(s.points), 0) from public.scans s where s.kid_id = k.id)
  + (select coalesce(sum(a.points), 0) from public.point_adjustments a where a.kid_id = k.id)
                  as total_points
from public.kids k
join public.classes c on c.id = k.class_id
where k.is_active;

grant select on public.public_leaderboard to anon, authenticated;

-- 2) بيانات المخدوم للخادم/الأدمن: الصورة للأدمن بس
create or replace function public.kid_profile(p_kid_id bigint)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_kid    public.kids;
  v_cls    text;
  v_points int;
  v_rank   int;
  v_total  int;
  v_scans  jsonb;
begin
  if not public.is_staff() then
    raise exception 'not allowed';
  end if;

  select * into v_kid from public.kids where id = p_kid_id and is_active;
  if not found then
    return jsonb_build_object('found', false);
  end if;

  select name into v_cls from public.classes where id = v_kid.class_id;
  select total_points into v_points from public.public_leaderboard where kid_id = v_kid.id;
  v_points := coalesce(v_points, 0);

  select count(*) + 1 into v_rank from public.public_leaderboard where total_points > v_points;
  select count(*) into v_total from public.public_leaderboard;

  select coalesce(jsonb_agg(jsonb_build_object(
           'date', x.service_date, 'event', x.event_name,
           'position', x.position, 'points', x.points)
         order by x.service_date desc, x.scanned_at desc), '[]'::jsonb)
    into v_scans
    from (
      select s.service_date, e.name as event_name, s.position, s.points, s.scanned_at
      from public.scans s
      join public.events e on e.id = s.event_id
      where s.kid_id = v_kid.id
      order by s.service_date desc, s.scanned_at desc
      limit 60
    ) x;

  return jsonb_build_object(
    'found', true,
    'kid_id', v_kid.id,
    'name', v_kid.full_name,
    'class', v_cls,
    'photo', case when public.is_admin() then v_kid.photo_url end,
    'points', v_points,
    'rank', v_rank,
    'total', v_total,
    'scans', v_scans
  );
end;
$$;

revoke execute on function public.kid_profile(bigint) from public, anon;
grant execute on function public.kid_profile(bigint) to authenticated;

-- 3) العمود نفسه: مش بيتقري مباشرة من الجدول (الخدام كانوا بيقروه من kids)
--    لازم نلغي الصلاحية على الجدول كله الأول، وبعدين نرجّع الأعمدة الآمنة بس
revoke select on public.kids from anon, authenticated;
grant select (id, full_name, family_name, card_code, short_code, class_id, is_active, created_at)
  on public.kids to authenticated;

-- 4) الأدمن يجيب الصور عن طريق الدالة دي بس
create or replace function public.admin_kid_photos()
returns table (kid_id bigint, photo_url text)
language sql stable security definer set search_path = ''
as $$
  select k.id, k.photo_url
  from public.kids k
  where public.is_admin() and k.photo_url is not null
$$;

revoke execute on function public.admin_kid_photos() from public, anon;
grant execute on function public.admin_kid_photos() to authenticated;
