-- ============================================================
-- 0061: رفع صور المخدومين دفعة واحدة (الصور باسم كود الكارت)
-- متاح لكل الخدام والأدمن من غير صلاحية خاصة (is_staff).
-- 1) حدود الـ bucket: 5 ميجا، وصور بس
-- 2) سياسة رفع للخدام في مسار kids/ بس
-- 3) دالة تتأكد من الأكواد قبل الرفع
-- 4) دالة تربط الصورة بالمخدوم بكود الكارت
-- بيتشغل بعد 0044 و0060.
-- ============================================================

-- 1) حدود الـ bucket
update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'kid-photos';

-- 2) أي خادم أو أدمن يرفع في مسار kids/ بس
drop policy if exists kid_photos_any_staff_insert on storage.objects;
create policy kid_photos_any_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'kid-photos' and name like 'kids/%' and public.is_staff());

-- 3) التأكد من الأكواد قبل الرفع (الكود القصير أو كود الكارت): بيرجّع كل كود، ولقى مخدوم ولا لأ، واسمه، وهل عنده صورة
create or replace function public.staff_find_kids_by_codes(p_codes text[])
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'لازم تكون مسجّل دخول كخادم أو أدمن';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'code', c.code,
      'id', k.id,
      'name', k.full_name,
      'has_photo', (k.photo_url is not null and k.photo_url <> '')
    ))
    from unnest(p_codes) as c(code)
    left join public.kids k on lower(k.card_code) = lower(c.code) or upper(k.short_code) = upper(c.code)
  ), '[]'::jsonb);
end;
$$;

-- 4) ربط صورة بالمخدوم بكود الكارت (بعد ما الملف يترفع في kids/)
create or replace function public.staff_set_kid_photo_by_code(p_code text, p_url text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kid public.kids;
begin
  if not public.is_staff() then
    raise exception 'لازم تكون مسجّل دخول كخادم أو أدمن';
  end if;
  if p_url is null or p_url !~ '^https://.+/storage/v1/object/public/kid-photos/kids/' then
    raise exception 'لينك الصورة مش صح';
  end if;

  select * into v_kid from public.kids
    where lower(card_code) = lower(trim(p_code)) or upper(short_code) = upper(trim(p_code))
    limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  update public.kids set photo_url = p_url where id = v_kid.id;
  return jsonb_build_object('ok', true, 'name', v_kid.full_name, 'id', v_kid.id);
end;
$$;

revoke execute on function public.staff_find_kids_by_codes(text[]) from public, anon;
revoke execute on function public.staff_set_kid_photo_by_code(text, text) from public, anon;
grant execute on function public.staff_find_kids_by_codes(text[]) to authenticated;
grant execute on function public.staff_set_kid_photo_by_code(text, text) to authenticated;
