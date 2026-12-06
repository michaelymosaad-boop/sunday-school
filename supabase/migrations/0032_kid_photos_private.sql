-- ============================================================
-- 0032: bucket صور المخدومين بقى خاص (مش عام)
--   - الأدمن بس يقرأ من الـ bucket (التطبيق بيعرض الصور بروابط موقّتة)
--   - الروابط الموقّتة بتتعمل من التطبيق لما الأدمن يفتح الصفحة
--   - صور الدرايف (لينكات خارجية) ماتتأثرش
-- ============================================================

update storage.buckets set public = false where id = 'kid-photos';

drop policy if exists kid_photos_admin_read on storage.objects;
create policy kid_photos_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'kid-photos' and public.is_admin());
