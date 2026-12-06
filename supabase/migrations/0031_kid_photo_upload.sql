-- ============================================================
-- 0031: الأدمن يرفع/يغيّر صورة المخدوم من التطبيق
--   - سياسات الكتابة على bucket kid-photos للأدمن بس (القراءة عامة من الـ bucket)
--   - admin_set_kid_photo: بتحفظ لينك الصورة في بيانات المخدوم
-- ============================================================

drop policy if exists kid_photos_admin_insert on storage.objects;
create policy kid_photos_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'kid-photos' and public.is_admin());

drop policy if exists kid_photos_admin_update on storage.objects;
create policy kid_photos_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'kid-photos' and public.is_admin())
  with check (bucket_id = 'kid-photos' and public.is_admin());

drop policy if exists kid_photos_admin_delete on storage.objects;
create policy kid_photos_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'kid-photos' and public.is_admin());

create or replace function public.admin_set_kid_photo(p_kid_id bigint, p_url text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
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

revoke execute on function public.admin_set_kid_photo(bigint, text) from public, anon;
grant  execute on function public.admin_set_kid_photo(bigint, text) to authenticated;
