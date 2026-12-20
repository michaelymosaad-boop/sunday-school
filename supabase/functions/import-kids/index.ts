// دالة الاستيراد: بتقرا صورة الكارت من Drive، تفك الـ QR، تحفظ الصور في Storage، وتضيف المخدوم
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import jsQR from 'npm:jsqr@1.4.0';
import { PNG } from 'npm:pngjs@7.0.0';
import jpeg from 'npm:jpeg-js@0.4.4';
import { Buffer } from 'node:buffer';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

// بيطلّع رقم الملف من لينك Drive (شكلين)
function driveId(url: string): string | null {
  const m = url.match(/\/d\/([\w-]{10,})/) || url.match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : null;
}

// بيفك الـ QR من صورة PNG أو JPEG
function decodeQR(buf: Uint8Array): string | null {
  let rgba: Uint8ClampedArray;
  let width: number;
  let height: number;
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const png = PNG.sync.read(Buffer.from(buf));
    rgba = new Uint8ClampedArray(png.data);
    width = png.width;
    height = png.height;
  } else if (buf[0] === 0xff && buf[1] === 0xd8) {
    const img = jpeg.decode(Buffer.from(buf), { useTArray: true, formatAsRGBA: true });
    rgba = new Uint8ClampedArray(img.data);
    width = img.width;
    height = img.height;
  } else {
    return null;
  }
  const code = jsQR(rgba, width, height);
  return code ? code.data : null;
}

// الـ QR ممكن يكون كود خام، أو لينك للموقع فيه ?k=الكود
function codeFromQR(text: string): string {
  if (text.startsWith('http')) {
    try {
      const k = new URL(text).searchParams.get('k');
      if (k) return k;
    } catch (_) {
      /* نرجع النص كما هو */
    }
  }
  return text.trim();
}

