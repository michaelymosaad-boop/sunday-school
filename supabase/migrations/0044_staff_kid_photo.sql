-- ============================================================
-- 0044: تغيير ومسح صورة المخدوم من ملف المخدوم
--   - الأدمن دايماً، والخادم اللي عنده صلاحية تعديل البيانات (edit_data = direct أو approve)
--   - staff_set_kid_photo: تحفظ لينك الصورة الجديدة
--   - staff_clear_kid_photo: تمسح لينك الصورة بس (المخدوم وبياناته يفضلوا)
-- ============================================================

create or replace function public.staff_can_edit_kid_photo()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_admin()
      or coalesce(public.my_permission('edit_data'), 'none') in ('direct', 'approve');
$$;

-- سياسات الـ bucket للخدام (الأدمن ليه سياساته من 0031)
drop policy if exists kid_photos_staff_insert on storage.objects;
create policy kid_photos_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'kid-photos' and public.staff_can_edit_kid_photo());

drop policy if exists kid_photos_staff_update on storage.objects;
create policy kid_photos_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'kid-photos' and public.staff_can_edit_kid_photo())
  with check (bucket_id = 'kid-photos' and public.staff_can_edit_kid_photo());

drop policy if exists kid_photos_staff_delete on storage.objects;
create policy kid_photos_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'kid-photos' and public.staff_can_edit_kid_photo());

create or replace function public.staff_set_kid_photo(p_kid_id bigint, p_url text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.staff_can_edit_kid_photo() then
    raise exception 'مش مسموحلك تغيّر صور المخدومين';
  end if;
  if p_url is null or p_url !~ '^https://' then
    raise exception 'لينك الصورة مش صح';
  end if;
  update public.kids set photo_url = p_url where id = p_kid_id;
  if not found then
    raise exception 'المخدوم مش موجود';
  end if;
end;
$$;

create or replace function public.staff_clear_kid_photo(p_kid_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.staff_can_edit_kid_photo() then
    raise exception 'مش مسموحلك تمسح صور المخدومين';
  end if;
  update public.kids set photo_url = null where id = p_kid_id;
  if not found then
    raise exception 'المخدوم مش موجود';
  end if;
end;
$$;

revoke execute on function public.staff_can_edit_kid_photo() from public, anon;
grant  execute on function public.staff_can_edit_kid_photo() to authenticated;
revoke execute on function public.staff_set_kid_photo(bigint, text) from public, anon;
grant  execute on function public.staff_set_kid_photo(bigint, text) to authenticated;
revoke execute on function public.staff_clear_kid_photo(bigint) from public, anon;
grant  execute on function public.staff_clear_kid_photo(bigint) to authenticated;
