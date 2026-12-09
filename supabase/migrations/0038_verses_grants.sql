-- ============================================================
-- صلاحيات جدول الآيات: الـ RLS موجودة، بس الجدول محتاج GRANT عشان الأدمن يقدر يضيف/يعدّل
-- ============================================================
grant select on public.verses to anon, authenticated;
grant insert, update, delete on public.verses to authenticated;
grant usage, select on sequence public.verses_id_seq to authenticated;
