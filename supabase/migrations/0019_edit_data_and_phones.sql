-- ============================================================
-- 0019: تعديل بيانات المخدومين (والتليفونات) من الخدام بصلاحية
--       + رقم تليفون للخدام + تحديث جماعي من إكسيل
--
-- قواعد الأمان:
--   - التليفونات وتاريخ الميلاد في kid_details: الخادم بيكتب بس عن طريق RPC،
--     ومايقدرش يقرأها (القراءة للأدمن بس).
--   - الخادم مايقدرش يعدّل صلاحياته (profiles للأدمن بس).
--   - كل تعديل بيتفرض على السيرفر حسب صلاحية edit_data (none/direct/approve).
-- ============================================================

-- 1) رقم تليفون للخدام
alter table public.profiles add column if not exists phone text;

-- 2) الصلاحية الجديدة: edit_data
update public.profiles
  set permissions = permissions || '{"edit_data":"none"}'::jsonb
  where not (permissions ? 'edit_data');

alter table public.profiles
  alter column permissions set default
    '{"adjust":"none","add_kid":"none","edit_event":"none","reports":"none","edit_data":"none"}'::jsonb;

-- 3) نوع الطلب الجديد: تعديل بيانات مخدوم
alter table public.requests drop constraint if exists requests_kind_check;
alter table public.requests add constraint requests_kind_check
  check (kind in ('adjust_points','add_kid','edit_event','identity_fix','edit_kid'));

-- 4) صلاحية المستخدم الحالي على مفتاح معين (الأدمن = direct دايماً)
create or replace function public.my_permission(p_key text)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
           when p.role = 'admin'   then 'direct'
           when p.role = 'servant' then coalesce(p.permissions->>p_key, 'none')
           else 'none'
         end
  from public.profiles p
  where p.id = (select auth.uid()) and p.is_active
$$;

