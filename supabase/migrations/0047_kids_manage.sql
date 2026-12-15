-- ============================================================
-- 0047: صلاحية واحدة للمخدومين والفصول: kids_manage
-- بتغطي الإضافة والتعديل وصورة المخدوم (كانوا add_kid و edit_data)
-- 1) الخدام اللي عندهم add_kid أو edit_data بياخدوا kids_manage (الأعلى بينهم)
-- 2) الدوال اللي بتقرأ الصلاحيات القديمة بقت تقرأ kids_manage
-- شغّل الملف ده في Supabase SQL Editor بعد 0046.
-- ============================================================

update public.profiles p
set permissions = (p.permissions - 'add_kid' - 'edit_data') || jsonb_build_object(
  'kids_manage',
  case
    when 'direct' in (coalesce(p.permissions->>'add_kid', 'none'), coalesce(p.permissions->>'edit_data', 'none')) then 'direct'
    when 'approve' in (coalesce(p.permissions->>'add_kid', 'none'), coalesce(p.permissions->>'edit_data', 'none')) then 'approve'
    else 'none'
  end
)
where p.role = 'servant'
  and (p.permissions ? 'add_kid' or p.permissions ? 'edit_data');

-- ——— الدوال ———
-- staff_add_kid: كان في 0046_admin_permission.sql، بتقرأ صلاحية kids_manage بدل add_kid/edit_data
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

  if (v_profile.role = 'admin' or coalesce(v_profile.permissions->>'admin','none') = 'direct') then
    v_perm := 'direct';
  elsif v_profile.role = 'servant' then
    v_perm := coalesce(v_profile.permissions->>'kids_manage', 'none');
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

-- staff_update_kid: كان في 0020_staff_view_kid_contact.sql، بتقرأ صلاحية kids_manage بدل add_kid/edit_data
create or replace function public.staff_update_kid(
  p_kid_id      bigint,
  p_full_name   text,
  p_family_name text,
  p_class_id    bigint,
  p_phone       text,
  p_birth_date  text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_perm text := coalesce(public.my_permission('kids_manage'), 'none');
begin
  if v_perm not in ('direct', 'approve') then
    raise exception 'مش مسموحلك تعدل بيانات المخدومين';
  end if;
  return jsonb_build_object(
    'type', public._kid_edit(p_kid_id, p_full_name, p_family_name, p_class_id, p_phone, p_birth_date, v_perm)
  );
end;
$$;

-- staff_bulk_update_kids: كان في 0020_staff_view_kid_contact.sql، بتقرأ صلاحية kids_manage بدل add_kid/edit_data
create or replace function public.staff_bulk_update_kids(p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_perm     text := coalesce(public.my_permission('kids_manage'), 'none');
  r          jsonb;
  v_code     text;
  v_name     text;
  v_cls      text;
  v_class_id bigint;
  v_kid_id   bigint;
  v_result   text;
  v_updated  int := 0;
  v_pending  int := 0;
  v_missing  jsonb := '[]'::jsonb;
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

    -- الاسم بيتغير بس لو الكود هو اللي طابق
    v_result := public._kid_edit(
      v_kid_id,
      case when v_code is not null then v_name else null end,
      r->>'family',
      v_class_id,
      r->>'phone',
      r->>'birth',
      v_perm
    );

    if v_result = 'pending' then v_pending := v_pending + 1;
    else v_updated := v_updated + 1;
    end if;
  end loop;

  return jsonb_build_object('updated', v_updated, 'pending', v_pending, 'not_found', v_missing);
end;
$$;

-- staff_can_edit_kid_photo: كان في 0044_staff_kid_photo.sql، بتقرأ صلاحية kids_manage بدل add_kid/edit_data
create or replace function public.staff_can_edit_kid_photo()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_admin()
      or coalesce(public.my_permission('kids_manage'), 'none') in ('direct', 'approve');
$$;
