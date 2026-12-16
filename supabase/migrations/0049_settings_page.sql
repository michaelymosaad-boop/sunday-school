-- صلاحية "إعدادات الأدمن" (settings_page = direct) بتدي الخادم يعدّل:
--   الآيات (verses) والفصول (classes)
-- البيانات بتاعة الكنيسة نفسها (الاسم والشعار والنصوص) بتفضل للأدمن بس.
-- ملاحظة: البصمة (passkeys) وترتيب التابات بيتحفظوا على حساب الخادم نفسه، فمش محتاجين صلاحية هنا.

create or replace function public.can_settings()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_admin()
      or coalesce(public.my_permission('settings_page'), 'none') = 'direct';
$$;

-- الآيات
drop policy if exists verses_admin on public.verses;
drop policy if exists verses_settings on public.verses;
create policy verses_settings on public.verses for all to authenticated
  using (public.can_settings()) with check (public.can_settings());

-- الفصول
drop policy if exists classes_admin on public.classes;
drop policy if exists classes_settings on public.classes;
create policy classes_settings on public.classes for all to authenticated
  using (public.can_settings()) with check (public.can_settings());
