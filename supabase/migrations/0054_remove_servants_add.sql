-- ============================================================
-- 0054: إلغاء صلاحية "عرض وإضافة الخدام" (servants_add)
-- - الخادم ما يقدرش يضيف ولا يعدّل خدام
-- - قايمة الخدام للخدام كلهم: الاسم والتليفون وتاريخ الميلاد بس (عرض)
-- - بنشيل سياسة القراءة القديمة اللي كانت مرتبطة بالصلاحية، وبدلها دالة بتعرض الحقول دي بس
-- شغّل الملف ده في Supabase SQL Editor.
-- ============================================================

drop policy if exists profiles_servants_add_read on public.profiles;

create or replace function public.staff_servants_list()
returns table (
  id           uuid,
  display_name text,
  phone        text,
  birth_date   date,
  is_active    boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.display_name, p.phone, p.birth_date, p.is_active
  from public.profiles p
  where public.is_staff() and p.role = 'servant'
  order by p.display_name
$$;

revoke execute on function public.staff_servants_list() from public, anon;
grant  execute on function public.staff_servants_list() to authenticated;
