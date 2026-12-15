-- ============================================================
-- 0046: صلاحية "أدمن" للخادم (permissions.admin = 'direct')
-- - الخادم بيتعامل كأدمن داخل البرنامج (كل الشاشات والدوال)
-- - الأدمن الأساسي (role = admin) وبس اللي يدّي/يشيل الصلاحية دي،
--   ومحدش (ولا خادم أدمن) يقدر يعدّل أو يوقّف أو يمسح حساب أدمن
-- - مفيش وصول للبنية التحتية (Supabase/GitHub/Vercel) من البرنامج
-- شغّل الملف ده في Supabase SQL Editor.
-- ============================================================

-- الأدمن الأساسي بس
create or replace function public.is_primary_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active
  );
$$;
revoke execute on function public.is_primary_admin() from public, anon;
grant  execute on function public.is_primary_admin() to authenticated;

-- الأدمن (الأساسي أو الخادم بصلاحية أدمن)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
      and (p.role = 'admin' or coalesce(p.permissions->>'admin', 'none') = 'direct')
  );
$$;

-- صلاحية الأدمن بتغطّي أي صلاحية تانية
create or replace function public.my_permission(p_key text)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
           when p.role = 'admin' then 'direct'
           when p.role = 'servant' and coalesce(p.permissions->>'admin', 'none') = 'direct' then 'direct'
           when p.role = 'servant' then coalesce(p.permissions->>p_key, 'none')
           else 'none'
         end
  from public.profiles p
  where p.id = (select auth.uid()) and p.is_active
$$;

-- حماية حسابات الأدمن (الأساسي وخدام الأدمن)
create or replace function public.protect_admin_rows()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_protected boolean;
begin
  -- السيرفر (Edge Functions / SQL Editor) مش متقيد هنا
  if (select auth.uid()) is null then
    return coalesce(new, old);
  end if;
  if public.is_primary_admin() then
    return coalesce(new, old);
  end if;

  v_protected := old.role = 'admin' or coalesce(old.permissions->>'admin', 'none') = 'direct';

  if tg_op = 'DELETE' then
    if v_protected then
      raise exception 'حساب الأدمن مينفعش يتمسح إلا من الأدمن الأساسي';
    end if;
    return old;
  end if;

  if v_protected then
    -- الأدمن يقدر يعدّل بياناته هو (زي تغيير الباسورد) بس، من غير الدور والصلاحيات والتفعيل
    if old.id = (select auth.uid())
       and new.role = old.role
       and new.is_active = old.is_active
       and new.permissions is not distinct from old.permissions then
      return new;
    end if;
    raise exception 'حساب الأدمن مينفعش يتعدّل إلا من الأدمن الأساسي';
  end if;
  if new.role is distinct from old.role then
    raise exception 'تغيير الدور بيعمله الأدمن الأساسي بس';
  end if;
  if coalesce(new.permissions->>'admin', 'none') is distinct from coalesce(old.permissions->>'admin', 'none') then
    raise exception 'صلاحية الأدمن بيديرها الأدمن الأساسي بس';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_admin on public.profiles;
create trigger profiles_protect_admin
  before update or delete on public.profiles
  for each row execute function public.protect_admin_rows();

-- ——— الدوال اللي كانت بتتحقق من role = admin بس (نفس تعريفها الأخير + التعديل) ———
-- staff_add_kid: كان في 0017_family_and_staff_add_kid.sql، بس الأدمن بالصلاحية يتعرف كأدمن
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

-- staff_event_change: كان في 0040_servant_event_changes.sql، بس الأدمن بالصلاحية يتعرف كأدمن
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
  if (v_prof.role = 'admin' or coalesce(v_prof.permissions->>'admin','none') = 'direct') then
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

-- staff_record_past: كان في 0043_past_scans.sql، بس الأدمن بالصلاحية يتعرف كأدمن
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
