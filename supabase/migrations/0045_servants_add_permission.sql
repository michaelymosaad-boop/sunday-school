-- ============================================================
-- 0045: صلاحية "عرض وإضافة الخدام" (servants_add)
-- الخادم اللي عنده الصلاحية (مباشرة) يشوف قايمة الخدام.
-- الإضافة بتتعمل من Edge Function create-servant (بتتحقق من الصلاحية هناك).
-- شغّل الملف ده في Supabase SQL Editor.
-- ============================================================

drop policy if exists profiles_servants_add_read on public.profiles;
create policy profiles_servants_add_read on public.profiles
  for select to authenticated
  using (role = 'servant' and (select public.my_permission('servants_add')) = 'direct');