-- 5) التعديل نفسه (داخلي): مباشر أو يتحط طلب حسب الصلاحية
create or replace function public._kid_edit(
  p_kid_id bigint,
  p_name   text,
  p_family text,
  p_class_id bigint,
  p_phone  text,
  p_perm   text
)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_name   text := nullif(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  v_family text := nullif(btrim(coalesce(p_family, '')), '');
  v_phone  text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  if not exists (select 1 from public.kids where id = p_kid_id) then
    raise exception 'المخدوم مش موجود';
  end if;
  if v_name is not null and not public.is_full_name(v_name) then
    raise exception 'الاسم لازم يكون ثلاثي على الأقل';
  end if;
  if p_class_id is not null and not exists (select 1 from public.classes where id = p_class_id) then
    raise exception 'الفصل مش موجود';
  end if;
  if v_name is not null and exists (
    select 1 from public.kids
    where id <> p_kid_id
      and class_id = coalesce(p_class_id, (select class_id from public.kids where id = p_kid_id))
      and full_name = v_name
  ) then
    raise exception 'الاسم ده موجود قبل كده في الفصل';
  end if;

  if p_perm = 'approve' then
    insert into public.requests (kind, payload, requested_by)
    values (
      'edit_kid',
      jsonb_build_object('kid_id', p_kid_id, 'full_name', v_name, 'family_name', v_family,
                         'class_id', p_class_id, 'phone', v_phone),
      (select auth.uid())
    );
    return 'pending';
  end if;

  update public.kids
    set full_name   = coalesce(v_name, full_name),
        family_name = coalesce(v_family, family_name),
        class_id    = coalesce(p_class_id, class_id)
    where id = p_kid_id;

  if v_phone is not null then
    insert into public.kid_details (kid_id, phone) values (p_kid_id, v_phone)
    on conflict (kid_id) do update set phone = excluded.phone;
  end if;

  return 'updated';
end;
$$;

-- 6) تعديل مخدوم واحد من الخادم (شاشة التعديل)
create or replace function public.staff_update_kid(
  p_kid_id    bigint,
  p_full_name text,
  p_family_name text,
  p_class_id  bigint,
  p_phone     text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_perm text := coalesce(public.my_permission('edit_data'), 'none');
begin
  if v_perm not in ('direct', 'approve') then
    raise exception 'مش مسموحلك تعدل بيانات المخدومين';
  end if;
  return jsonb_build_object(
    'type', public._kid_edit(p_kid_id, p_full_name, p_family_name, p_class_id, p_phone, v_perm)
  );
end;
$$;

-- 7) تحديث جماعي من إكسيل: كل صف بيتطابق بالكود، أو بالاسم + الفصل
--    وبيضيف البيانات الجديدة بس (الخانات الفاضية مش بتمسح حاجة)
create or replace function public.staff_bulk_update_kids(p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_perm      text := coalesce(public.my_permission('edit_data'), 'none');
  r           jsonb;
  v_code      text;
  v_name      text;
  v_cls       text;
  v_class_id  bigint;
  v_kid_id    bigint;
  v_result    text;
  v_updated   int := 0;
  v_pending   int := 0;
  v_missing   jsonb := '[]'::jsonb;
begin
  if v_perm not in ('direct', 'approve') then
    raise exception 'مش مسموحلك تعدل بيانات المخدومين';
  end if;

  for r in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    v_code := upper(nullif(btrim(r->>'code'), ''));
    v_name := nullif(regexp_replace(btrim(coalesce(r->>'name', '')), '\s+', ' ', 'g'), '');
    v_cls  := nullif(regexp_replace(btrim(coalesce(r->>'cls', '')), '\s+', ' ', 'g'), '');

    v_class_id := null;
    if v_cls is not null then
      select c.id into v_class_id from public.classes c
        where regexp_replace(c.name, '\s+', ' ', 'g') = v_cls
        limit 1;
    end if;

    v_kid_id := null;
    if v_code is not null then
      select k.id into v_kid_id from public.kids k
        where k.short_code = v_code or k.card_code = lower(v_code)
        limit 1;
    elsif v_name is not null then
      select k.id into v_kid_id from public.kids k
        where regexp_replace(k.full_name, '\s+', ' ', 'g') = v_name
          and (v_class_id is null or k.class_id = v_class_id)
        limit 1;
    end if;

    if v_kid_id is null then
      v_missing := v_missing || jsonb_build_array(coalesce(v_code, v_name, '—'));
      continue;
    end if;

    -- الاسم بيتغير بس لو الكود هو اللي طابق (عشان الاسم ما يتلخبطش)
    v_result := public._kid_edit(
      v_kid_id,
      case when v_code is not null then v_name else null end,
      r->>'family',
      v_class_id,
      r->>'phone',
      v_perm
    );

    if v_result = 'pending' then v_pending := v_pending + 1;
    else v_updated := v_updated + 1;
    end if;
  end loop;

  return jsonb_build_object('updated', v_updated, 'pending', v_pending, 'not_found', v_missing);
end;
$$;

-- 8) الأدمن يوافق/يرفض: بقى بيغطي إضافة وتعديل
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

  elsif p_approve and v_req.kind = 'edit_kid' then
    perform public._kid_edit(
      (v_req.payload->>'kid_id')::bigint,
      v_req.payload->>'full_name',
      v_req.payload->>'family_name',
      nullif(v_req.payload->>'class_id', '')::bigint,
      v_req.payload->>'phone',
      'direct'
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

-- الصلاحيات (تنفيذ)
revoke execute on function public.my_permission(text) from public, anon;
grant  execute on function public.my_permission(text) to authenticated;

revoke execute on function public._kid_edit(bigint, text, text, bigint, text, text) from public, anon, authenticated;

revoke execute on function public.staff_update_kid(bigint, text, text, bigint, text) from public, anon;
grant  execute on function public.staff_update_kid(bigint, text, text, bigint, text) to authenticated;

revoke execute on function public.staff_bulk_update_kids(jsonb) from public, anon;
grant  execute on function public.staff_bulk_update_kids(jsonb) to authenticated;

revoke execute on function public.decide_request(bigint, boolean) from public, anon;
grant  execute on function public.decide_request(bigint, boolean) to authenticated;
