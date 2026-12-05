-- ============================================================
-- 0026: فترات النقط — الأدمن بيحدد الفترة (اسم + تاريخ بداية) وبيختار الجلسات اللي تدخلها
--
-- القواعد:
--   - فترة واحدة مفتوحة في أي وقت (اللي ليها ends_on = null)
--   - الجلسة = (فعالية + تاريخ خدمة)، وكل جلسة في فترة واحدة بس
--   - الجلسات الجديدة بتتضاف أوتوماتيك للفترة المفتوحة، والأدمن يقدر يشيلها (excluded)
--   - النقط بتتحسب للجلسات المضافة وغير المستبعدة في الفترة
--   - التعديلات اليدوية (من غير فعالية) بتتحسب بتاريخ إنشائها داخل الفترة
--   - مفيش حاجة بتتمسح: الحضور والشارات والتاريخ زي ما هم
-- ============================================================

-- 1) الفترات
create table if not exists public.point_periods (
  id          bigserial primary key,
  name        text not null check (char_length(trim(name)) > 0),
  starts_on   date not null,
  ends_on     date,                              -- null = الفترة مفتوحة
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users(id) on delete set null,
  check (ends_on is null or ends_on >= starts_on)
);

-- فترة مفتوحة واحدة بس
create unique index if not exists point_periods_one_open
  on public.point_periods ((ends_on is null))
  where ends_on is null;

-- 2) الجلسات المضافة لكل فترة
create table if not exists public.period_sessions (
  event_id     bigint not null references public.events(id) on delete cascade,
  service_date date not null,
  period_id    bigint not null references public.point_periods(id) on delete cascade,
  excluded     boolean not null default false,   -- الأدمن شالها من الفترة
  primary key (event_id, service_date)
);

alter table public.point_periods  enable row level security;
alter table public.period_sessions enable row level security;

-- صلاحيات الجدول للقراءة (الكتابة كلها عن طريق الدوال)
grant select on public.point_periods to authenticated;
grant select on public.period_sessions to authenticated;

drop policy if exists point_periods_read on public.point_periods;
create policy point_periods_read on public.point_periods
  for select to authenticated using (public.is_staff());

drop policy if exists period_sessions_read on public.period_sessions;
create policy period_sessions_read on public.period_sessions
  for select to authenticated using (public.is_staff());
-- الكتابة كلها عن طريق الدوال تحت (الأدمن بس)

-- 3) الفترة المفتوحة
create or replace function public.open_period_id()
returns bigint
language sql stable security definer set search_path = ''
as $$
  select id from public.point_periods where ends_on is null
$$;

-- 4) الجلسة الجديدة بتدخل الفترة المفتوحة أوتوماتيك
create or replace function public.tg_join_open_period()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_pid bigint;
begin
  if new.event_id is null or new.service_date is null then
    return new;
  end if;

  v_pid := public.open_period_id();
  if v_pid is not null then
    insert into public.period_sessions (event_id, service_date, period_id)
    values (new.event_id, new.service_date, v_pid)
    on conflict (event_id, service_date) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_scans_join_period on public.scans;
create trigger trg_scans_join_period
  after insert on public.scans
  for each row execute function public.tg_join_open_period();

drop trigger if exists trg_adj_join_period on public.point_adjustments;
create trigger trg_adj_join_period
  after insert on public.point_adjustments
  for each row execute function public.tg_join_open_period();

-- 5) نقط كل مخدوم في فترة معينة (أساس الترتيب ومجموع الفترة)
create or replace function public.period_points_by_kid(p_period_id bigint)
returns table (kid_id bigint, points bigint)
language sql stable security definer set search_path = ''
as $$
  with p as (
    select id, starts_on, ends_on from public.point_periods where id = p_period_id
  ),
  sess as (
    select ps.event_id, ps.service_date
    from public.period_sessions ps
    where ps.period_id = p_period_id and not ps.excluded
  ),
  from_sessions as (
    select s.kid_id, s.points
    from public.scans s
    join sess on sess.event_id = s.event_id and sess.service_date = s.service_date
    union all
    select a.kid_id, a.points
    from public.point_adjustments a
    join sess on sess.event_id = a.event_id and sess.service_date = a.service_date
    where a.kind = 'missed_registration'
  ),
  manual as (
    select a.kid_id, a.points
    from public.point_adjustments a
    cross join p
    where a.kind = 'manual'
      and (a.created_at at time zone 'Africa/Cairo')::date >= p.starts_on
      and (p.ends_on is null or (a.created_at at time zone 'Africa/Cairo')::date <= p.ends_on)
  )
  select x.kid_id, sum(x.points)::bigint
  from (
    select * from from_sessions
    union all
    select * from manual
  ) x
  group by x.kid_id
$$;

-- الـ view بتناديها بصلاحية المستخدم، فلازم تكون متاحة (الدالة نفسها بتجيب نقط الفترة، والترتيب عام أصلاً)
grant execute on function public.period_points_by_kid(bigint) to anon, authenticated;

-- 6) الترتيب: النقط للفترة المفتوحة بس
create or replace view public.public_leaderboard as
select
  k.id            as kid_id,
  k.full_name,
  case when public.is_admin() then k.photo_url end as photo_url,
  c.name          as class_name,
  coalesce(pp.points, 0)::bigint as total_points
from public.kids k
join public.classes c on c.id = k.class_id
left join public.period_points_by_kid(public.open_period_id()) pp on pp.kid_id = k.id
where k.is_active;

grant select on public.public_leaderboard to anon, authenticated;

-- 7) مجموع نقط فترة (للعرض في الإعدادات)
create or replace function public.period_points_total(p_period_id bigint)
returns int
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(points), 0)::int from public.period_points_by_kid(p_period_id)
$$;

