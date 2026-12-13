-- 0041: ترتيب التابات بيتحفظ على الحساب (مش على الجهاز)
-- شكل البيانات: {"admin": ["home","kids",...], "servant": ["home",...]}

alter table public.profiles add column if not exists tab_order jsonb not null default '{}'::jsonb;

create or replace function public.set_my_tab_order(p_area text, p_order jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_area not in ('admin', 'servant') then
    raise exception 'المنطقة دي مش معروفة';
  end if;
  if jsonb_typeof(p_order) <> 'array' then
    raise exception 'الترتيب لازم يكون قايمة';
  end if;
  update public.profiles
    set tab_order = jsonb_set(coalesce(tab_order, '{}'::jsonb), array[p_area], p_order)
    where id = (select auth.uid());
end;
$$;
revoke execute on function public.set_my_tab_order(text, jsonb) from public, anon;
grant  execute on function public.set_my_tab_order(text, jsonb) to authenticated;
