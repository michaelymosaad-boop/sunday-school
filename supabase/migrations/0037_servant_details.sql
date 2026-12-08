-- ============================================================
-- بيانات الخادم: الإيميل وتاريخ الميلاد (بالإضافة للتليفون والاسم)
-- الخادم بيدخل بالإيميل بعد ما يفعّل حسابه بالاسم وتاريخ الميلاد ويختار كلمة سر
-- ============================================================
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists birth_date date;
