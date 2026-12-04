-- ============================================================
-- 0022: نقط فرق عدم التسجيل (5 أو 10) — الأدمن بيختار المخدومين بالاسم
--
-- القواعد:
--   - النقط 5 أو 10 بس
--   - بتتضاف لمخدوم ماسجلش حضور في الفعالية والتاريخ ده
--   - مرة واحدة بس لكل مخدوم في كل فعالية ويوم (unique index)
--   - الأدمن بس
-- ============================================================

-- 1) حقول جديدة على التعديلات اليدوية
alter table public.point_adjustments
  add column if not exists event_id     bigint references public.events(id) on delete cascade,
  add column if not exists service_date date,
  add column if not exists kind         text not null default 'manual'
    check (kind in ('manual', 'missed_registration'));

alter table public.point_adjustments
  add constraint missed_points_values
  check (kind <> 'missed_registration' or points in (5, 10));

alter table public.point_adjustments
  add constraint missed_points_fields
  check (kind <> 'missed_registration' or (event_id is not null and service_date is not null));

-- منع التكرار: مرة واحدة لكل مخدوم في كل فعالية ويوم
create unique index if not exists point_adjustments_missed_once
  on public.point_adjustments (kid_id, event_id, service_date)
  where kind = 'missed_registration';

-- 2) حالة كل مخدوم في فعالية ويوم: سجّل / اتضافله قبل كده / مفتوح
create or replace function public.missed_kids_status(p_event_id bigint, p_date date)
returns table (kid_id bigint, full_name text, class_name text, status text)
language sql stable security definer set search_path = ''
as $$
  select
    k.id,
    k.full_name,
    c.name,
    case
      when exists (
        select 1 from public.scans s
        where s.kid_id = k.id and s.event_id = p_event_id and s.service_date = p_date
      ) then 'registered'
      when exists (
        select 1 from public.point_adjustments a
        where a.kid_id = k.id and a.event_id = p_event_id
          and a.service_date = p_date and a.kind = 'missed_registration'
      ) then 'granted'
      else 'open'
    end as status
  from public.kids k
  join public.classes c on c.id = k.class_id
  where public.is_admin() and k.is_active
  order by c.name, k.full_name
$$;

-- 3) إضافة النقط للمخدومين اللي اختارهم الأدمن
create or replace function public.grant_missed_points(
  p_event_id bigint,
  p_date     date,
  p_kid_ids  bigint[],
  p_points   int
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kid     bigint;
  v_name    text;
  v_granted int := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  if p_points not in (5, 10) then
    raise exception 'النقط لازم تكون 5 أو 10';
  end if;
  if p_date is null or p_date > (now() at time zone 'Africa/Cairo')::date then
    raise exception 'التاريخ مش صح';
  end if;
  if not exists (select 1 from public.events where id = p_event_id) then
    raise exception 'الفعالية مش موجودة';
  end if;

  foreach v_kid in array coalesce(p_kid_ids, '{}') loop
    select k.full_name into v_name from public.kids k where k.id = v_kid;
    if not found then
      continue;
    end if;

    if exists (
      select 1 from public.scans s
      where s.kid_id = v_kid and s.event_id = p_event_id and s.service_date = p_date
    ) then
      v_skipped := v_skipped || jsonb_build_array(v_name || ' (سجّل حضور)');
      continue;
    end if;

    begin
      insert into public.point_adjustments
        (kid_id, points, reason, created_by, event_id, service_date, kind)
      values
        (v_kid, p_points, 'فرق عدم تسجيل', (select auth.uid()), p_event_id, p_date, 'missed_registration');
      v_granted := v_granted + 1;
    exception when unique_violation then
      v_skipped := v_skipped || jsonb_build_array(v_name || ' (اتضاف قبل كده)');
    end;
  end loop;

  return jsonb_build_object('granted', v_granted, 'skipped', v_skipped);
end;
$$;

revoke execute on function public.missed_kids_status(bigint, date) from public, anon;
grant  execute on function public.missed_kids_status(bigint, date) to authenticated;

revoke execute on function public.grant_missed_points(bigint, date, bigint[], int) from public, anon;
grant  execute on function public.grant_missed_points(bigint, date, bigint[], int) to authenticated;
