-- ============================================================
-- 0053: عدد الخدام في الرئيسية للخادم
-- - الخادم العادي مش بيقدر يقرأ كل الحسابات (profiles_read)، فالعدّ بيتعمل بدالة آمنة
-- - بتعد الخدام النشطين بس، ومتاحة لأي حد staff (أدمن أو خادم)
-- شغّل الملف ده في Supabase SQL Editor.
-- ============================================================

create or replace function public.staff_summary_counts()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when public.is_staff() then jsonb_build_object(
    'servants', (select count(*) from public.profiles where role = 'servant' and is_active)
  ) end
$$;

revoke execute on function public.staff_summary_counts() from public, anon;
grant  execute on function public.staff_summary_counts() to authenticated;
