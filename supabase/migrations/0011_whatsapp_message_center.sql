-- WhatsApp link sender: prepares approved messages but never sends them.
-- Admins open the pre-filled WhatsApp chat, press Send there, then mark it sent.

create table public.attendance_finalizations (
  event_id bigint not null references public.events(id) on delete cascade,
  service_date date not null,
  finalized_at timestamptz not null default now(),
  finalized_by uuid references auth.users(id) on delete set null,
  primary key (event_id, service_date)
);

alter table public.attendance_finalizations enable row level security;
create policy attendance_finalizations_admin_read
  on public.attendance_finalizations for select to authenticated
  using (public.is_admin());
grant select on public.attendance_finalizations to authenticated;

create table public.whatsapp_message_outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('welcome', 'attendance', 'weekly')),
  kid_id bigint not null references public.kids(id) on delete cascade,
  recipient_name text not null,
  recipient_phone text not null,
  message text not null,
  event_id bigint references public.events(id) on delete cascade,
  service_date date,
  week_start date,
  status text not null default 'ready' check (status in ('ready', 'sent')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz,
  sent_by uuid references auth.users(id) on delete set null,
  check (
    (kind = 'welcome' and event_id is null and service_date is null and week_start is null)
    or (kind = 'attendance' and event_id is not null and service_date is not null and week_start is null)
    or (kind = 'weekly' and event_id is null and service_date is null and week_start is not null)
  )
);

create unique index whatsapp_message_welcome_once
  on public.whatsapp_message_outbox(kid_id) where kind = 'welcome';
create unique index whatsapp_message_attendance_once
  on public.whatsapp_message_outbox(kid_id, event_id, service_date) where kind = 'attendance';
create unique index whatsapp_message_weekly_once
  on public.whatsapp_message_outbox(kid_id, week_start) where kind = 'weekly';
create index whatsapp_message_outbox_kind_status_idx
  on public.whatsapp_message_outbox(kind, status, created_at desc);

alter table public.whatsapp_message_outbox enable row level security;
create policy whatsapp_message_outbox_admin_read
  on public.whatsapp_message_outbox for select to authenticated
  using (public.is_admin());
create policy whatsapp_message_outbox_admin_update
  on public.whatsapp_message_outbox for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, update on public.whatsapp_message_outbox to authenticated;
grant usage, select on sequence public.whatsapp_message_outbox_id_seq to authenticated;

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

  -- Refresh unsent drafts if a name, static code, or WhatsApp number changed.
  update public.whatsapp_message_outbox m
  set recipient_name = k.full_name,
      recipient_phone = d.phone,
      message = 'أهلًا بحضرتك، تم تسجيل ' || k.full_name ||
        ' في خدمة مدارس الأحد.' || E'\n' ||
        'كود دخول الطفل الثابت: ' || k.short_code || E'\n' ||
        'يرجى الاحتفاظ به لاستخدامه عند الحاجة.'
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
    'أهلًا بحضرتك، تم تسجيل ' || k.full_name ||
      ' في خدمة مدارس الأحد.' || E'\n' ||
      'كود دخول الطفل الثابت: ' || k.short_code || E'\n' ||
      'يرجى الاحتفاظ به لاستخدامه عند الحاجة.',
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

  -- Keep un-sent drafts in sync with the final roster and current number.
  update public.whatsapp_message_outbox m
  set recipient_name = k.full_name,
      recipient_phone = trim(d.phone),
      message = 'تم اعتماد حضور ' || k.full_name || ' في ' || v_event.name ||
        ' يوم ' || to_char(p_service_date, 'DD/MM/YYYY') ||
        '، وحصل على ' || s.points::text || ' نقطة. ربنا يبارك خدمته!'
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
    'تم اعتماد حضور ' || k.full_name || ' في ' || v_event.name ||
      ' يوم ' || to_char(p_service_date, 'DD/MM/YYYY') ||
      '، وحصل على ' || s.points::text || ' نقطة. ربنا يبارك خدمته!',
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
  ),
  current_messages as (
    select r.*,
      case when r.class_rank <= 3 or r.service_rank <= 3 then
        'مبروك لابنكم ' || r.full_name ||
        '! مركزه هذا الأسبوع ' || r.class_rank::text ||
        ' في فصله و' || r.service_rank::text ||
        ' على مستوى الخدمة. ربنا يبارك تعبه!'
      else
        'ترتيب ' || r.full_name || ' هذا الأسبوع: ' ||
        r.class_rank::text || ' في فصله و' || r.service_rank::text ||
        ' على مستوى الخدمة. شكرًا لاجتهاده، إنت قدها والأسبوع الجاي فرصة جديدة!'
      end as message
    from ranked r
  )
  update public.whatsapp_message_outbox m
  set recipient_name = r.full_name,
      recipient_phone = trim(r.phone),
      message = r.message
  from current_messages r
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
    case when r.class_rank <= 3 or r.service_rank <= 3 then
      'مبروك لابنكم ' || r.full_name ||
      '! مركزه هذا الأسبوع ' || r.class_rank::text ||
      ' في فصله و' || r.service_rank::text ||
      ' على مستوى الخدمة. ربنا يبارك تعبه!'
    else
      'ترتيب ' || r.full_name || ' هذا الأسبوع: ' ||
      r.class_rank::text || ' في فصله و' || r.service_rank::text ||
      ' على مستوى الخدمة. شكرًا لاجتهاده، إنت قدها والأسبوع الجاي فرصة جديدة!'
    end,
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
