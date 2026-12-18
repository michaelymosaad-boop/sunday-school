-- ============================================================
-- 0058: التحقق من كود المخدوم في شاشة الدخول بدون بيانات الكارت
-- شاشة الدخول كانت بتنادي kid_lookup (بترجع كل بيانات المخدوم، ومنها التليفون)
-- عشان بس تعرف هل الكود صح. الدالة دي بترجع true/false بس.
-- kid_lookup نفسها ما اتغيرتش (صفحة المخدوم بتستخدمها).
-- ============================================================

create or replace function public.kid_code_exists(p_code text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.kids k
    where (k.card_code = trim(p_code) or k.short_code = upper(trim(p_code)))
      and k.is_active
  );
$$;

revoke execute on function public.kid_code_exists(text) from public;
grant execute on function public.kid_code_exists(text) to anon, authenticated;
