-- ============================================================
-- 0048: إرسال رسايل واتساب من الخدام (صلاحية messages)
-- - الخادم بصلاحية "إرسال الرسائل" بيشوف الرسايل ويسجّل إنه بعتها
-- - التسجيل بيتم بدالة، ومينفعش يتسجّل مرتين
-- - بنسجّل مين بعت وإيه الواتساب اللي استخدمه (عادي أو للأعمال)
-- شغّل الملف ده في Supabase SQL Editor بعد 0047.
-- ============================================================

alter table public.whatsapp_message_outbox add column if not exists sent_by_name text;
alter table public.whatsapp_message_outbox add column if not exists sent_app text
  check (sent_app in ('normal', 'business'));

-- الخدام بصلاحية الرسائل يشوفوا الرسايل
drop policy if exists whatsapp_message_outbox_staff_read on public.whatsapp_message_outbox;
create policy whatsapp_message_outbox_staff_read
  on public.whatsapp_message_outbox for select to authenticated
  using (coalesce(public.my_permission('messages'), 'none') in ('direct', 'approve'));

-- تسجيل إن الرسالة اتبعتت (مرة واحدة بس)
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
  if p_app not in ('normal', 'business') then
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
