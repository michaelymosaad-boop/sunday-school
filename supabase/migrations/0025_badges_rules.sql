-- ============================================================
-- 0025: الشارات — تعريفات يدوية + قواعد تلقائية + دورات المواظبة
--
-- 1) تعريف الشارة (badge_defs): اسم + نوع (برونزية/فضية/ذهبية) + شهر (اختياري)
--    النوع إما:
--      manual : الأدمن يديها لمخدومين بإيده
--      rule   : بتتاخد أوتوماتيك لما المخدوم يحقق الشرط في الفترة:
--               mode 'all'   → يحضر كل الجلسات المجدولة (أو فعالية بعينها)
--               mode 'count' → يحضر عدد معين من الجلسات (أو فعالية بعينها)
--
-- 2) المواظبة الأساسية (تلقائية، من غير اسم، نوع بس) — دورات:
--    - شهر مكتمل (حضر كل الجلسات المجدولة فيه) = برونزية
--    - 3 شهور متتالية داخل الدورة = فضية (بتحل محل البرونزية في نفس الصف)
--    - 6 شهور متتالية داخل الدورة = ذهبية (بتحل محل الفضية)، وبعدها دورة جديدة من برونزية
--    - الشهر الناقص بيكسر الستريك: الدورة اللي جوه بتقف عند أعلى شارة وصل ليها،
--      والدورة الجديدة تبدأ ببرونزية من أول شهر مكتمل بعد الكسر
--    - الشارات اللي اتاخدت بتفضل، ومفيش حاجة بتتشال
--
-- ملاحظة: الشارات التلقائية بتتحسب من الحضور، فبتتعاد حسابها كل ما الحضور يتغير.
-- ============================================================

-- 1) تعريف الشارات
create table if not exists public.badge_defs (
  id            bigint generated always as identity primary key,
  name          text not null check (char_length(trim(name)) > 0),
  badge_type    text not null check (badge_type in ('bronze', 'silver', 'gold')),
  month_label   text,                                  -- اختياري: "نوفمبر ٢٠٢٦"
  kind          text not null check (kind in ('manual', 'rule')),
  rule_mode     text check (rule_mode in ('all', 'count')),
  rule_event_id bigint references public.events(id) on delete cascade,
  rule_min_count int,
  rule_from     date,
  rule_to       date,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  created_by    uuid references auth.users(id) on delete set null,
  check (
    kind = 'manual'
    or (
      rule_mode is not null
      and rule_from is not null
      and rule_to is not null
      and rule_to >= rule_from
      and (rule_mode = 'all' or (rule_min_count is not null and rule_min_count >= 1))
    )
  )
);

alter table public.badge_defs enable row level security;

-- صلاحيات الجدول (الـ RLS بيحدد مين يشوف إيه، بس الجدول نفسه لازم يكون متاح للـ authenticated)
grant select, insert, update, delete on public.badge_defs to authenticated;
grant usage, select on sequence public.badge_defs_id_seq to authenticated;

drop policy if exists badge_defs_read on public.badge_defs;
create policy badge_defs_read on public.badge_defs
  for select to authenticated using (public.is_staff());

drop policy if exists badge_defs_admin on public.badge_defs;
create policy badge_defs_admin on public.badge_defs
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 2) kid_badges: صفوف المواظبة التلقائية (بدورات) + اليدوية + القواعد
alter table public.kid_badges drop constraint if exists kid_badges_kid_id_badge_type_key;

-- الصفوف القديمة كلها كانت تلقائية وبتتحسب تاني من الحضور، فبنمسحها
delete from public.kid_badges;

alter table public.kid_badges add column if not exists def_id   bigint references public.badge_defs(id) on delete cascade;
alter table public.kid_badges add column if not exists source   text not null default 'auto'
  check (source in ('auto', 'manual', 'rule'));
alter table public.kid_badges add column if not exists cycle_no int;

alter table public.kid_badges drop constraint if exists kid_badges_shape;
alter table public.kid_badges add constraint kid_badges_shape check (
  (source = 'auto' and def_id is null and cycle_no is not null)
  or (source in ('manual', 'rule') and def_id is not null)
);

