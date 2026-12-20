// Edge Function: send-push
// بتتشغل من Database Webhook على جدول kid_notifications (عند INSERT).
// بتبعت Push لكل أجهزة المخدوم المسجلة في kid_push_subscriptions.
//
// الأسرار (Supabase > Edge Functions > Secrets):
//   VAPID_PUBLIC_KEY   المفتاح العام (نفسه اللي في الفرونت VITE_VAPID_PUBLIC_KEY)
//   VAPID_PRIVATE_KEY  المفتاح الخاص
//   VAPID_SUBJECT      مثال: mailto:admin@example.com
// SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY بييجوا تلقائي.
//
// Database Webhook: Table = kid_notifications, Events = Insert, Method = POST, URL = هذه الدالة.

import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  try {
    const payload = await req.json();
    const record = payload?.record;
    if (!record?.kid_id || !record?.message) return json({ ok: true, skipped: 'no record' });

    webpush.setVapidDetails(
      Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
      Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
      Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
    );

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const { data: subs, error } = await admin
      .from('kid_push_subscriptions')
      .select('endpoint, p256dh, auth')
      .eq('kid_id', record.kid_id);
    if (error) throw error;

    const body = JSON.stringify({
      title: 'أبطال مدارس الأحد',
      body: record.message,
      url: '/',
      tag: `kid-notif-${record.id}`,
    });

    let sent = 0;
    const gone: string[] = [];
    await Promise.all(
      (subs ?? []).map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            body,
            { TTL: 60 * 60 * 24 },
          );
          sent++;
        } catch (e) {
          // 404 / 410 يعني الجهاز لغى الاشتراك: نمسحه
          const code = (e as { statusCode?: number })?.statusCode;
          if (code === 404 || code === 410) gone.push(s.endpoint);
          else console.error('push failed', code);
        }
      }),
    );

    if (gone.length) {
      await admin.from('kid_push_subscriptions').delete().in('endpoint', gone);
    }
    return json({ ok: true, sent, removed: gone.length });
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: String(e) }, 500);
  }
});
