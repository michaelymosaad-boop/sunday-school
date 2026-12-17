-- ============================================================
-- 0052: خادم الأدمن ما يقدرش يعدّل هوية الكنيسة
-- - is_admin() بقت تشمل خادم الأدمن (من 0046)، فسياسة church_settings بتسمح له بالتعديل
-- - الـ trigger ده بيقفل أعمدة الهوية والبراندنج على الأدمن الأساسي بس:
--   اسم الكنيسة، اسم الخدمة، الرسالة الترحيبية، الشعارات، الـ theme (نصوص وألوان الشاشة)
-- - باقي الإعدادات (الخصوصية، نطاق النقط، الفترات) مفتوحة لخادم الأدمن
-- شغّل الملف ده في Supabase SQL Editor.
-- ============================================================

create or replace function public.guard_church_identity()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- السيرفر (SQL Editor / Edge Functions) مش متقيد هنا
  if (select auth.uid()) is null then
    return new;
  end if;
  if public.is_primary_admin() then
    return new;
  end if;

  if new.church_name      is distinct from old.church_name
  or new.service_name     is distinct from old.service_name
  or new.message          is distinct from old.message
  or new.logo_url         is distinct from old.logo_url
  or new.emblem_url       is distinct from old.emblem_url
  or new.service_logo_url is distinct from old.service_logo_url
  or new.theme            is distinct from old.theme then
    raise exception 'هوية الكنيسة بيعدّلها الأدمن الأساسي بس';
  end if;

  return new;
end;
$$;

drop trigger if exists church_settings_guard_identity on public.church_settings;
create trigger church_settings_guard_identity
  before update on public.church_settings
  for each row execute function public.guard_church_identity();

-- ——— ملفات الشعارات (bucket church-branding): الأدمن الأساسي بس ———
drop policy if exists church_branding_admin_insert on storage.objects;
create policy church_branding_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'church-branding' and public.is_primary_admin());

drop policy if exists church_branding_admin_update on storage.objects;
create policy church_branding_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'church-branding' and public.is_primary_admin())
  with check (bucket_id = 'church-branding' and public.is_primary_admin());

drop policy if exists church_branding_admin_delete on storage.objects;
create policy church_branding_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'church-branding' and public.is_primary_admin());

notify pgrst, 'reload schema';
