-- ============================================================
-- 0023: نقط فرق عدم التسجيل تتجمع مع حضور نفس الفعالية في نفس اليوم
--   مثال: حضور 5 + فرق 10  →  صف واحد: 15 نقطة
--   ولو مفيش حضور، الصف بيظهر بالنقط بس (position = null)
--
-- بيتعدل: kid_lookup (صفحة المخدوم بالكارت) و kid_profile (شاشة الخادم/الأدمن)
-- الاتنين بياخدوا السجل من دالة واحدة: kid_points_rows
-- ============================================================

create or replace function public.kid_points_rows(p_kid_id bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with raw as (
    select s.service_date as d, s.event_id as eid, e.name as ename,
           s.position as pos, s.points as pts, s.scanned_at as at
    from public.scans s
    join public.events e on e.id = s.event_id
    where s.kid_id = p_kid_id
    union all
    select a.service_date, a.event_id, e.name,
           null::smallint, a.points, a.created_at
    from public.point_adjustments a
    join public.events e on e.id = a.event_id
    where a.kid_id = p_kid_id and a.kind = 'missed_registration'
  ),
  grouped as (
    select d, eid, ename, min(pos) as pos, sum(pts) as pts, max(at) as at
    from raw
    group by d, eid, ename
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'date', g.d, 'event', g.ename, 'position', g.pos, 'points', g.pts)
         order by g.d desc, g.at desc), '[]'::jsonb)
  from (
    select * from grouped
    order by d desc, at desc
    limit 60
  ) g
$$;

revoke execute on function public.kid_points_rows(bigint) from public, anon, authenticated;

-- ---------- kid_lookup (صفحة المخدوم بالكارت) ----------
create or replace function public.kid_lookup(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_kid       public.kids;
  v_cls       text;
  v_points    int;
  v_rank      int;
  v_total     int;
  v_scans     jsonb;
  v_device_id text;
begin
  if p_code is null or char_length(trim(p_code)) < 4 then
    return jsonb_build_object('found', false);
  end if;

  select * into v_kid from public.kids
    where (card_code = trim(p_code) or short_code = upper(trim(p_code))) and is_active;
  if not found then
    return jsonb_build_object('found', false);
  end if;

  select name into v_cls from public.classes where id = v_kid.class_id;
  select total_points into v_points from public.public_leaderboard where kid_id = v_kid.id;
  v_points := coalesce(v_points, 0);

  select count(*) + 1 into v_rank from public.public_leaderboard where total_points > v_points;
  select count(*) into v_total from public.public_leaderboard;

  v_scans := public.kid_points_rows(v_kid.id);

  select device_id into v_device_id
  from public.device_identities
  where kid_id = v_kid.id
  limit 1;

  return jsonb_build_object(
    'found',      true,
    'kid_id',     v_kid.id,
    'name',       v_kid.full_name,
    'class',      v_cls,
    'photo',      v_kid.photo_url,
    'points',     v_points,
    'rank',       v_rank,
    'total',      v_total,
    'scans',      v_scans,
    'device_id',  v_device_id
  );
end;
$$;

-- ---------- kid_profile (الخادم/الأدمن) ----------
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

  v_scans := public.kid_points_rows(v_kid.id);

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

revoke execute on function public.kid_lookup(text) from public;
grant  execute on function public.kid_lookup(text) to anon, authenticated;

revoke execute on function public.kid_profile(bigint) from public, anon;
grant  execute on function public.kid_profile(bigint) to authenticated;