revoke execute on function public.period_points_total(bigint) from public, anon;
grant  execute on function public.period_points_total(bigint) to authenticated;

-- 8) الجلسات اللي ممكن تتضاف لفترة (من تاريخ معين) — الأدمن بس
create or replace function public.period_candidate_sessions(p_from date)
returns table (event_id bigint, event_name text, service_date date, period_id bigint, excluded boolean)
language sql stable security definer set search_path = ''
as $$
  with sess as (
    select s.event_id, s.service_date from public.scans s
    union
    select a.event_id, a.service_date from public.point_adjustments a where a.event_id is not null
  )
  select sess.event_id, e.name, sess.service_date, ps.period_id, ps.excluded
  from sess
  join public.events e on e.id = sess.event_id
  left join public.period_sessions ps
    on ps.event_id = sess.event_id and ps.service_date = sess.service_date
  where public.is_admin() and sess.service_date >= p_from
  order by sess.service_date desc, e.name
$$;

revoke execute on function public.period_candidate_sessions(date) from public, anon;
grant  execute on function public.period_candidate_sessions(date) to authenticated;

-- 9) بدء فترة جديدة: بتقفل اللي قبلها، وبتضيف الجلسات اللي الأدمن اختارها
create or replace function public.period_start(p_name text, p_starts_on date, p_sessions jsonb)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_open     public.point_periods;
  v_new      bigint;
  v_item     jsonb;
  v_selected jsonb := coalesce(p_sessions, '[]'::jsonb);
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  if nullif(trim(coalesce(p_name, '')), '') is null then
    raise exception 'لازم اسم للفترة';
  end if;
  if p_starts_on is null then
    raise exception 'لازم تاريخ بداية';
  end if;

  select * into v_open from public.point_periods where ends_on is null;
  if found then
    if p_starts_on <= v_open.starts_on then
      raise exception 'تاريخ بداية الفترة الجديدة لازم يكون بعد بداية الفترة الحالية';
    end if;
    update public.point_periods set ends_on = p_starts_on - 1 where id = v_open.id;

    -- الجلسات بعد التاريخ ده في الفترة القديمة اللي مش مختارة تتشال منها
    delete from public.period_sessions ps
    where ps.period_id = v_open.id
      and ps.service_date >= p_starts_on
      and not exists (
        select 1 from jsonb_array_elements(v_selected) e(value)
        where (e.value->>'event_id')::bigint = ps.event_id
          and (e.value->>'service_date')::date = ps.service_date
      );
  end if;

  insert into public.point_periods (name, starts_on, created_by)
  values (trim(p_name), p_starts_on, (select auth.uid()))
  returning id into v_new;

  for v_item in select e.value from jsonb_array_elements(v_selected) e(value) loop
    insert into public.period_sessions (event_id, service_date, period_id, excluded)
    values ((v_item->>'event_id')::bigint, (v_item->>'service_date')::date, v_new, false)
    on conflict (event_id, service_date)
    do update set period_id = excluded.period_id, excluded = false;
  end loop;

  return v_new;
end;
$$;

revoke execute on function public.period_start(text, date, jsonb) from public, anon;
grant  execute on function public.period_start(text, date, jsonb) to authenticated;

-- 10) تعديل اسم/تاريخ فترة
create or replace function public.period_update(p_id bigint, p_name text, p_starts_on date)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  if exists (
    select 1 from public.point_periods o
    where o.id <> p_id
      and o.starts_on < p_starts_on
      and (o.ends_on is null or o.ends_on >= p_starts_on)
  ) then
    raise exception 'التاريخ بيتداخل مع فترة تانية';
  end if;

  update public.point_periods
  set name = trim(p_name), starts_on = p_starts_on
  where id = p_id
    and (ends_on is null or p_starts_on <= ends_on);
  if not found then
    raise exception 'الفترة مش موجودة أو التاريخ مش صح';
  end if;
end;
$$;

revoke execute on function public.period_update(bigint, text, date) from public, anon;
grant  execute on function public.period_update(bigint, text, date) to authenticated;

-- 11) شيل جلسة من الفترة أو رجّعها (الأدمن بس)
create or replace function public.period_set_excluded(p_event_id bigint, p_date date, p_excluded boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  update public.period_sessions
  set excluded = p_excluded
  where event_id = p_event_id and service_date = p_date;
  if not found then
    raise exception 'الجلسة دي مش في فترة';
  end if;
end;
$$;

revoke execute on function public.period_set_excluded(bigint, date, boolean) from public, anon;
grant  execute on function public.period_set_excluded(bigint, date, boolean) to authenticated;

-- 12) ضيف جلسة للفترة المفتوحة (الأدمن بس)
create or replace function public.period_add_session(p_event_id bigint, p_date date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_pid bigint;
begin
  if not public.is_admin() then
    raise exception 'للأدمن بس';
  end if;
  v_pid := public.open_period_id();
  if v_pid is null then
    raise exception 'مفيش فترة مفتوحة';
  end if;

  update public.period_sessions
  set excluded = false
  where event_id = p_event_id and service_date = p_date and period_id = v_pid;
  if found then
    return;
  end if;

  insert into public.period_sessions (event_id, service_date, period_id)
  values (p_event_id, p_date, v_pid)
  on conflict (event_id, service_date) do nothing;
  if not found then
    raise exception 'الجلسة دي في فترة تانية';
  end if;
end;
$$;

revoke execute on function public.period_add_session(bigint, date) from public, anon;
grant  execute on function public.period_add_session(bigint, date) to authenticated;
