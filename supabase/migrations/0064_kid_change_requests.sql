-- ============================================================
-- 0064: تعديل صورة ورقم المخدوم بالموافقة
--   - الكل يشوف الصورة (الخدام والأدمن والمخدوم نفسه)
--   - الأدمن + اللي معاه صلاحية تعديل البيانات (edit_data = direct) يغيّر مباشرة
--   - الخادم اللي مش معاه الصلاحية: بيبعت طلب، والطلب يفضل معلق لحد ما يتقرر
--   - المخدوم نفسه (من غير حساب، بكود الكارت) يبعت طلب تغيير الرقم
--     (تغيير الصورة للمخدوم هيتعمل بعدين بـ Edge Function)
--   - الموافقة: الأدمن + اللي معاه edit_data = direct (وكمان طلبات تعديل البيانات edit_kid)
-- شغّل الملف ده في Supabase SQL Editor بعد 0063.
-- ============================================================

-- 1) الطلبات: نوعين جداد، والطلب ممكن يكون من غير خادم (المخدوم نفسه)
alter table public.requests alter column requested_by drop not null;

alter table public.requests drop constraint if exists requests_requested_by_check;
alter table public.requests add constraint requests_requested_by_check
  check (requested_by is not null or kind in ('kid_photo', 'kid_phone'));

alter table public.requests drop constraint if exists requests_kind_check;
alter table public.requests add constraint requests_kind_check
  check (kind in ('adjust_points','add_kid','edit_event','identity_fix','edit_kid','event_change','past_scan','kid_photo','kid_phone'));

-- 2) مين يقدر يوافق على تعديلات المخدومين: الأدمن (وخدام الأدمن) + اللي عنده edit_data = direct
create or replace function public.can_approve_kid_changes()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_admin()
      or coalesce(public.my_permission('edit_data'), 'none') = 'direct';
$$;
revoke execute on function public.can_approve_kid_changes() from public, anon;
grant  execute on function public.can_approve_kid_changes() to authenticated;

-- 3) تغيير الصورة المباشر: بقى للي يقدر يوافق بس (الـ approve بقى بيعمل طلب مش تغيير مباشر)
create or replace function public.staff_can_edit_kid_photo()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.can_approve_kid_changes();
$$;

-- 4) الكل يشوف الصور: سياسة قراءة للخدام (علشان الروابط الموقتة)
drop policy if exists kid_photos_staff_read on storage.objects;
create policy kid_photos_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'kid-photos' and public.is_staff());

-- 5) الطلبات: اللي يقدر يوافق يشوف طلبات تعديل المخدومين كلها
drop policy if exists requests_read on public.requests;
create policy requests_read on public.requests for select to authenticated
  using (
    requested_by = (select auth.uid())
    or public.is_admin()
    or (kind in ('edit_kid', 'kid_photo', 'kid_phone') and public.can_approve_kid_changes())
  );

-- 6) دالة داخلية: تسجل طلب معلق (وماينفعش يكون فيه طلب معلق لنفس المخدوم ونفس النوع)
create or replace function public._queue_kid_request(
  p_kind     text,
  p_kid_id   bigint,
  p_payload  jsonb,
  p_by       uuid
)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if exists (
    select 1 from public.requests
    where kind = p_kind and status = 'pending'
      and (payload->>'kid_id')::bigint = p_kid_id
  ) then
    raise exception 'فيه طلب لنفس المخدوم مستني موافقة قبل كده';
  end if;

  insert into public.requests (kind, payload, requested_by)
  values (p_kind, p_payload, p_by)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public._queue_kid_request(text, bigint, jsonb, uuid) from public, anon, authenticated;

