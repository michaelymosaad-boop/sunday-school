-- ============================================================
-- 0062: نصوص رسايل واتساب قابلة للتعديل
-- - جدول نصوص ثابتة لكل نوع رسالة (ترحيب / بعد الحضور / نتيجة الأسبوع)
-- - المتغيرات بين {} وبتتملى وقت التجهيز
-- - الأدمن وخادم الأدمن وأي خادم بصلاحية settings_page = direct يقدروا يعدّلوا
-- - الباقيين يشوفوا النصوص بس
-- - أي تجهيز جديد (أو زرار اعتماد/تجهيز) بيحدّث المسودات اللي لسه ما اتبعتتش
-- - بنشيل فلتر "أرسل من"، والواتساب بيختاره الموبايل وقت الضغط
-- شغّل الملف ده في Supabase SQL Editor بعد 0061.
-- ============================================================

-- ---------- 1) جدول النصوص ----------
create table if not exists public.whatsapp_message_templates (
  kind text primary key
    check (kind in ('welcome', 'attendance', 'weekly_top', 'weekly_rest')),
  body text not null check (length(trim(body)) > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.whatsapp_message_templates enable row level security;
-- مفيش policies مباشرة: القراءة بدالة، والكتابة بدالة

insert into public.whatsapp_message_templates (kind, body) values
  ('welcome',
   'أهلًا بحضرتك، تم تسجيل {name} في خدمة مدارس الأحد.' || E'\n' ||
   'كود دخول الطفل الثابت: {code}' || E'\n' ||
   'يرجى الاحتفاظ به لاستخدامه عند الحاجة.'),
  ('attendance',
   'تم اعتماد حضور {name} في {event} يوم {date}، وحصل على {points} نقطة. ربنا يبارك خدمته!'),
  ('weekly_top',
   'مبروك لابنكم {name}! مركزه هذا الأسبوع {class_rank} في فصله و{service_rank} على مستوى الخدمة. ربنا يبارك تعبه!'),
  ('weekly_rest',
   'ترتيب {name} هذا الأسبوع: {class_rank} في فصله و{service_rank} على مستوى الخدمة. شكرًا لاجتهاده، إنت قدها والأسبوع الجاي فرصة جديدة!')
on conflict (kind) do nothing;

-- ---------- 2) تركيب النص بالمتغيرات ----------
create or replace function public.render_whatsapp_template(p_kind text, p_vars jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_body text;
  r record;
begin
  select t.body into v_body
  from public.whatsapp_message_templates t
  where t.kind = p_kind;

  if v_body is null then
    raise exception 'نص الرسالة مش موجود: %', p_kind;
  end if;

  for r in select key, value from jsonb_each_text(coalesce(p_vars, '{}'::jsonb)) loop
    v_body := replace(v_body, '{' || r.key || '}', coalesce(r.value, ''));
  end loop;

  return v_body;
end;
$$;

revoke all on function public.render_whatsapp_template(text, jsonb) from public, anon, authenticated;

-- ---------- 3) قراءة النصوص (لأي خادم staff) ----------
create or replace function public.whatsapp_templates_list()
returns table(kind text, body text, can_edit boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select t.kind, t.body,
    (public.is_admin() or coalesce(public.my_permission('settings_page'), 'none') = 'direct')
  from public.whatsapp_message_templates t
  where public.is_staff()
  order by array_position(array['welcome', 'attendance', 'weekly_top', 'weekly_rest'], t.kind);
$$;

revoke all on function public.whatsapp_templates_list() from public, anon;
grant execute on function public.whatsapp_templates_list() to authenticated;

-- ---------- 4) حفظ نص (أدمن أو صلاحية settings_page direct) ----------
create or replace function public.save_whatsapp_template(p_kind text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (
    public.is_admin()
    or coalesce(public.my_permission('settings_page'), 'none') = 'direct'
  ) then
    raise exception 'مش مسموحلك تعدّل نصوص الرسايل';
  end if;

  if p_kind not in ('welcome', 'attendance', 'weekly_top', 'weekly_rest') then
    raise exception 'نوع الرسالة مش صحيح';
  end if;

  if length(trim(coalesce(p_body, ''))) < 5 then
    raise exception 'النص فاضي';
  end if;

  if length(p_body) > 1000 then
    raise exception 'النص طويل جدًا (الحد 1000 حرف)';
  end if;

  update public.whatsapp_message_templates
  set body = p_body,
      updated_at = now(),
      updated_by = (select auth.uid())
  where kind = p_kind;

  return jsonb_build_object('type', 'ok');
end;
$$;

revoke all on function public.save_whatsapp_template(text, text) from public, anon;
grant execute on function public.save_whatsapp_template(text, text) to authenticated;

-- ---------- 5) تسجيل الإرسال: الواتساب بقى بيتختار من الموبايل ----------
alter table public.whatsapp_message_outbox
  drop constraint if exists whatsapp_message_outbox_sent_app_check;
alter table public.whatsapp_message_outbox
  add constraint whatsapp_message_outbox_sent_app_check
  check (sent_app in ('normal', 'business', 'unknown'));

create or replace function public.mark_whatsapp_sent(p_id bigint, p_app text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
begin
  if not (
    public.is_admin()
    or coalesce(public.my_permission('messages'), 'none') in ('direct', 'approve')
  ) then
    raise exception 'مش مسموحلك تسجّل رسائل واتساب';
  end if;
  if p_app not in ('normal', 'business', 'unknown') then
    raise exception 'نوع الواتساب مش صحيح';
  end if;

  select display_name into v_name from public.profiles where id = (select auth.uid());

  update public.whatsapp_message_outbox
  set status = 'sent',
      sent_at = now(),
      sent_by = (select auth.uid()),
      sent_by_name = coalesce(v_name, ''),
      sent_app = p_app
  where id = p_id and status = 'ready';

  if not found then
    raise exception 'الرسالة دي اتبعتت قبل كده أو مش موجودة';
  end if;

  return jsonb_build_object('type', 'ok');
end;
$$;

revoke execute on function public.mark_whatsapp_sent(bigint, text) from public, anon;
grant  execute on function public.mark_whatsapp_sent(bigint, text) to authenticated;

-- ---------- 6) تجهيز رسائل الترحيب (نفس المنطق، النص من الجدول) ----------
create or replace function public.prepare_welcome_whatsapp_messages()
returns table(prepared_count integer, missing_phone_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prepared integer := 0;
  v_missing integer := 0;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;

  delete from public.whatsapp_message_outbox m
  where m.kind = 'welcome' and m.status = 'ready'
    and not exists (
      select 1 from public.kid_details d
      where d.kid_id = m.kid_id and nullif(trim(d.phone), '') is not null
    );

  -- تحديث المسودات اللي لسه ما اتبعتتش (اسم / كود / رقم / نص جديد)
  update public.whatsapp_message_outbox m
  set recipient_name = k.full_name,
      recipient_phone = d.phone,
      message = public.render_whatsapp_template('welcome',
        jsonb_build_object('name', k.full_name, 'code', k.short_code))
  from public.kids k
  join public.kid_details d on d.kid_id = k.id
  where m.kind = 'welcome'
    and m.status = 'ready'
    and m.kid_id = k.id
    and k.is_active
    and nullif(trim(d.phone), '') is not null;

  insert into public.whatsapp_message_outbox
    (kind, kid_id, recipient_name, recipient_phone, message, created_by)
  select
    'welcome', k.id, k.full_name, trim(d.phone),
    public.render_whatsapp_template('welcome',
      jsonb_build_object('name', k.full_name, 'code', k.short_code)),
    (select auth.uid())
  from public.kids k
  join public.kid_details d on d.kid_id = k.id
  where k.is_active
    and nullif(trim(d.phone), '') is not null
    and not exists (
      select 1 from public.whatsapp_message_outbox m
      where m.kind = 'welcome' and m.kid_id = k.id
    )
  on conflict do nothing;

  get diagnostics v_prepared = row_count;

  select count(*)::integer into v_missing
  from public.kids k
  left join public.kid_details d on d.kid_id = k.id
  where k.is_active and nullif(trim(d.phone), '') is null;

  return query select v_prepared, v_missing;
end;
$$;

revoke all on function public.prepare_welcome_whatsapp_messages() from public, anon;
grant execute on function public.prepare_welcome_whatsapp_messages() to authenticated;

-- ---------- 7) اعتماد الحضور وتجهيز رسائله ----------
create or replace function public.finalize_attendance_whatsapp_messages(
  p_event_id bigint,
  p_service_date date
)
returns table(scan_count integer, prepared_count integer, missing_phone_count integer, already_finalized boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.events;
  v_scans integer := 0;
  v_prepared integer := 0;
  v_missing integer := 0;
  v_already boolean := false;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_time time := (now() at time zone 'Africa/Cairo')::time;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  if p_service_date is null or p_service_date > v_today then
    raise exception 'تاريخ الحضور غير صالح';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found then
    raise exception 'الفعالية غير موجودة';
  end if;
  if p_service_date = v_today and v_event.end_time is not null and v_time <= v_event.end_time then
    raise exception 'لا يمكن اعتماد الحضور قبل نهاية الفعالية';
  end if;

  delete from public.whatsapp_message_outbox m
  where m.kind = 'attendance' and m.status = 'ready'
    and m.event_id = p_event_id and m.service_date = p_service_date
    and not exists (
      select 1 from public.kid_details d
      where d.kid_id = m.kid_id and nullif(trim(d.phone), '') is not null
    );

  select count(*)::integer into v_scans
  from public.scans s
  where s.event_id = p_event_id and s.service_date = p_service_date;

  select exists (
    select 1 from public.attendance_finalizations f
    where f.event_id = p_event_id and f.service_date = p_service_date
  ) into v_already;

  insert into public.attendance_finalizations(event_id, service_date, finalized_by)
  values (p_event_id, p_service_date, (select auth.uid()))
  on conflict (event_id, service_date) do nothing;

  -- تحديث المسودات اللي لسه ما اتبعتتش
  update public.whatsapp_message_outbox m
  set recipient_name = k.full_name,
      recipient_phone = trim(d.phone),
      message = public.render_whatsapp_template('attendance',
        jsonb_build_object(
          'name', k.full_name,
          'event', v_event.name,
          'date', to_char(p_service_date, 'DD/MM/YYYY'),
          'points', s.points::text))
  from public.scans s
  join public.kids k on k.id = s.kid_id
  join public.kid_details d on d.kid_id = k.id
  where m.kind = 'attendance'
    and m.status = 'ready'
    and m.kid_id = s.kid_id
    and m.event_id = s.event_id
    and m.service_date = s.service_date
    and s.event_id = p_event_id
    and s.service_date = p_service_date
    and nullif(trim(d.phone), '') is not null;

  insert into public.whatsapp_message_outbox
    (kind, kid_id, recipient_name, recipient_phone, message, event_id, service_date, created_by)
  select
    'attendance', k.id, k.full_name, trim(d.phone),
    public.render_whatsapp_template('attendance',
      jsonb_build_object(
        'name', k.full_name,
        'event', v_event.name,
        'date', to_char(p_service_date, 'DD/MM/YYYY'),
        'points', s.points::text)),
    s.event_id, s.service_date, (select auth.uid())
  from public.scans s
  join public.kids k on k.id = s.kid_id
  join public.kid_details d on d.kid_id = k.id
  where s.event_id = p_event_id
    and s.service_date = p_service_date
    and nullif(trim(d.phone), '') is not null
  on conflict do nothing;

  get diagnostics v_prepared = row_count;

  select count(*)::integer into v_missing
  from public.scans s
  left join public.kid_details d on d.kid_id = s.kid_id
  where s.event_id = p_event_id
    and s.service_date = p_service_date
    and nullif(trim(d.phone), '') is null;

  return query select v_scans, v_prepared, v_missing, v_already;
end;
$$;

revoke all on function public.finalize_attendance_whatsapp_messages(bigint, date) from public, anon;
grant execute on function public.finalize_attendance_whatsapp_messages(bigint, date) to authenticated;

-- ---------- 8) تجهيز نتيجة الأسبوع (نفس الحسبة، النص من الجدول) ----------
create or replace function public.prepare_weekly_whatsapp_messages(p_week_start date)
returns table(prepared_count integer, missing_phone_count integer, approved_sessions integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prepared integer := 0;
  v_missing integer := 0;
  v_sessions integer := 0;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;
  if p_week_start is null or extract(dow from p_week_start)::integer <> 5 then
    raise exception 'الأسبوع لازم يبدأ يوم الجمعة';
  end if;
  if p_week_start + 6 > v_today then
    raise exception 'يمكن تجهيز النتيجة بعد اكتمال أسبوع الجمعة إلى الخميس';
  end if;

  select count(*)::integer into v_sessions
  from public.attendance_finalizations f
  where f.service_date between p_week_start and p_week_start + 6;
  if v_sessions = 0 then
    raise exception 'لا توجد فعاليات معتمدة في هذا الأسبوع';
  end if;

  if exists (
    select 1
    from public.scans s
    where s.service_date between p_week_start and p_week_start + 6
      and not exists (
        select 1 from public.attendance_finalizations f
        where f.event_id = s.event_id and f.service_date = s.service_date
      )
  ) then
    raise exception 'اعتمد حضور كل الفعاليات المسجلة في الأسبوع أولًا';
  end if;

  delete from public.whatsapp_message_outbox m
  where m.kind = 'weekly' and m.status = 'ready' and m.week_start = p_week_start
    and not exists (
      select 1 from public.kid_details d
      where d.kid_id = m.kid_id and nullif(trim(d.phone), '') is not null
    );

  -- تحديث المسودات اللي لسه ما اتبعتتش
  with scan_points as (
    select s.kid_id, sum(s.points)::integer as points
    from public.scans s
    join public.attendance_finalizations f
      on f.event_id = s.event_id and f.service_date = s.service_date
    where s.service_date between p_week_start and p_week_start + 6
    group by s.kid_id
  ),
  adjustment_points as (
    select a.kid_id, sum(a.points)::integer as points
    from public.point_adjustments a
    where (a.created_at at time zone 'Africa/Cairo')::date
      between p_week_start and p_week_start + 6
    group by a.kid_id
  ),
  scores as (
    select k.id as kid_id, k.full_name, k.class_id, d.phone,
      coalesce(sp.points, 0) + coalesce(ap.points, 0) as points
    from public.kids k
    left join public.kid_details d on d.kid_id = k.id
    left join scan_points sp on sp.kid_id = k.id
    left join adjustment_points ap on ap.kid_id = k.id
    where k.is_active
  ),
  class_ranks as (
    select s.*,
      rank() over (partition by s.class_id order by s.points desc)::integer as class_rank
    from scores s
  ),
  ranked as (
    select c.*,
      rank() over (order by c.points desc)::integer as service_rank
    from class_ranks c
  )
  update public.whatsapp_message_outbox m
  set recipient_name = r.full_name,
      recipient_phone = trim(r.phone),
      message = public.render_whatsapp_template(
        case when r.class_rank <= 3 or r.service_rank <= 3 then 'weekly_top' else 'weekly_rest' end,
        jsonb_build_object(
          'name', r.full_name,
          'class_rank', r.class_rank::text,
          'service_rank', r.service_rank::text))
  from ranked r
  where m.kind = 'weekly'
    and m.status = 'ready'
    and m.kid_id = r.kid_id
    and m.week_start = p_week_start
    and nullif(trim(r.phone), '') is not null;

  with scan_points as (
    select s.kid_id, sum(s.points)::integer as points
    from public.scans s
    join public.attendance_finalizations f
      on f.event_id = s.event_id and f.service_date = s.service_date
    where s.service_date between p_week_start and p_week_start + 6
    group by s.kid_id
  ),
  adjustment_points as (
    select a.kid_id, sum(a.points)::integer as points
    from public.point_adjustments a
    where (a.created_at at time zone 'Africa/Cairo')::date
      between p_week_start and p_week_start + 6
    group by a.kid_id
  ),
  scores as (
    select k.id as kid_id, k.full_name, k.class_id, d.phone,
      coalesce(sp.points, 0) + coalesce(ap.points, 0) as points
    from public.kids k
    left join public.kid_details d on d.kid_id = k.id
    left join scan_points sp on sp.kid_id = k.id
    left join adjustment_points ap on ap.kid_id = k.id
    where k.is_active
  ),
  class_ranks as (
    select s.*,
      rank() over (partition by s.class_id order by s.points desc)::integer as class_rank
    from scores s
  ),
  ranked as (
    select c.*,
      rank() over (order by c.points desc)::integer as service_rank
    from class_ranks c
  )
  insert into public.whatsapp_message_outbox
    (kind, kid_id, recipient_name, recipient_phone, message, week_start, created_by)
  select
    'weekly', r.kid_id, r.full_name, trim(r.phone),
    public.render_whatsapp_template(
      case when r.class_rank <= 3 or r.service_rank <= 3 then 'weekly_top' else 'weekly_rest' end,
      jsonb_build_object(
        'name', r.full_name,
        'class_rank', r.class_rank::text,
        'service_rank', r.service_rank::text)),
    p_week_start, (select auth.uid())
  from ranked r
  where nullif(trim(r.phone), '') is not null
  on conflict do nothing;

  get diagnostics v_prepared = row_count;

  select count(*)::integer into v_missing
  from public.kids k
  left join public.kid_details d on d.kid_id = k.id
  where k.is_active and nullif(trim(d.phone), '') is null;

  return query select v_prepared, v_missing, v_sessions;
end;
$$;

revoke all on function public.prepare_weekly_whatsapp_messages(date) from public, anon;
grant execute on function public.prepare_weekly_whatsapp_messages(date) to authenticated;
