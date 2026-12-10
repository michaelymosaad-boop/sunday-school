-- ============================================================
-- 0040: الخادم يعدّل الفعاليات حسب صلاحيته (edit_event + event_actions)
--   - direct: التغيير يتطبق على طول
--   - approve: التغيير يتسجل في الطلبات (requests) وينتظر موافقة الأدمن
--   - event_actions: ['add','edit','delete'] (لو مش موجودة = الكل، زي الأدمن)
-- الأدمن بيعدّل زي الأول من غير أي قيود.
-- شغّل الملف ده كله مرة واحدة في SQL Editor (بعد 0039)
-- ============================================================

-- 1) نوع الطلب الجديد
alter table public.requests drop constraint if exists requests_kind_check;
alter table public.requests add constraint requests_kind_check
  check (kind in ('adjust_points','add_kid','edit_event','identity_fix','edit_kid','event_change'));

-- 2) التطبيق الفعلي لتغيير الفعالية (بيتنادى من داخل الدوال بعد التحقق، مش من الواجهة مباشرة)
create or replace function public._apply_event_change(p_action text, p_event_id bigint, p_data jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id       bigint := p_event_id;
  v_from     date := coalesce(nullif(p_data->>'effective_from', '')::date, (now() at time zone 'Africa/Cairo')::date);
  v_weekdays smallint[] := '{}';
  v_dates    date[] := '{}';
begin
  if p_action = 'delete' then
    delete from public.events where id = p_event_id;
    if not found then raise exception 'الفعالية مش موجودة'; end if;
    return p_event_id;
  end if;

  if p_data->>'kind' = 'weekly' then
    select coalesce(array_agg(x::smallint), '{}') into v_weekdays
      from jsonb_array_elements_text(coalesce(p_data->'weekdays', '[]'::jsonb)) x;
  else
    select coalesce(array_agg(x::date), '{}') into v_dates
      from jsonb_array_elements_text(coalesce(p_data->'dates', '[]'::jsonb)) x;
  end if;

  if p_action = 'add' then
    insert into public.events (name, start_time, end_time, is_active)
    values (
      p_data->>'name',
      (p_data->>'start_time')::time,
      nullif(p_data->>'end_time', '')::time,
      true
    )
    returning id into v_id;
  elsif p_action = 'edit' then
    if not exists (select 1 from public.events where id = p_event_id) then
      raise exception 'الفعالية مش موجودة';
    end if;
    update public.events
      set name = coalesce(nullif(p_data->>'name', ''), name),
          is_active = coalesce((p_data->>'is_active')::boolean, is_active)
      where id = p_event_id;
  else
    raise exception 'إجراء مش معروف';
  end if;

  insert into public.event_versions (event_id, effective_from, kind, weekdays, dates, start_time, end_time, tiers)
  values (
    v_id,
    v_from,
    p_data->>'kind',
    v_weekdays,
    v_dates,
    (p_data->>'start_time')::time,
    nullif(p_data->>'end_time', '')::time,
    coalesce(p_data->'tiers', '[]'::jsonb)
  )
  on conflict (event_id, effective_from) do update
    set kind = excluded.kind,
        weekdays = excluded.weekdays,
        dates = excluded.dates,
        start_time = excluded.start_time,
        end_time = excluded.end_time,
        tiers = excluded.tiers;

  return v_id;
end;
$$;
revoke execute on function public._apply_event_change(text, bigint, jsonb) from public, anon, authenticated;

-- 3) الواجهة بتنادي عليها: بتتحقق من الصلاحية والإجراء، وبعدين تطبق أو تسجل طلب
create or replace function public.staff_event_change(p_action text, p_event_id bigint, p_data jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_prof    public.profiles;
  v_value   text;
  v_actions jsonb;
  v_req_id  bigint;
  v_id      bigint;
begin
  select * into v_prof from public.profiles
    where id = (select auth.uid()) and is_active;
  if not found then
    raise exception 'لازم تسجل دخول';
  end if;

  -- الأدمن ليه كل حاجة
  if v_prof.role = 'admin' then
    v_id := public._apply_event_change(p_action, p_event_id, p_data);
    return jsonb_build_object('type', 'ok', 'event_id', v_id);
  end if;

  if v_prof.role <> 'servant' then
    raise exception 'مش مسموحلك تعدّل الفعاليات';
  end if;

  v_value := coalesce(v_prof.permissions->>'edit_event', 'none');
  if v_value not in ('direct', 'approve') then
    raise exception 'مش مسموحلك تعدّل الفعاليات';
  end if;

  v_actions := coalesce(v_prof.permissions->'event_actions', '["add","edit","delete"]'::jsonb);
  if not (v_actions ? p_action) then
    raise exception 'الإجراء ده مش مسموحلك';
  end if;

  if v_value = 'direct' then
    v_id := public._apply_event_change(p_action, p_event_id, p_data);
    return jsonb_build_object('type', 'ok', 'event_id', v_id);
  end if;

  -- approve: الطلب بيتسجل وبيستنى الأدمن
  insert into public.requests (kind, payload, requested_by)
  values (
    'event_change',
    jsonb_build_object('action', p_action, 'event_id', p_event_id, 'data', p_data),
    (select auth.uid())
  )
  returning id into v_req_id;
  return jsonb_build_object('type', 'pending', 'request_id', v_req_id);
end;
$$;
revoke execute on function public.staff_event_change(text, bigint, jsonb) from public, anon;
grant  execute on function public.staff_event_change(text, bigint, jsonb) to authenticated;

-- 4) الأدمن لما يوافق على طلب فعالية، التغيير يتطبق (باقي الطلبات زي ما هي)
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

  elsif p_approve and v_req.kind = 'event_change' then
    perform public._apply_event_change(
      v_req.payload->>'action',
      nullif(v_req.payload->>'event_id', '')::bigint,
      v_req.payload->'data'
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
