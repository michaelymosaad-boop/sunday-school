// Edge Function: servant-activate
// الخادم بيفعّل حسابه لأول مرة: بيكتب الاسم الثلاثي والإيميل وتاريخ الميلاد (اللي الأدمن سجّله)،
// ولو مطابق بيختار كلمة سر. بعدها بيدخل بالإيميل والباسورد.
// بيشتغل بدون تسجيل دخول، عشان كده بيرفض أي حساب اتفعّل قبل كده.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// توحيد الاسم العربي عشان الفروق في الهمزات والتشكيل والمسافات ماتفرقش
function normName(s: unknown): string {
  return String(s ?? '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00AD]/g, '') // حروف مخفية من الكيبورد
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي')
    .replace(/ء/g, '')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body = await req.json();
    const email = String(body?.email ?? '').trim().toLowerCase();
    const name = normName(body?.name);
    const birth = String(body?.birth_date ?? '').trim();
    const password = String(body?.password ?? '');

    if (!email.includes('@') || !name || !birth) return json({ error: 'اكتب الاسم والإيميل وتاريخ الميلاد' }, 400);
    if (password.length < 8) return json({ error: 'كلمة السر لازم تكون 8 حروف على الأقل' }, 400);

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { data: p } = await admin
      .from('profiles')
      .select('id, display_name, birth_date, must_change_password')
      .eq('email', email)
      .eq('role', 'servant')
      .maybeSingle();

    // لو الإيميل مش موجود أصلاً: رسالة عامة. لو موجود: بنقول أي حقل غلط عشان الخادم يصححه
    if (!p) return json({ error: 'البيانات مش مطابقة للي عند الأدمن' }, 403);
    if (normName(p.display_name) !== name) return json({ error: 'اتأكد من كتابة الاسم زي ما الأدمن سجّله' }, 403);
    if (String(p.birth_date) !== birth) return json({ error: 'اتأكد من تاريخ الميلاد زي ما الأدمن سجّله' }, 403);
    if (!p.must_change_password) return json({ error: 'الحساب ده اتفعّل قبل كده، ادخل بالإيميل وكلمة السر' }, 409);

    const { error: pwErr } = await admin.auth.admin.updateUserById(p.id, { password });
    if (pwErr) return json({ error: pwErr.message }, 400);

    await admin.from('profiles').update({ must_change_password: false }).eq('id', p.id);
    return json({ ok: true });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
