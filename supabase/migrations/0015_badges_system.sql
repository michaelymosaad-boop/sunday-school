-- ============================================================
-- 0015: نظام الشارات (Badges)
--
-- الشارات الثابتة:
--   برونزية: حضور كل الفعاليات المجدولة في شهر تقويمي كامل (شهر 1)
--   فضية:   3 أشهر متتالية
--   ذهبية:  6 أشهر متتالية
--
-- المنطق:
--   "شهر مكتمل" = المخدوم حضر كل يوم فيه فعالية مجدولة في الشهر ده
--   بيتراجع أوتوماتيك بعد كل scan
-- ============================================================

-- ============================================================
-- 1. جدول kid_badges: سجل منح الشارات (يمنع التكرار)
-- ============================================================
create table if not exists public.kid_badges (
  id          bigint generated always as identity primary key,
  kid_id      bigint not null references public.kids(id) on delete cascade,
  badge_type  text not null check (badge_type in ('bronze', 'silver', 'gold')),
  awarded_at  timestamptz not null default now(),
  note        text,                            -- اختياري: "يناير-مارس 2026"
  unique (kid_id, badge_type)                  -- كل مخدوم يأخذ كل شارة مرة واحدة بس
);

alter table public.kid_badges enable row level security;

drop policy if exists kid_badges_read_staff on public.kid_badges;
create policy kid_badges_read_staff on public.kid_badges
  for select to authenticated using (true);

drop policy if exists kid_badges_admin on public.kid_badges;
create policy kid_badges_admin on public.kid_badges
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ============================================================
-- 2. دالة: scheduled_event_days(month date)
--    بترجع كل يوم فيه فعالية مجدولة في الشهر ده
--    (بتستخدم event_versions + weekdays/dates)
-- ============================================================
create or replace function public.scheduled_event_days(p_month date)
returns table (event_id bigint, event_day date)
language sql stable security definer set search_path = ''
as $$
  with
  month_days as (
    select generate_series(
      date_trunc('month', p_month)::date,
      (date_trunc('month', p_month) + interval '1 month - 1 day')::date,
      interval '1 day'
    )::date as day
  ),
  active_events as (
    select e.id as event_id
    from public.events e
    where e.is_active
  )
  select
    ae.event_id,
    md.day as event_day
  from active_events ae
  cross join month_days md
  -- lateral: بيجيب النسخة السارية في اليوم ده لكل فعالية
  join lateral (
    select v.kind, v.weekdays, v.dates
    from public.event_versions v
    where v.event_id = ae.event_id
      and v.effective_from <= md.day
    order by v.effective_from desc
    limit 1
  ) ver on true
  where (
    (ver.kind = 'weekly' and extract(dow from md.day)::smallint = any(ver.weekdays))
    or
    (ver.kind in ('once','dates') and md.day = any(ver.dates))
  )
  order by md.day;
$$;

-- ============================================================
-- 3. دالة: kid_complete_months(p_kid_id)
--    بترجع كل شهر اكتمل فيه حضور المخدوم
--    (حضر كل الفعاليات المجدولة في الشهر ده)
-- ============================================================
create or replace function public.kid_complete_months(p_kid_id bigint)
returns table (month_start date)
language sql stable security definer set search_path = ''
as $$
  with
  -- كل الأشهر اللي فيها scans للمخدوم ده (+ الأشهر السابقة لحد 6)
  relevant_months as (
    select distinct date_trunc('month', s.service_date)::date as month_start
    from public.scans s
    where s.kid_id = p_kid_id
      and s.service_date >= (now() at time zone 'Africa/Cairo')::date - interval '8 months'
  ),
  -- لكل شهر: عدد الأيام المجدولة vs عدد أيام الحضور
  month_stats as (
    select
      rm.month_start,
      count(distinct sed.event_day) as scheduled_days,
      count(distinct s.service_date) as attended_days
    from relevant_months rm
    cross join lateral public.scheduled_event_days(rm.month_start) sed
    left join public.scans s
      on s.kid_id = p_kid_id
      and s.service_date = sed.event_day
    group by rm.month_start
  )
  select ms.month_start
  from month_stats ms
  where ms.scheduled_days > 0
    and ms.attended_days >= ms.scheduled_days
  order by ms.month_start;
$$;

