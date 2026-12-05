-- ============================================================
-- 0027: فروق النقط من الملخص + نقل الحضور بين الفعاليات
--
-- 1) فروق النقط (5 أو 10) لمخدوم حضر ومسجلش:
--    - الأدمن: بتتضاف مباشرة
--    - الخادم: حسب صلاحية "تعديل النقط" (adjust):
--        direct  → بتتضاف مباشرة
--        approve → بتتبعت طلب، والأدمن يوافق من الطلبات
--        none    → مش مسموحة
--
-- 2) نقل الحضور لفعالية تانية في نفس اليوم:
--    - الأدمن: أي حضور
--    - الخادم: الحضور اللي هو سجّله بس
--    - النقط والترتيب بيتحسبوا من جديد على الفعالية الجديدة بنفس وقت التسجيل الأصلي
-- ============================================================

-- 1) التنفيذ الداخلي للفروق (من غير فحص صلاحيات — بيتنادى من الدالة اللي تحت أو من الموافقة)
create or replace function public._grant_missed_points(
  p_event_id bigint,
  p_date     date,
  p_kid_ids  bigint[],
  p_points   int
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kid     bigint;
  v_name    text;
  v_granted int := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  if p_points not in (5, 10) then
    raise exception 'النقط لازم تكون 5 أو 10';
  end if;
  if p_date is null or p_date > (now() at time zone 'Africa/Cairo')::date then
    raise exception 'التاريخ مش صح';
  end if;
  if not exists (select 1 from public.events where id = p_event_id) then
    raise exception 'الفعالية مش موجودة';
  end if;

  foreach v_kid in array coalesce(p_kid_ids, '{}') loop
    select k.full_name into v_name from public.kids k where k.id = v_kid;
    if not found then
      continue;
    end if;

    if exists (
      select 1 from public.scans s
      where s.kid_id = v_kid and s.event_id = p_event_id and s.service_date = p_date
    ) then
      v_skipped := v_skipped || jsonb_build_array(v_name || ' (سجّل حضور)');
      continue;
    end if;

    begin
      insert into public.point_adjustments
        (kid_id, points, reason, created_by, event_id, service_date, kind)
      values
        (v_kid, p_points, 'فرق عدم تسجيل', (select auth.uid()), p_event_id, p_date, 'missed_registration');
      v_granted := v_granted + 1;
    exception when unique_violation then
      v_skipped := v_skipped || jsonb_build_array(v_name || ' (اتضاف قبل كده)');
    end;
  end loop;

  return jsonb_build_object('granted', v_granted, 'skipped', v_skipped);
end;
$$;

revoke execute on function public._grant_missed_points(bigint, date, bigint[], int) from public, anon, authenticated;

-- 2) الدالة اللي الواجهة بتناديها (أدمن أو خادم بصلاحية)
create or replace function public.grant_missed_points(
  p_event_id bigint,
  p_date     date,
  p_kid_ids  bigint[],
  p_points   int
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_perm text := coalesce(public.my_permission('adjust'), 'none');
begin
  if v_perm = 'direct' then
    return public._grant_missed_points(p_event_id, p_date, p_kid_ids, p_points)
           || jsonb_build_object('type', 'granted');
  elsif v_perm = 'approve' then
    -- نفس القيم اللي هتتحقق منها عند الموافقة
    if p_points not in (5, 10) then
      raise exception 'النقط لازم تكون 5 أو 10';
    end if;
    insert into public.requests (kind, payload, requested_by)
    values (
      'adjust_points',
      jsonb_build_object(
        'event_id', p_event_id,
        'service_date', p_date,
        'kid_ids', to_jsonb(coalesce(p_kid_ids, '{}')),
        'points', p_points
      ),
      (select auth.uid())
    );
    return jsonb_build_object('type', 'pending');
  end if;

  raise exception 'مش مسموحلك تضيف فروق نقط';
end;
$$;

revoke execute on function public.grant_missed_points(bigint, date, bigint[], int) from public, anon;
grant  execute on function public.grant_missed_points(bigint, date, bigint[], int) to authenticated;

-- 3) الموافقة/الرفض على الطلبات (نسخة 0020 + فروق النقط)
create or replace function public.decide_request(p_id bigint, p_approve boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_req    public.requests;
  v_kid_id bigint;
  v_ids    bigint[];
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;

  select * into v_req from public.requests
    where id = p_id and status = 'pending'
    for update;
  if not found then
    raise exception 'الطلب ده اتعالج قبل كده';
  end if;

  if p_approve and v_req.kind = 'add_kid' then
    if exists (
      select 1 from public.kids
      where class_id = (v_req.payload->>'class_id')::bigint
        and full_name = v_req.payload->>'full_name'
    ) then
      raise exception 'الاسم ده موجود قبل كده في الفصل';
    end if;
    insert into public.kids (full_name, family_name, class_id)
    values (
      v_req.payload->>'full_name',
      v_req.payload->>'family_name',
      (v_req.payload->>'class_id')::bigint
    )
    returning id into v_kid_id;

  elsif p_approve and v_req.kind = 'edit_kid' then
    perform public._kid_edit(
      (v_req.payload->>'kid_id')::bigint,
      v_req.payload->>'full_name',
      v_req.payload->>'family_name',
      nullif(v_req.payload->>'class_id', '')::bigint,
      v_req.payload->>'phone',
      v_req.payload->>'birth',
      'direct'
    );

  elsif p_approve and v_req.kind = 'adjust_points' then
    select array_agg(x::bigint) into v_ids
    from jsonb_array_elements_text(v_req.payload->'kid_ids') x;

    perform public._grant_missed_points(
      (v_req.payload->>'event_id')::bigint,
      (v_req.payload->>'service_date')::date,
      coalesce(v_ids, '{}'),
      (v_req.payload->>'points')::int
    );
  end if;

  update public.requests
    set status = case when p_approve then 'approved' else 'rejected' end,
        decided_by = (select auth.uid()),
        decided_at = now()
    where id = p_id;

  return jsonb_build_object('type', 'ok', 'kid_id', v_kid_id);
end;
$$;

revoke execute on function public.decide_request(bigint, boolean) from public, anon;
grant  execute on function public.decide_request(bigint, boolean) to authenticated;

-- 4) نقل الحضور لفعالية تانية في نفس اليوم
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