// بيجيب الصورة من Drive ويرجّع البايتات ونوعها
async function fetchDrive(url: string): Promise<{ bytes: Uint8Array; type: string }> {
  const id = driveId(url);
  if (!id) throw new Error('لينك Drive مش صح');
  const res = await fetch(`https://drive.google.com/uc?export=download&id=${id}`, { redirect: 'follow' });
  if (!res.ok) throw new Error('الملف مش متاح. اتأكد إنه Anyone with the link');
  const type = (res.headers.get('content-type') ?? '').split(';')[0];
  if (!type.startsWith('image/')) throw new Error('الملف مش صورة (ممكن الملف كبير أو مش متاح)');
  return { bytes: new Uint8Array(await res.arrayBuffer()), type };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // 1) لازم يكون مسجّل دخول (أدمن أو خادم)
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: isStaff } = await userClient.rpc('is_staff');
  if (!isStaff) return json({ error: 'لازم تكون مسجّل دخول كخادم أو أدمن' }, 403);

  const admin = createClient(url, serviceKey);
  const body = await req.json();
  const rows: Array<{ code?: string; name: string; family?: string; cls: string; cardUrl: string; photoUrl?: string; birth?: string; phone?: string }> =
    body.rows ?? [];

  // نفس قاعدة الاسم الثلاثي اللي في kidRules.js و is_full_name في SQL
  const isFullName = (s: string) => s.split(' ').filter(Boolean).length >= 3;

  const report = { added: 0, updated: 0, skipped: [] as string[], errors: [] as string[], warnings: [] as string[] };

  // 2) الفصول
  const classNames = [...new Set(rows.map((r) => (r.cls ?? '').trim()).filter(Boolean))];
  if (classNames.length) {
    const { error } = await admin
      .from('classes')
      .upsert(classNames.map((name) => ({ name })), { onConflict: 'name', ignoreDuplicates: true });
    if (error) return json({ error: error.message }, 500);
  }
  const { data: allClasses } = await admin.from('classes').select('id,name');
  const classId = new Map((allClasses ?? []).map((c) => [c.name, c.id]));

  // 3) الكودات والأسماء الموجودة قبل كده
  const { data: existing } = await admin.from('kids').select('id,full_name,class_id,card_code,short_code');
  const shortToId = new Map((existing ?? []).map((k) => [String(k.short_code ?? '').toUpperCase(), k.id as number]));
  const codes = new Set((existing ?? []).map((k) => k.card_code));
  const names = new Set((existing ?? []).map((k) => `${k.class_id}|${k.full_name}`));
  const nameToId = new Map((existing ?? []).map((k) => [`${k.class_id}|${k.full_name}`, k.id as number]));

  // 4) كل صف
  for (const [i, r] of rows.entries()) {
    const label = `صف ${i + 1} (${r.name ?? ''})`;
    try {
      // لو الصف فيه الكود القصير: بنحدّث المخدوم اللي بيه (الاسم والفصل مش بيتغيروا بالكود)
      const shortCode = String(r.code ?? '').trim().toUpperCase();
      if (shortCode) {
        const kidId = shortToId.get(shortCode);
        if (kidId === undefined) {
          report.errors.push(`${label}: الكود ${shortCode} مش موجود`);
          continue;
        }
        const family = (r.family ?? '').trim().replace(/\s+/g, ' ');
        if (family) {
          const { error: fErr } = await admin.from('kids').update({ family_name: family }).eq('id', kidId);
          if (fErr) throw fErr;
        }
        const details: Record<string, unknown> = { kid_id: kidId };
        if (r.phone) details.phone = r.phone;
        if (r.birth) details.birth_date = r.birth;
        if (Object.keys(details).length > 1) {
          const { error: dErr } = await admin.from('kid_details').upsert(details, { onConflict: 'kid_id' });
          if (dErr) throw dErr;
        }
        report.updated++;
        continue;
      }
      const name = (r.name ?? '').trim().replace(/\s+/g, ' ');
      const cls = (r.cls ?? '').trim();
      if (!name || !cls) {
        report.errors.push(`${label}: الاسم أو الفصل فاضي`);
        continue;
      }
      if (!isFullName(name)) {
        report.errors.push(`${label}: الاسم لازم يكون ثلاثي على الأقل`);
        continue;
      }
      const cid = classId.get(cls);
      if (!cid) {
        report.errors.push(`${label}: الفصل مش موجود`);
        continue;
      }
      // موجود قبل كده: بنضيف بس البيانات الجديدة اللي في الملف (الخانات الفاضية مش بتمسح حاجة)
      const existingId = nameToId.get(`${cid}|${name}`);
      if (existingId !== undefined) {
        const family = (r.family ?? '').trim().replace(/\s+/g, ' ');
        if (family) {
          const { error: fErr } = await admin.from('kids').update({ family_name: family }).eq('id', existingId);
          if (fErr) throw fErr;
        }
        const details: Record<string, unknown> = { kid_id: existingId };
        if (r.phone) details.phone = r.phone;
        if (r.birth) details.birth_date = r.birth;
        if (Object.keys(details).length > 1) {
          const { error: dErr } = await admin.from('kid_details').upsert(details, { onConflict: 'kid_id' });
          if (dErr) throw dErr;
        }
        report.updated++;
        continue;
      }

      // لو فيه لينك كارت (كارت جاهز من برنامج تاني زي أبناء النور): نفك الـ QR بتاعه ونستخدم كوده
      // لو مفيش، سيبه فاضي والداتابيز هتولّد كود جديد تلقائي للمخدوم ده
      let code: string | null = null;
      let card: { bytes: Uint8Array; type: string } | null = null;
      if (r.cardUrl) {
        card = await fetchDrive(r.cardUrl);
        const text = decodeQR(card.bytes);
        if (!text) {
          report.errors.push(`${label}: مش لاقي QR في صورة الكارت`);
          continue;
        }
        code = codeFromQR(text);
        if (codes.has(code)) {
          report.skipped.push(`${label}: الكارت ده مسجل قبل كده`);
          continue;
        }
      }

      // 5) نضيف المخدوم
      const family = (r.family ?? '').trim().replace(/\s+/g, ' ');
      const insertRow: Record<string, unknown> = { full_name: name, class_id: cid, family_name: family || null };
      if (code) insertRow.card_code = code;
      const { data: kid, error: kErr } = await admin
        .from('kids')
        .insert(insertRow)
        .select('id')
        .single();
      if (kErr) throw kErr;

      // 6) صورة الكارت (لو موجودة): نحفظها في Storage خاصة
      if (card) {
        const cardExt = card.type === 'image/png' ? 'png' : 'jpg';
        const cardPath = `${kid.id}.${cardExt}`;
        const { error: cErr } = await admin.storage
          .from('kid-cards')
          .upload(cardPath, card.bytes, { contentType: card.type, upsert: true });
        if (cErr) {
          report.warnings.push(`${label}: صورة الكارت ما اتحفظتش (${cErr.message})`);
        } else {
          await admin.from('kids').update({ card_image_path: cardPath }).eq('id', kid.id);
        }
      }

      // 7) صورة المخدوم: نحفظها في Storage عامة
      if (r.photoUrl) {
        try {
          const photo = await fetchDrive(r.photoUrl);
          const photoExt = photo.type === 'image/png' ? 'png' : 'jpg';
          const photoPath = `${kid.id}.${photoExt}`;
          const { error: pErr } = await admin.storage
            .from('kid-photos')
            .upload(photoPath, photo.bytes, { contentType: photo.type, upsert: true });
          if (pErr) throw pErr;
          const { data: pub } = admin.storage.from('kid-photos').getPublicUrl(photoPath);
          await admin.from('kids').update({ photo_url: pub.publicUrl }).eq('id', kid.id);
        } catch (e) {
          report.warnings.push(`${label}: الصورة ما اتحفظتش (${(e as Error).message})`);
        }
      }

      // 8) بيانات خاصة (الأدمن بس)
      if (r.birth || r.phone) {
        const { error: dErr } = await admin
          .from('kid_details')
          .insert({ kid_id: kid.id, birth_date: r.birth || null, phone: r.phone || null });
        if (dErr) report.warnings.push(`${label}: البيانات الخاصة ما اتحفظتش (${dErr.message})`);
      }

      if (code) codes.add(code);
      names.add(`${cid}|${name}`);
      report.added++;
    } catch (e) {
      report.errors.push(`${label}: ${(e as Error).message}`);
    }
  }

  return json(report);
});
