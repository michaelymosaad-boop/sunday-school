-- ============================================================
-- 0025: تصفير النقط بزرار للأدمن (من غير مسح للحضور)
--
-- الفكرة: مش بنمسح أي بيانات. كل تصفير بيسجّل "بداية موسم جديد"
--   - النقط (في public_leaderboard) بتتحسب بس من الحضور والتعديلات اللي اتسجلت بعد آخر تصفير
--   - الحضور نفسه (scans) والشارات والتاريخ بيفضلوا زي ما هم
--   - مفيش تصفير أوتوماتيك: الأدمن بس، بالزرار
-- ============================================================

create table if not exists public.point_resets (
  id          bigserial primary key,
  reset_at    timestamptz not null default now(),
  created_by  uuid references auth.users(id) on delete set null,
  note        text
);

alter table public.point_resets enable row level security;

drop policy if exists point_resets_read on public.point_resets;
create policy point_resets_read on public.point_resets
  for select to authenticated using (public.is_staff());
-- مفيش policy للـ insert: التسجيل بيتم عن طريق reset_points() بس

-- آخر تصفير (أو -infinity لو مفيش تصفير قبل كده)
create or replace function public.last_points_reset()
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select coalesce(max(reset_at), '-infinity'::timestamptz) from public.point_resets
$$;

-- الأدمن بس: بيبدأ موسم نقط جديد
create or replace function public.reset_points(p_note text default null)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_at timestamptz;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;

  insert into public.point_resets (created_by, note)
  values ((select auth.uid()), nullif(trim(coalesce(p_note, '')), ''))
  returning reset_at into v_at;

  return v_at;
end;
$$;

revoke execute on function public.last_points_reset() from public, anon;
grant  execute on function public.last_points_reset() to authenticated;

revoke execute on function public.reset_points(text) from public, anon;
grant  execute on function public.reset_points(text) to authenticated;

-- ---------- الترتيب: النقط بعد آخر تصفير بس ----------
create or replace view public.public_leaderboard as
select
  k.id            as kid_id,
  k.full_name,
  case when public.is_admin() then k.photo_url end as photo_url,
  c.name          as class_name,
  (select coalesce(sum(s.points), 0) from public.scans s
     where s.kid_id = k.id and s.scanned_at > public.last_points_reset())
  + (select coalesce(sum(a.points), 0) from public.point_adjustments a
     where a.kid_id = k.id and a.created_at > public.last_points_reset())
                  as total_points
from public.kids k
join public.classes c on c.id = k.class_id
where k.is_active;

grant select on public.public_leaderboard to anon, authenticated;
