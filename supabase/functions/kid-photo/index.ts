// Edge Function: kid-photo
// المخدوم بيدخل بكود الكارت (من غير حساب). الدالة دي بتعمل حاجتين:
//   action "view":    بترجّع رابط موقت (ساعة) لصورة المخدوم المعتمدة، علشان الـ bucket خاص
//   action "request": بتستلم صورة (base64) وترفعها وتسجل طلب معلق للموافقة
// المفاتيح (SUPABASE_SERVICE_ROLE_KEY) بتتقري من Supabase Secrets بس، مش بتتبعت للمتصفح.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const BUCKET = 'kid-photos';
const MARK = '/storage/v1/object/public/kid-photos/';
const MAX_BYTES = 5 * 1024 * 1024;
const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'الطريقة مش مسموحة' }, 405);

  try {
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    const body = await req.json().catch(() => null);
    if (!body) return json({ error: 'بيانات مش صح' }, 400);

    // ---------- صور لوحة الترتيب: متاحة لأي حد عنده صفحة الترتيب ----------
    if (body.action === 'board') {
      const { data: rows, error: rowsErr } = await admin
        .from('kids')
        .select('id,photo_url')
        .eq('is_active', true)
        .not('photo_url', 'is', null);
      if (rowsErr) return json({ urls: {} });

      const urls: Record<string, string> = {};
      const toSign: { id: number; path: string }[] = [];
      for (const r of rows ?? []) {
        if (!r.photo_url) continue;
        if (!r.photo_url.includes(MARK)) { urls[String(r.id)] = r.photo_url; continue; }
        toSign.push({ id: r.id, path: decodeURIComponent(r.photo_url.split(MARK)[1].split('?')[0]) });
      }
      if (toSign.length) {
        const { data: signed } = await admin.storage
          .from(BUCKET)
          .createSignedUrls(toSign.map((x) => x.path), 3600);
        const byPath: Record<string, string> = {};
        (signed ?? []).forEach((d) => { if (d.signedUrl && d.path) byPath[d.path] = d.signedUrl; });
        for (const x of toSign) {
          if (byPath[x.path]) urls[String(x.id)] = byPath[x.path];
        }
      }
      return json({ urls });
    }

    const code = String(body.code ?? '').trim();
    if (!code) return json({ error: 'اكتب كود الكارت' }, 400);

    // الكود ممكن يكون كود الكارت أو الكود القصير (زي kid_request_phone بالظبط)
    let { data: kid } = await admin
      .from('kids')
      .select('id,full_name,photo_url')
      .eq('card_code', code)
      .eq('is_active', true)
      .maybeSingle();
    if (!kid) {
      ({ data: kid } = await admin
        .from('kids')
        .select('id,full_name,photo_url')
        .eq('short_code', code)
        .eq('is_active', true)
        .maybeSingle());
    }
    if (!kid) return json({ error: 'الكود مش صح' }, 404);

    const action = body.action ?? 'request';

    // ---------- عرض الصورة المعتمدة ----------
    if (action === 'view') {
      if (!kid.photo_url) return json({ url: null });
      if (!kid.photo_url.includes(MARK)) return json({ url: kid.photo_url });
      const path = decodeURIComponent(kid.photo_url.split(MARK)[1].split('?')[0]);
      const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, 3600);
      if (error) return json({ url: null });
      return json({ url: data.signedUrl });
    }

    // ---------- طلب تغيير الصورة ----------
    if (action === 'request') {
      const type = String(body.type ?? '');
      const ext = EXT_BY_TYPE[type];
      if (!ext) return json({ error: 'لازم تكون الصورة JPG أو PNG أو WEBP' }, 400);

      const b64 = String(body.data ?? '');
      if (!b64) return json({ error: 'مفيش صورة' }, 400);
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      if (bin.byteLength === 0) return json({ error: 'مفيش صورة' }, 400);
      if (bin.byteLength > MAX_BYTES) return json({ error: 'الصورة أكبر من 5 ميجا' }, 413);

      // طلب معلق واحد بس لكل مخدوم
      const { data: pending } = await admin
        .from('requests')
        .select('id')
        .eq('kind', 'kid_photo')
        .eq('status', 'pending')
        .eq('payload->>kid_id', String(kid.id))
        .limit(1);
      if (pending && pending.length > 0) {
        return json({ error: 'فيه طلب صورة لسه مستني موافقة قبل كده' }, 409);
      }

      const path = `kids/requests/${kid.id}-${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await admin.storage
        .from(BUCKET)
        .upload(path, bin, { contentType: type, upsert: false });
      if (upErr) return json({ error: 'الرفع ما نجحش، جرب تاني' }, 500);

      const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(path);

      const { error: rqErr } = await admin.from('requests').insert({
        kind: 'kid_photo',
        status: 'pending',
        requested_by: null,
        payload: { kid_id: kid.id, kid_name: kid.full_name, url: pub.publicUrl },
      });
      if (rqErr) {
        await admin.storage.from(BUCKET).remove([path]);
        return json({ error: 'الطلب ما اتسجلش، جرب تاني' }, 500);
      }

      return json({ type: 'pending' });
    }

    return json({ error: 'عملية مش معروفة' }, 400);
  } catch (e) {
    return json({ error: 'حصلت مشكلة، جرب تاني' }, 500);
  }
});