-- صف واحد لكل دورة مواظبة (الترقية بتغيّر نوع الصف نفسه)
create unique index if not exists kid_badges_auto_cycle_once
  on public.kid_badges (kid_id, cycle_no) where source = 'auto';

-- كل تعريف شارة مرة واحدة بس لكل مخدوم
create unique index if not exists kid_badges_def_once
  on public.kid_badges (kid_id, def_id) where def_id is not null;

-- 3) كل الشهور المكتملة للمخدوم — من كل الحضور مش آخر 8 شهور بس
create or replace function public.kid_complete_months(p_kid_id bigint)
returns table (month_start date)
language sql stable security definer set search_path = ''
as $$
  with
  relevant_months as (
    select distinct date_trunc('month', s.service_date)::date as month_start
    from public.scans s
    where s.kid_id = p_kid_id
  ),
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

-- 4) إعادة حساب دورات المواظبة للمخدوم
create or replace function public.recompute_auto_badges(p_kid_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r        record;
  v_prev   date := null;
  v_cycle  int := 0;
  v_pos    int := 0;
  v_tier   text;
begin
  delete from public.kid_badges where kid_id = p_kid_id and source = 'auto';

  for r in
    select km.month_start from public.kid_complete_months(p_kid_id) km order by km.month_start
  loop
    if v_prev is null or r.month_start <> (v_prev + interval '1 month')::date then
      -- بداية ستريك جديد (أول مرة أو بعد كسر)
      v_cycle := v_cycle + 1;
      v_pos := 1;
    elsif v_pos >= 6 then
      -- الدورة خلصت بذهبية، والستريك مستمر: دورة جديدة
      v_cycle := v_cycle + 1;
      v_pos := 1;
    else
      v_pos := v_pos + 1;
    end if;

    v_prev := r.month_start;
    v_tier := case when v_pos >= 6 then 'gold' when v_pos >= 3 then 'silver' else 'bronze' end;

    insert into public.kid_badges (kid_id, badge_type, source, cycle_no, awarded_at)
    values (p_kid_id, v_tier, 'auto', v_cycle, r.month_start::timestamptz)
    on conflict (kid_id, cycle_no) where source = 'auto'
    do update set badge_type = excluded.badge_type;
  end loop;
end;
$$;

-- 5) تقييم القواعد التلقائية للمخدوم
create or replace function public.eval_badge_rules(p_kid_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  d       public.badge_defs;
  v_ok    boolean;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  for d in
    select * from public.badge_defs where kind = 'rule' and active
  loop
    continue when d.rule_to > v_today;                       -- الفترة لسه ماخلصتش
    continue when exists (
      select 1 from public.kid_badges kb where kb.kid_id = p_kid_id and kb.def_id = d.id
    );

    if d.rule_mode = 'count' then
      select count(*) >= d.rule_min_count into v_ok
      from (
        select distinct s.event_id, s.service_date
        from public.scans s
        where s.kid_id = p_kid_id
          and s.service_date between d.rule_from and d.rule_to
          and (d.rule_event_id is null or s.event_id = d.rule_event_id)
      ) x;
    else
      -- mode 'all': كل الجلسات المجدولة في الفترة (أو الفعالية دي) اتحضرت
      select (count(*) > 0 and bool_and(exists (
        select 1 from public.scans s
        where s.kid_id = p_kid_id
          and s.event_id = sd.event_id
          and s.service_date = sd.event_day
      ))) into v_ok
      from (
        select sed.event_id, sed.event_day
        from generate_series(
               date_trunc('month', d.rule_from::timestamp),
               d.rule_to::timestamp,
               interval '1 month') gs
        cross join lateral public.scheduled_event_days(gs::date) sed
        where sed.event_day between d.rule_from and d.rule_to
          and (d.rule_event_id is null or sed.event_id = d.rule_event_id)
      ) sd;
    end if;

    if coalesce(v_ok, false) then
      insert into public.kid_badges (kid_id, badge_type, source, def_id, awarded_at)
      values (p_kid_id, d.badge_type, 'rule', d.id, now())
      on conflict do nothing;
    end if;
  end loop;
end;
$$;

-- 6) نقطة الدخول: بتتنادى بعد أي إضافة أو مسح حضور
drop trigger if exists trg_scan_badges on public.scans;
drop function if exists public.after_scan_check_badges();

