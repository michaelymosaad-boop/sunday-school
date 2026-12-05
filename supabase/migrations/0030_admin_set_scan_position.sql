-- ============================================================
-- 0030: الأدمن يغيّر ترتيب حضور مسجّل (مثلاً من متأخر لـ في الموعد)
--   - النقط بتتحسب من الترتيب الجديد بالنسخة السارية لليوم ده
--   - الحضور بيتعلّم إنه يدوي (manual_position) عشان إعادة الحساب ما تغيّرهوش
-- ============================================================

create or replace function public.admin_set_scan_position(p_scan_id bigint, p_position int)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  s        public.scans;
  v_ver    public.event_versions;
  v_points int;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  if p_position not in (1, 2, 3) then
    raise exception 'الترتيب لازم يكون 1 أو 2 أو 3';
  end if;

  select * into s from public.scans where id = p_scan_id;
  if not found then
    raise exception 'الحضور ده مش موجود';
  end if;

  select * into v_ver from public.event_version_on(s.event_id, s.service_date);
  if v_ver.id is null then
    raise exception 'الفعالية مش معمولة في اليوم ده';
  end if;

  select (t->>'points')::int into v_points
  from jsonb_array_elements(v_ver.tiers) t
  where (t->>'position')::int = p_position
  limit 1;
  if v_points is null then
    raise exception 'الترتيب ده مش معرّف للفعالية دي';
  end if;

  update public.scans
  set position = p_position, points = v_points, manual_position = true
  where id = p_scan_id;

  perform public.check_and_award_badges(s.kid_id);

  return jsonb_build_object('type', 'ok', 'position', p_position, 'points', v_points);
end;
$$;

revoke execute on function public.admin_set_scan_position(bigint, int) from public, anon;
grant  execute on function public.admin_set_scan_position(bigint, int) to authenticated;
