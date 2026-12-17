-- تسجيل الحضور بعد انتهاء الفعالية + الموافقات:
--   الأدمن الأساسي: كل حاجة من غير صلاحية.
--   خادم الأدمن (صلاحية admin = direct): زي الأدمن في التسجيل المتأخر والموافقات.
--   تسجيل حضور بعد انتهاء الفعالية (past_scan): مباشر أو بموافقة الأدمن (حسب القيمة).
--   تعديل الحضور (attendance_edit) مش بيدي التسجيل بعد الفعالية؛ ده وقت الفعالية (شغل منفصل).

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
  if not (public.is_admin() or coalesce(public.my_permission('admin'), 'none') = 'direct') then
    raise exception 'مش مسموحلك تسجل حضور بعد انتهاء الفعالية';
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

  if (v_prof.role = 'admin' or coalesce(v_prof.permissions->>'admin','none') = 'direct') then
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
  -- الأدمن الأساسي، أو خادم الأدمن (صلاحية admin = direct)
  if not (public.is_admin() or coalesce(public.my_permission('admin'), 'none') = 'direct') then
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
