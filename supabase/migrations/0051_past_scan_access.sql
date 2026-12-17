-- تسجيل الحضور بعد انتهاء الفعالية (record_scan_past / staff_record_past):
--   الأدمن: دايماً.
--   الخادم: لو معاه صلاحية "أدمن" (admin = direct)، أو "تعديل الحضور" (بيسجل مباشرة زي الأدمن)،
--   أو "تسجيل حضور بعد انتهاء الفعالية" (past_scan) حسب قيمتها (مباشرة / بموافقة الأدمن).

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
  -- صاحب صلاحية تعديل الحضور بيسجل مباشرة زي الأدمن
  if coalesce(v_prof.permissions->>'attendance_edit', 'none') in ('direct', 'approve') then
    v_value := 'direct';
  end if;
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
