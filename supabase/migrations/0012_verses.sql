-- ============================================================
-- الآيات اللي بتتبدل في شاشة المخدوم (نقاطي / إنت مين) — بإدارة الأدمن
-- بدل ما كانت ثابتة جوه الكود. شغّل الملف ده كله مرة واحدة في SQL Editor.
-- ============================================================

create table public.verses (
  id          bigint generated always as identity primary key,
  text        text not null check (char_length(trim(text)) >= 3),
  reference   text,                         -- مثال: "فيلبي ٤:٤"
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

alter table public.verses enable row level security;

-- قراءة للكل (المخدوم بيشوفها وهو مش مسجّل دخول أصلاً)، والتعديل للأدمن بس
create policy verses_read on public.verses for select to anon, authenticated using (true);
create policy verses_admin on public.verses for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- نفس الآيات اللي كانت ثابتة في الكود، عشان الشاشة متتغيّرش لحد ما الأدمن يعدّل
insert into public.verses (text, reference, sort_order) values
  ('افرحوا في الرب كل حين', 'فيلبي ٤:٤', 1),
  ('فرح الرب هو قوتكم', 'نحميا ٨:١٠', 2),
  ('كل واحد منكم كما ينوي بقلبه... لأن المعطي المسرور يحبه الله', '٢كورنثوس ٩:٧', 3),
  ('بالمحبة اخدموا بعضكم بعضًا', 'غلاطية ٥:١٣', 4),
  ('اطلبوا أولًا ملكوت الله وبره', 'متى ٦:٣٣', 5);
