-- ============================================================
-- 0017: اسم الأسرة + إضافة المخدومين من الخدام بصلاحية + موافقات الأدمن
--
-- قواعد:
--   - الاسم لازم يكون ثلاثي على الأقل (الأدمن والخادم والاستيراد)
--   - الخادم يضيف مخدوم بس لو صلاحية add_kid = direct أو approve
--   - approve: الطلب بيستنى موافقة الأدمن من شاشة الطلبات
-- ============================================================

-- 1) عمود اسم الأسرة
alter table public.kids add column if not exists family_name text;

-- 2) قاعدة الاسم الثلاثي
create or replace function public.is_full_name(p_name text)
returns boolean
language sql immutable
as $$
  select array_length(regexp_split_to_array(btrim(coalesce(p_name, '')), '\s+'), 1) >= 3
     and btrim(coalesce(p_name, '')) <> ''
$$;

-- 3) إضافة مخدوم من الأدمن أو الخادم (حسب الصلاحية)
create or replace function public.staff_add_kid(
  p_full_name   text,
  p_family_name text,
  p_class_id    bigint
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_name    text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_family  text := nullif(btrim(coalesce(p_family_name, '')), '');
  v_perm    text;
  v_kid_id  bigint;
  v_req_id  bigint;
begin
  select * into v_profile from public.profiles
    where id = (select auth.uid()) and is_active;
  if not found then
    raise exception 'مش مسموحلك';
  end if;

  if v_profile.role = 'admin' then
    v_perm := 'direct';
  elsif v_profile.role = 'servant' then
    v_perm := coalesce(v_profile.permissions->>'add_kid', 'none');
  else
    v_perm := 'none';
  end if;

  if v_perm not in ('direct', 'approve') then
    raise exception 'مش مسموحلك تضيف مخدومين';
  end if;

  if not public.is_full_name(v_name) then
    raise exception 'الاسم لازم يكون ثلاثي على الأقل';
  end if;

  if not exists (select 1 from public.classes where id = p_class_id) then
    raise exception 'الفصل مش موجود';
  end if;

  if exists (select 1 from public.kids where class_id = p_class_id and full_name = v_name) then
    raise exception 'الاسم ده موجود قبل كده في الفصل';
  end if;

  if v_perm = 'direct' then
    insert into public.kids (full_name, family_name, class_id)
    values (v_name, v_family, p_class_id)
    returning id into v_kid_id;
    return jsonb_build_object('type', 'added', 'kid_id', v_kid_id);
  end if;

  -- approve: الطلب بيتسجل وبيستنى الأدمن
  insert into public.requests (kind, payload, requested_by)
  values (
    'add_kid',
    jsonb_build_object('full_name', v_name, 'family_name', v_family, 'class_id', p_class_id),
    (select auth.uid())
  )
  returning id into v_req_id;
  return jsonb_build_object('type', 'pending', 'request_id', v_req_id);
end;
$$;

-- 4) الأدمن يوافق أو يرفض طلب
create or replace function public.decide_request(p_id bigint, p_approve boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_req    public.requests;
  v_kid_id bigint;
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
  end if;

  update public.requests
    set status = case when p_approve then 'approved' else 'rejected' end,
        decided_by = (select auth.uid()),
        decided_at = now()
    where id = p_id;

  return jsonb_build_object('type', 'ok', 'kid_id', v_kid_id);
end;
$$;

revoke execute on function public.staff_add_kid(text, text, bigint) from public, anon;
grant  execute on function public.staff_add_kid(text, text, bigint) to authenticated;

revoke execute on function public.decide_request(bigint, boolean) from public, anon;
grant  execute on function public.decide_request(bigint, boolean) to authenticated;
