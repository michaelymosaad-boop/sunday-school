-- 0043: تسجيل حضور بعد ما الفعالية تخلص (لليوم نفسه) + صلاحية past_scan للخدام
-- الأدمن: يقدر يسجل ليوم فات أو لفعالية النهارده بعد ما تخلص
-- الخادم: بصلاحية past_scan (مباشرة أو بموافقة الأدمن)

-- 0) الطلبات: نوع جديد
alter table public.requests drop constraint if exists requests_kind_check;
alter table public.requests add constraint requests_kind_check
  check (kind in ('adjust_points','add_kid','edit_event','identity_fix','edit_kid','event_change','past_scan'));

-- 1) الحفظ الفعلي (داخلي، من غير فحص صلاحية)
create or replace function public._insert_past_scan(
  p_kid_id   bigint,
  p_event_id bigint,
  p_date     date,
  p_position int,
  p_by       uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_ver    public.event_versions;
  v_points int;
  v_name   text;
begin
  if p_date is null or p_date > (now() at time zone 'Africa/Cairo')::date then
    raise exception 'مينفعش تسجيل حضور ليوم لسه ما جاش';
  end if;
  if p_position not in (1, 2, 3) then
    raise exception 'الترتيب لازم يكون 1 أو 2 أو 3';
  end if;

  select * into v_ver from public.event_version_on(p_event_id, p_date);
  if v_ver.id is null then
    raise exception 'الفعالية مش معمولة في اليوم ده';
  end if;

  select full_name into v_name from public.kids where id = p_kid_id;

  if exists (
    select 1 from public.scans
    where kid_id = p_kid_id and event_id = p_event_id and service_date = p_date
  ) then
    return jsonb_build_object('type', 'duplicate', 'kid', v_name);
  end if;

  select (t->>'points')::int into v_points
  from jsonb_array_elements(v_ver.tiers) t
  where (t->>'position')::int = p_position
  limit 1;
  if v_points is null then
    raise exception 'الترتيب ده مش معرّف للفعالية دي';
  end if;

  insert into public.scans (kid_id, event_id, service_date, minutes_late, position, points, scanned_by, manual_position)
  values (p_kid_id, p_event_id, p_date, 0, p_position, v_points, p_by, true);

  return jsonb_build_object('type', 'ok', 'kid', v_name, 'points', v_points, 'position', p_position);
end;
$$;
revoke execute on function public._insert_past_scan(bigint, bigint, date, int, uuid) from public, anon, authenticated;

-- 2) الأدمن: نفس الدالة القديمة، بس بتقبل النهارده كمان (بترفض المستقبل بس)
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
  v_kid public.kids;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;

  select * into v_kid from public.kids where card_code = p_card_code and is_active;
  if not found then
    select * into v_kid from public.kids where short_code = p_card_code and is_active;
  end if;
  if not found then
    return jsonb_build_object('type', 'unknown');
  end if;

  return public._insert_past_scan(v_kid.id, p_event_id, p_date, p_position, (select auth.uid()));
end;
$$;
revoke execute on function public.record_scan_past(text, bigint, date, int) from public, anon;
grant  execute on function public.record_scan_past(text, bigint, date, int) to authenticated;

-- 3) الخادم (وكمان الأدمن): تسجيل بعد الفعالية حسب صلاحية past_scan
create or replace function public.staff_record_past(
  p_card_code text,
  p_event_id  bigint,
  p_date      date,
  p_position  int
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_prof    public.profiles;
  v_kid     public.kids;
  v_value   text;
  v_event   text;
  v_req_id  bigint;
begin
  select * into v_prof from public.profiles
    where id = (select auth.uid()) and is_active;
  if not found then
    raise exception 'لازم تسجل دخول';
  end if;

  if v_prof.role = 'admin' then
    return public.record_scan_past(p_card_code, p_event_id, p_date, p_position);
  end if;

  if v_prof.role <> 'servant' then
    raise exception 'مش مسموحلك تسجل حضور';
  end if;

  v_value := coalesce(v_prof.permissions->>'past_scan', 'none');
  if v_value not in ('direct', 'approve') then
    raise exception 'مش مسموحلك تسجل حضور بعد انتهاء الفعالية';
  end if;

  if p_date is null or p_date > (now() at time zone 'Africa/Cairo')::date then
    raise exception 'مينفعش تسجيل حضور ليوم لسه ما جاش';
  end if;

  select * into v_kid from public.kids where card_code = p_card_code and is_active;
  if not found then
    select * into v_kid from public.kids where short_code = p_card_code and is_active;
  end if;
  if not found then
    return jsonb_build_object('type', 'unknown');
  end if;

  if v_value = 'direct' then
    return public._insert_past_scan(v_kid.id, p_event_id, p_date, p_position, (select auth.uid()));
  end if;

  -- approve: نتأكد من التكرار ونسجل الطلب، والأدمن يوافق بعدين
  if exists (
    select 1 from public.scans
    where kid_id = v_kid.id and event_id = p_event_id and service_date = p_date
  ) then
    return jsonb_build_object('type', 'duplicate', 'kid', v_kid.full_name);
  end if;

  select name into v_event from public.events where id = p_event_id;

  insert into public.requests (kind, payload, requested_by)
  values (
    'past_scan',
    jsonb_build_object(
      'kid_id', v_kid.id,
      'kid_name', v_kid.full_name,
      'event_id', p_event_id,
      'event_name', v_event,
      'service_date', p_date,
      'position', p_position
    ),
    (select auth.uid())
  )
  returning id into v_req_id;

  return jsonb_build_object('type', 'pending', 'request_id', v_req_id, 'kid', v_kid.full_name);
end;
$$;
revoke execute on function public.staff_record_past(text, bigint, date, int) from public, anon;
grant  execute on function public.staff_record_past(text, bigint, date, int) to authenticated;

-- 4) الأدمن لما يوافق على طلب past_scan، الحضور بيتسجل بالترتيب اللي الخادم اختاره
create or replace function public.decide_request(p_id bigint, p_approve boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_req    public.requests;
  v_kid_id bigint;
  v_ids    bigint[];
  v_res    jsonb;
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

  elsif p_approve and v_req.kind = 'event_change' then
    perform public._apply_event_change(
      v_req.payload->>'action',
      nullif(v_req.payload->>'event_id', '')::bigint,
      v_req.payload->'data'
    );

  elsif p_approve and v_req.kind = 'past_scan' then
    v_res := public._insert_past_scan(
      (v_req.payload->>'kid_id')::bigint,
      (v_req.payload->>'event_id')::bigint,
      (v_req.payload->>'service_date')::date,
      (v_req.payload->>'position')::int,
      v_req.requested_by
    );
    if v_res->>'type' <> 'ok' then
      raise exception 'الحضور ده اتسجل قبل كده';
    end if;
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
