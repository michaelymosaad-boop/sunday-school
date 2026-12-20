-- ============================================================
-- 0060: إشعارات المخدوم (الجرس + Push)
-- المخدوم مالوش حساب، بيدخل بكود الكارت. فالإشعارات بتتربط بـ kid_id
-- والوصول ليها بيتم بس عن طريق دوال بتاخد كود الكارت (security definer).
-- الجداول مقفولة بـ RLS من غير policies: مفيش وصول مباشر من المتصفح.
-- ============================================================

-- 1) الإشعارات
create table if not exists public.kid_notifications (
  id          bigint generated always as identity primary key,
  kid_id      bigint not null references public.kids(id) on delete cascade,
  event_id    bigint references public.events(id) on delete cascade,
  message     text not null,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index if not exists kid_notifications_kid_idx on public.kid_notifications(kid_id, created_at desc);

-- 2) اشتراكات الـ Push (كل جهاز بيتسجل بـ endpoint)
create table if not exists public.kid_push_subscriptions (
  endpoint    text primary key,
  kid_id      bigint not null references public.kids(id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists kid_push_subscriptions_kid_idx on public.kid_push_subscriptions(kid_id);

alter table public.kid_notifications enable row level security;
alter table public.kid_push_subscriptions enable row level security;

-- 3) إشعار تلقائي عند تسجيل الحضور
create or replace function public.notify_kid_on_scan()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
begin
  select name into v_name from public.events where id = new.event_id;
  insert into public.kid_notifications (kid_id, event_id, message)
  values (new.kid_id, new.event_id, 'تم تسجيل حضورك في فعالية: ' || coalesce(v_name, ''));
  return new;
end;
$$;

drop trigger if exists scans_notify_kid on public.scans;
create trigger scans_notify_kid
  after insert on public.scans
  for each row execute function public.notify_kid_on_scan();

-- 4) لو الحضور اتلغى (undo)، نمسح الإشعار بتاعه في نفس اليوم
create or replace function public.remove_kid_notification_on_unscan()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.kid_notifications
  where kid_id = old.kid_id
    and event_id = old.event_id
    and (created_at at time zone 'Africa/Cairo')::date = old.service_date;
  return old;
end;
$$;

drop trigger if exists scans_unnotify_kid on public.scans;
create trigger scans_unnotify_kid
  after delete on public.scans
  for each row execute function public.remove_kid_notification_on_unscan();

-- 5) قراءة إشعارات المخدوم بكود الكارت (الأحدث الأول، و50 بس)
create or replace function public.kid_notifications_list(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_kid_id bigint;
  v_rows   jsonb;
begin
  select id into v_kid_id from public.kids
    where (card_code = trim(p_code) or short_code = upper(trim(p_code))) and is_active;
  if not found then
    return jsonb_build_object('found', false, 'items', '[]'::jsonb, 'unread', 0);
  end if;

  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into v_rows
  from (
    select id, message, created_at, read_at
    from public.kid_notifications
    where kid_id = v_kid_id
    order by created_at desc
    limit 50
  ) x;

  return jsonb_build_object(
    'found', true,
    'items', v_rows,
    'unread', (select count(*) from public.kid_notifications where kid_id = v_kid_id and read_at is null)
  );
end;
$$;

-- 6) "قرأت": بنمسح الإشعار (ومتتعدش بالكود بتاع غيره)
create or replace function public.kid_notification_dismiss(p_code text, p_id bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kid_id bigint;
begin
  select id into v_kid_id from public.kids
    where (card_code = trim(p_code) or short_code = upper(trim(p_code))) and is_active;
  if not found then
    return jsonb_build_object('ok', false);
  end if;

  delete from public.kid_notifications where id = p_id and kid_id = v_kid_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- 7) تسجيل جهاز المخدوم للـ Push
create or replace function public.kid_push_subscribe(p_code text, p_endpoint text, p_p256dh text, p_auth text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kid_id bigint;
begin
  if p_endpoint is null or p_p256dh is null or p_auth is null then
    return jsonb_build_object('ok', false);
  end if;

  select id into v_kid_id from public.kids
    where (card_code = trim(p_code) or short_code = upper(trim(p_code))) and is_active;
  if not found then
    return jsonb_build_object('ok', false);
  end if;

  insert into public.kid_push_subscriptions (endpoint, kid_id, p256dh, auth)
  values (p_endpoint, v_kid_id, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set kid_id = excluded.kid_id, p256dh = excluded.p256dh, auth = excluded.auth;
  return jsonb_build_object('ok', true);
end;
$$;

-- الصلاحيات: الدوال بس هي اللي بتوصل للجداول
revoke all on public.kid_notifications, public.kid_push_subscriptions from anon, authenticated;
grant execute on function public.kid_notifications_list(text) to anon, authenticated;
grant execute on function public.kid_notification_dismiss(text, bigint) to anon, authenticated;
grant execute on function public.kid_push_subscribe(text, text, text, text) to anon, authenticated;