-- ============================================================
-- 4. دالة: check_and_award_badges(p_kid_id)
--    بتفحص الأشهر المكتملة وتمنح الشارات المستحقة
-- ============================================================
create or replace function public.check_and_award_badges(p_kid_id bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_months     date[];
  v_count      int;
  v_max_streak int := 0;
  v_streak     int := 0;
  v_i          int;
  v_note_b     text;
  v_note_s     text;
  v_note_g     text;
begin
  -- جيب كل الأشهر المكتملة مرتبة
  select array_agg(month_start order by month_start)
  into v_months
  from public.kid_complete_months(p_kid_id);

  if v_months is null or array_length(v_months, 1) = 0 then
    return;
  end if;

  v_count := array_length(v_months, 1);

  -- احسب أطول streak متتالي
  v_streak := 1;
  v_max_streak := 1;
  for v_i in 2..v_count loop
    if v_months[v_i] = v_months[v_i-1] + interval '1 month' then
      v_streak := v_streak + 1;
    else
      v_streak := 1;
    end if;
    if v_streak > v_max_streak then
      v_max_streak := v_streak;
    end if;
  end loop;

  -- شارة برونزية: شهر واحد مكتمل على الأقل
  if v_count >= 1 then
    v_note_b := to_char(v_months[v_count], 'Month YYYY');
    insert into public.kid_badges (kid_id, badge_type, note)
    values (p_kid_id, 'bronze', v_note_b)
    on conflict (kid_id, badge_type) do nothing;
  end if;

  -- شارة فضية: 3 أشهر متتالية
  if v_max_streak >= 3 then
    -- ابحث عن أول streak بـ 3
    v_streak := 1;
    for v_i in 2..v_count loop
      if v_months[v_i] = v_months[v_i-1] + interval '1 month' then
        v_streak := v_streak + 1;
        if v_streak = 3 then
          v_note_s := to_char(v_months[v_i-2], 'MM/YYYY') || ' → ' || to_char(v_months[v_i], 'MM/YYYY');
          exit;
        end if;
      else
        v_streak := 1;
      end if;
    end loop;
    insert into public.kid_badges (kid_id, badge_type, note)
    values (p_kid_id, 'silver', v_note_s)
    on conflict (kid_id, badge_type) do nothing;
  end if;

  -- شارة ذهبية: 6 أشهر متتالية
  if v_max_streak >= 6 then
    v_streak := 1;
    for v_i in 2..v_count loop
      if v_months[v_i] = v_months[v_i-1] + interval '1 month' then
        v_streak := v_streak + 1;
        if v_streak = 6 then
          v_note_g := to_char(v_months[v_i-5], 'MM/YYYY') || ' → ' || to_char(v_months[v_i], 'MM/YYYY');
          exit;
        end if;
      else
        v_streak := 1;
      end if;
    end loop;
    insert into public.kid_badges (kid_id, badge_type, note)
    values (p_kid_id, 'gold', v_note_g)
    on conflict (kid_id, badge_type) do nothing;
  end if;
end;
$$;

-- ============================================================
-- 5. Trigger: بعد كل scan جديد → افحص الشارات للمخدوم
-- ============================================================
create or replace function public.after_scan_check_badges()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.check_and_award_badges(NEW.kid_id);
  return NEW;
end;
$$;

drop trigger if exists trg_scan_badges on public.scans;
create trigger trg_scan_badges
  after insert on public.scans
  for each row execute function public.after_scan_check_badges();

-- ============================================================
-- 6. RPC: my_badges() — للمخدوم يشوف شاراته (بـ device_id)
-- ============================================================
create or replace function public.my_badges(p_device_id text)
returns table (badge_type text, awarded_at timestamptz, note text)
language sql stable security definer set search_path = ''
as $$
  select kb.badge_type, kb.awarded_at, kb.note
  from public.kid_badges kb
  join public.device_identities di on di.kid_id = kb.kid_id
  where di.device_id = p_device_id
  order by
    case kb.badge_type when 'gold' then 1 when 'silver' then 2 when 'bronze' then 3 end;
$$;
revoke execute on function public.my_badges(text) from public;
grant execute on function public.my_badges(text) to anon, authenticated;

-- ============================================================
-- 7. RPC: all_kid_badges() — للأدمن يشوف كل الشارات
-- ============================================================
create or replace function public.all_kid_badges()
returns table (kid_id bigint, full_name text, class_name text, badge_type text, awarded_at timestamptz, note text)
language sql stable security definer set search_path = ''
as $$
  select kb.kid_id, k.full_name, cl.name as class_name,
         kb.badge_type, kb.awarded_at, kb.note
  from public.kid_badges kb
  join public.kids k on k.id = kb.kid_id
  join public.classes cl on cl.id = k.class_id
  order by
    case kb.badge_type when 'gold' then 1 when 'silver' then 2 when 'bronze' then 3 end,
    k.full_name;
$$;
revoke execute on function public.all_kid_badges() from public, anon;
grant execute on function public.all_kid_badges() to authenticated;

-- ============================================================
-- 8. شغّل المراجعة على كل المخدومين الموجودين دلوقتي
-- ============================================================
do $$
declare
  v_kid_id bigint;
begin
  for v_kid_id in select id from public.kids where is_active loop
    perform public.check_and_award_badges(v_kid_id);
  end loop;
end;
$$;
