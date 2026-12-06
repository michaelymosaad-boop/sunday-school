-- ============================================================
-- 0033: أرقام الرئيسية للأدمن (المخدومين / الفصول / الفعاليات) من دالة واحدة
--   بدل ما الواجهة تعد كل جدول لوحدها (وده كان بيفشل بصمت بسبب صلاحيات الأعمدة)
-- ============================================================

create or replace function public.admin_counts()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.is_admin() then jsonb_build_object(
    'kids',    (select count(*) from public.kids),
    'classes', (select count(*) from public.classes),
    'events',  (select count(*) from public.events)
  ) end
$$;

revoke execute on function public.admin_counts() from public, anon;
grant  execute on function public.admin_counts() to authenticated;