create or replace function public.check_and_award_badges(p_kid_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.kids where id = p_kid_id) then
    return;
  end if;
  perform public.recompute_auto_badges(p_kid_id);
  perform public.eval_badge_rules(p_kid_id);
end;
$$;

create or replace function public.after_scan_change_badges()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.check_and_award_badges(
    case when TG_OP = 'DELETE' then OLD.kid_id else NEW.kid_id end
  );
  return null;
end;
$$;

drop trigger if exists trg_scan_badges_change on public.scans;
create trigger trg_scan_badges_change
  after insert or delete on public.scans
  for each row execute function public.after_scan_change_badges();

-- 7) الأدمن: إنشاء/تفعيل التعريفات عن طريق الجدول (RLS) — وإعطاء الشارة اليدوية هنا
create or replace function public.badge_award(p_def_id bigint, p_kid_ids bigint[])
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  v_def public.badge_defs;
  v_kid bigint;
  v_n   int := 0;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  select * into v_def from public.badge_defs where id = p_def_id and kind = 'manual' and active;
  if not found then
    raise exception 'الشارة مش موجودة أو مش يدوية';
  end if;

  foreach v_kid in array coalesce(p_kid_ids, '{}') loop
    insert into public.kid_badges (kid_id, badge_type, source, def_id, awarded_at)
    values (v_kid, v_def.badge_type, 'manual', v_def.id, now())
    on conflict do nothing;
    if found then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.badge_award(bigint, bigint[]) from public, anon;
grant  execute on function public.badge_award(bigint, bigint[]) to authenticated;

-- 8) عرض الشارات للمخدوم (بالـ device) وللأدمن/الخادم
drop function if exists public.my_badges(text);
create or replace function public.my_badges(p_device_id text)
returns table (id bigint, badge_type text, source text, name text, month_label text, awarded_at timestamptz, cycle_no int)
language sql stable security definer set search_path = ''
as $$
  select kb.id, kb.badge_type, kb.source, bd.name, bd.month_label, kb.awarded_at, kb.cycle_no
  from public.kid_badges kb
  join public.device_identities di on di.kid_id = kb.kid_id
  left join public.badge_defs bd on bd.id = kb.def_id
  where di.device_id = p_device_id
  order by case kb.badge_type when 'gold' then 1 when 'silver' then 2 else 3 end, kb.awarded_at;
$$;
revoke execute on function public.my_badges(text) from public;
grant execute on function public.my_badges(text) to anon, authenticated;

drop function if exists public.all_kid_badges();
create or replace function public.admin_badge_awards()
returns table (id bigint, kid_id bigint, full_name text, class_name text, badge_type text, source text, name text, month_label text, awarded_at timestamptz, cycle_no int)
language sql stable security definer set search_path = ''
as $$
  select kb.id, kb.kid_id, k.full_name, cl.name, kb.badge_type, kb.source,
         bd.name, bd.month_label, kb.awarded_at, kb.cycle_no
  from public.kid_badges kb
  join public.kids k on k.id = kb.kid_id
  join public.classes cl on cl.id = k.class_id
  left join public.badge_defs bd on bd.id = kb.def_id
  where public.is_staff()
  order by k.full_name, kb.awarded_at;
$$;
revoke execute on function public.admin_badge_awards() from public, anon;
grant execute on function public.admin_badge_awards() to authenticated;

-- 9) إعادة الحساب لكل المخدوملين الموجودين دلوقتي
do $$
declare
  v_kid bigint;
begin
  for v_kid in select id from public.kids where is_active loop
    perform public.check_and_award_badges(v_kid);
  end loop;
end;
$$;