-- 7) الخادم/الأدمن: تغيير الصورة (لو معاه صلاحية يتغير فوراً، لو لأ يتبعت طلب)
create or replace function public.staff_request_kid_photo(p_kid_id bigint, p_url text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
  v_id   bigint;
begin
  if not public.is_staff() then
    raise exception 'لازم تسجل دخول';
  end if;
  if p_url is null or p_url !~ '^https://' then
    raise exception 'لينك الصورة مش صح';
  end if;

  select full_name into v_name from public.kids where id = p_kid_id and is_active;
  if not found then
    raise exception 'المخدوم مش موجود';
  end if;

  if public.can_approve_kid_changes() then
    update public.kids set photo_url = p_url where id = p_kid_id;
    return jsonb_build_object('type', 'direct');
  end if;

  v_id := public._queue_kid_request(
    'kid_photo', p_kid_id,
    jsonb_build_object('kid_id', p_kid_id, 'kid_name', v_name, 'url', p_url),
    (select auth.uid())
  );
  return jsonb_build_object('type', 'pending', 'request_id', v_id);
end;
$$;
revoke execute on function public.staff_request_kid_photo(bigint, text) from public, anon;
grant  execute on function public.staff_request_kid_photo(bigint, text) to authenticated;

-- 8) الخادم/الأدمن: تغيير الرقم (نفس الفكرة)
create or replace function public.staff_request_kid_phone(p_kid_id bigint, p_phone text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_name  text;
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_id    bigint;
begin
  if not public.is_staff() then
    raise exception 'لازم تسجل دخول';
  end if;
  if v_phone is null or v_phone !~ '^\+?[0-9 ]{8,20}$' then
    raise exception 'الرقم مش صح';
  end if;

  select full_name into v_name from public.kids where id = p_kid_id and is_active;
  if not found then
    raise exception 'المخدوم مش موجود';
  end if;

  if public.can_approve_kid_changes() then
    insert into public.kid_details (kid_id, phone) values (p_kid_id, v_phone)
    on conflict (kid_id) do update set phone = excluded.phone;
    return jsonb_build_object('type', 'direct');
  end if;

  v_id := public._queue_kid_request(
    'kid_phone', p_kid_id,
    jsonb_build_object('kid_id', p_kid_id, 'kid_name', v_name, 'phone', v_phone),
    (select auth.uid())
  );
  return jsonb_build_object('type', 'pending', 'request_id', v_id);
end;
$$;
revoke execute on function public.staff_request_kid_phone(bigint, text) from public, anon;
grant  execute on function public.staff_request_kid_phone(bigint, text) to authenticated;

-- 9) المخدوم نفسه: يبعت طلب تغيير الرقم بكود الكارت (من غير حساب) - الطلب بيفضل معلق لحد الموافقة
create or replace function public.kid_request_phone(p_code text, p_phone text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kid   public.kids;
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_id    bigint;
begin
  if v_phone is null or v_phone !~ '^\+?[0-9 ]{8,20}$' then
    raise exception 'الرقم مش صح';
  end if;

  select * into v_kid from public.kids where card_code = p_code and is_active;
  if not found then
    select * into v_kid from public.kids where short_code = p_code and is_active;
  end if;
  if not found then
    return jsonb_build_object('type', 'unknown');
  end if;

  v_id := public._queue_kid_request(
    'kid_phone', v_kid.id,
    jsonb_build_object('kid_id', v_kid.id, 'kid_name', v_kid.full_name, 'phone', v_phone),
    null
  );
  return jsonb_build_object('type', 'pending', 'request_id', v_id);
end;
$$;
revoke execute on function public.kid_request_phone(text, text) from public;
grant  execute on function public.kid_request_phone(text, text) to anon, authenticated;

-- 10) الموافقة: نفس الدالة القديمة، بس بتقبل اللي معاه edit_data = direct في طلبات المخدومين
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
  select * into v_req from public.requests
    where id = p_id and status = 'pending'
    for update;
  if not found then
    raise exception 'الطلب ده اتعالج قبل كده';
  end if;

  -- طلبات تعديل المخدومين: الأدمن + اللي معاه تعديل البيانات مباشر
  if v_req.kind in ('edit_kid', 'kid_photo', 'kid_phone') then
    if not public.can_approve_kid_changes() then
      raise exception 'الموافقة على تعديل المخدومين للأدمن أو اللي معاه صلاحية تعديل البيانات';
    end if;
  -- باقي الطلبات: الأدمن (وخدام الأدمن) بس
  elsif not (public.is_admin() or coalesce(public.my_permission('admin'), 'none') = 'direct') then
    raise exception 'للأدمن بس';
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

  elsif p_approve and v_req.kind = 'kid_photo' then
    update public.kids
      set photo_url = v_req.payload->>'url'
      where id = (v_req.payload->>'kid_id')::bigint and is_active;
    if not found then
      raise exception 'المخدوم مش موجود';
    end if;

  elsif p_approve and v_req.kind = 'kid_phone' then
    insert into public.kid_details (kid_id, phone)
    values ((v_req.payload->>'kid_id')::bigint, v_req.payload->>'phone')
    on conflict (kid_id) do update set phone = excluded.phone;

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
