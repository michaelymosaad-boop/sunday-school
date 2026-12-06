-- ============================================================
-- 0036: لوجو الكنيسة ولوجو الخدمة من التطبيق
--   - عمود service_logo_url (لوجو الخدمة)، ولوجو الكنيسة في logo_url الموجود
--   - bucket عام اسمه church-branding: شاشة الدخول بتظهر قبل تسجيل الدخول، فالقراءة لازم تكون عامة
--   - الكتابة على الـ bucket للأدمن بس
-- ============================================================

alter table public.church_settings add column if not exists service_logo_url text;

insert into storage.buckets (id, name, public)
values ('church-branding', 'church-branding', true)
on conflict (id) do update set public = true;

drop policy if exists church_branding_admin_insert on storage.objects;
create policy church_branding_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'church-branding' and public.is_admin());

drop policy if exists church_branding_admin_update on storage.objects;
create policy church_branding_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'church-branding' and public.is_admin())
  with check (bucket_id = 'church-branding' and public.is_admin());

drop policy if exists church_branding_admin_delete on storage.objects;
create policy church_branding_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'church-branding' and public.is_admin());

notify pgrst, 'reload schema';
