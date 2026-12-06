-- ============================================================
-- 0035: عمليات جماعية على المخدومين المختارين (الأدمن بس)
--   - نقل لفصل تاني (اسم الأسرة بيتغير تلقائي مع الفصل)
--   - تعطيل (المخدوم يختفي من القوايم، وبياناته والنقط بتفضل)
-- ============================================================

create or replace function public.admin_move_kids(p_kid_ids bigint[], p_class_id bigint)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  n int;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  if not exists (select 1 from public.classes where id = p_class_id) then
    raise exception 'الفصل مش موجود';
  end if;
  update public.kids set class_id = p_class_id where id = any(p_kid_ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.admin_set_kids_active(p_kid_ids bigint[], p_active boolean)
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  n int;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  update public.kids set is_active = p_active where id = any(p_kid_ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.admin_move_kids(bigint[], bigint) from public, anon;
grant  execute on function public.admin_move_kids(bigint[], bigint) to authenticated;
revoke execute on function public.admin_set_kids_active(bigint[], boolean) from public, anon;
grant  execute on function public.admin_set_kids_active(bigint[], boolean) to authenticated;
