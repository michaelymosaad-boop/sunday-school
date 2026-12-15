// Edge Function: create-servant
// بيتنفذ على السيرفر بـ service_role key عشان يقدر ينشئ users
// الأدمن بس هو اللي يستدعيه (بيتأكد من الـ JWT)

import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};


// تاريخ الميلاد لازم يكون yyyy-mm-dd
function parseBirth(v: unknown): string {
  const m = String(v ?? '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) throw new Error('تاريخ الميلاد لازم يكون بالشكل yyyy-mm-dd');
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

// كلمة سر عشوائية للإنشاء (الخادم بيغيّرها بنفسه من شاشة التفعيل)
function randomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// ——— إرسال إيميل التفعيل من جيميل الكنيسة (SMTP + App Password) ———
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';

const APP_URL = 'https://stmary-asafra-sundayshcoolboys.vercel.app';


function esc(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

async function sendActivationEmail(to: string, name: string, email: string, birth: string) {
  const user = Deno.env.get('GMAIL_USER');
  const pass = Deno.env.get('GMAIL_APP_PASSWORD');
  if (!user || !pass) throw new Error('إعدادات الإيميل (GMAIL_USER / GMAIL_APP_PASSWORD) مش متظبطة');

  // تاريخ الميلاد بالشكل اللي الخادم يعرفه: يوم-شهر-سنة
  const m = birth.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const birthDisplay = m ? `${m[3]}-${m[2]}-${m[1]}` : birth;
  const host = APP_URL.replace('https://', '');

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body dir="rtl" style="margin:0;padding:16px;background:#f5f5f5">
<div dir="rtl" style="max-width:600px;margin:0 auto;background:#ffffff;padding:24px;border-radius:12px;font-family:Tahoma,Arial,sans-serif;font-size:16px;line-height:1.9;color:#1d2f52;text-align:right">
<p style="margin:0 0 12px">أهلاً ${esc(name)}،</p>
<p style="margin:0 0 12px">تم تسجيلك كخادم في تطبيق أبطال مدارس الأحد.</p>
<p style="margin:0 0 4px"><b>لتفعيل حسابك:</b></p>
<ol dir="rtl" style="margin:0 0 16px;padding-right:22px">
<li>افتح الرابط: <a href="${APP_URL}" dir="ltr" style="color:#2d3fd6">${esc(host)}</a></li>
<li>اضغط "أول مرة؟ فعّل حسابك"</li>
<li>اكتب: الاسم الثلاثي، الإيميل، وتاريخ الميلاد</li>
<li>اختار كلمة سر جديدة (8 حروف على الأقل)</li>
</ol>
<p style="margin:0 0 4px"><b>بياناتك:</b></p>
<p style="margin:0 0 16px">
الاسم الثلاثي: ${esc(name)}<br>
الإيميل: <span dir="ltr">${esc(email)}</span><br>
تاريخ الميلاد: <span dir="ltr">${esc(birthDisplay)}</span>
</p>
<p style="margin:0 0 16px;background:#fff7e6;padding:10px 12px;border-radius:8px"><b>ملاحظة:</b> اكتب الاسم وتاريخ الميلاد زي ما هما مكتوبين فوق بالظبط، لأن التفعيل بيقارنهم بالبيانات المسجلة في الموقع.</p>
<p style="margin:0">بعد كده تقدر تدخل بالإيميل وكلمة السر اللي اخترتها.</p>
</div>
<hr style="border:none;border-top:1px solid #ddd;margin:20px 0">
<div dir="ltr" style="max-width:600px;margin:0 auto;background:#ffffff;padding:24px;border-radius:12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.8;color:#1d2f52;text-align:left">
<p style="margin:0 0 12px">Hello ${esc(name)},</p>
<p style="margin:0 0 12px">You have been registered as a servant in the Sunday School Champions app.</p>
<p style="margin:0 0 4px"><b>To activate your account:</b></p>
<ol style="margin:0 0 16px;padding-left:22px">
<li>Open: <a href="${APP_URL}" style="color:#2d3fd6">${esc(host)}</a></li>
<li>Click "First time? Activate your account"</li>
<li>Enter: full name, email, and date of birth</li>
<li>Choose a new password (at least 8 characters)</li>
</ol>
<p style="margin:0 0 4px"><b>Your details:</b></p>
<p style="margin:0 0 16px">
Full name: ${esc(name)}<br>
Email: ${esc(email)}<br>
Date of birth: ${esc(birthDisplay)}
</p>
<p style="margin:0 0 16px;background:#fff7e6;padding:10px 12px;border-radius:8px"><b>Note:</b> Type the name and date of birth exactly as written above, because activation matches them with the data in the system.</p>
<p style="margin:0">After that, you can sign in with your email and the password you chose.</p>
</div>
</body>
</html>`;

  const text = [
    `أهلاً ${name}،`,
    '',
    'تم تسجيلك كخادم في تطبيق أبطال مدارس الأحد.',
    '',
    'لتفعيل حسابك:',
    `1. افتح الرابط: ${host}`,
    '2. اضغط "أول مرة؟ فعّل حسابك"',
    '3. اكتب: الاسم الثلاثي، الإيميل، وتاريخ الميلاد',
    '4. اختار كلمة سر جديدة (8 حروف على الأقل)',
    '',
    'بياناتك:',
    `الاسم الثلاثي: ${name}`,
    `الإيميل: ${email}`,
    `تاريخ الميلاد: ${birthDisplay}`,
    '',
    'ملاحظة: اكتب الاسم وتاريخ الميلاد زي ما هما مكتوبين فوق بالظبط، لأن التفعيل بيقارنهم بالبيانات المسجلة في الموقع.',
    '',
    'بعد كده تقدر تدخل بالإيميل وكلمة السر اللي اخترتها.',
    '',
    '----------------------------------------',
    '',
    `Hello ${name},`,
    '',
    'You have been registered as a servant in the Sunday School Champions app.',
    '',
    'To activate your account:',
    `1. Open: ${host}`,
    '2. Click "First time? Activate your account"',
    '3. Enter: full name, email, and date of birth',
    '4. Choose a new password (at least 8 characters)',
    '',
    'Your details:',
    `Full name: ${name}`,
    `Email: ${email}`,
    `Date of birth: ${birthDisplay}`,
    '',
    'Note: Type the name and date of birth exactly as written above, because activation matches them with the data in the system.',
    '',
    'After that, you can sign in with your email and the password you chose.',
  ].join('\n');

  const client = new SMTPClient({
    connection: {
      hostname: 'smtp.gmail.com',
      port: 465,
      tls: true,
      auth: { username: user, password: pass },
    },
  });
  try {
    await client.send({
      from: `Sunday School Champions <${user}>`,
      to,
      subject: 'Activate your account - Sunday School Champions',
      content: text,
      html,
    });
  } finally {
    await client.close();
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // ——— تأكد إن المستخدم الحالي أدمن ———
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Client بـ anon key عشان نتحقق من المستخدم الحالي
    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // تحقق من إن المستخدم أدمن
    const { data: profile, error: profErr } = await supabaseUser
      .from('profiles')
      .select('role, permissions')
      .eq('id', user.id)
      .single();

    // ——— اقرأ البيانات ———
    const body = await req.json();

    // الأدمن بيعمل كل حاجة. الخادم بصلاحية "عرض وإضافة الخدام" (مباشرة) بيقدر يضيف خادم جديد بس
    const isPrimary = profile?.role === 'admin';
    const isAdmin = isPrimary || profile?.permissions?.admin === 'direct'; // خادم بصلاحية أدمن = أدمن داخل البرنامج
    const canAddServant =
      profile?.role === 'servant' &&
      profile?.permissions?.servants_add === 'direct' &&
      !body.action; // الإنشاء بس، مش تعديل ولا مسح ولا إعادة إرسال
    if (profErr || !(isAdmin || canAddServant)) {
      return new Response(JSON.stringify({ error: 'Forbidden — ليس لديك صلاحية' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // حسابات الأدمن (الأساسي وخدام الأدمن) مينفعش يتعدّلوا أو يتوقّفوا أو يتمسحوا إلا من الأدمن الأساسي
    if (body.id && !isPrimary) {
      const guard = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const { data: target } = await guard.from('profiles').select('role, permissions').eq('id', body.id).maybeSingle();
      if (target && (target.role === 'admin' || target.permissions?.admin === 'direct')) {
        return new Response(JSON.stringify({ error: 'حساب الأدمن ده بيتعدّل من الأدمن الأساسي بس' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // حذف خادم: بيمسح حساب الدخول نفسه (profile + staff_events بيتمسحوا cascade)
    if (body.action === 'delete') {
      const admin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const { data: target } = await admin.from('profiles').select('role').eq('id', body.id).maybeSingle();
      if (target?.role !== 'servant') {
        return new Response(JSON.stringify({ error: 'مش خادم' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { error: delErr } = await admin.auth.admin.deleteUser(body.id);
      if (delErr) {
        return new Response(JSON.stringify({ error: delErr.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ——— تعديل بيانات خادم (الاسم، التليفون، الإيميل، تاريخ الميلاد) ———
    if (body.action === 'update') {
      const admin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const { data: target } = await admin.from('profiles').select('role').eq('id', body.id).maybeSingle();
      if (target?.role !== 'servant') return jsonRes({ error: 'مش خادم' }, 400);

      const name = String(body.display_name ?? '').trim();
      const email = String(body.email ?? '').trim().toLowerCase();
      if (!name) return jsonRes({ error: 'الاسم مطلوب' }, 400);
      if (!email.includes('@')) return jsonRes({ error: 'الإيميل مش صح' }, 400);
      const birth = parseBirth(body.birth_date);
      const phone = String(body.phone ?? '').trim() || null;

      const { data: dupe } = await admin.from('profiles').select('id').eq('email', email).neq('id', body.id).maybeSingle();
      if (dupe) return jsonRes({ error: 'الإيميل ده مستخدم قبل كده' }, 409);

      const { error: authErr } = await admin.auth.admin.updateUserById(body.id, { email, email_confirm: true });
      if (authErr) return jsonRes({ error: authErr.message }, 400);

      const { error: upErr } = await admin
        .from('profiles')
        .update({ display_name: name, email, login_name: email, phone, birth_date: birth })
        .eq('id', body.id);
      if (upErr) return jsonRes({ error: upErr.message }, 400);
      return jsonRes({ ok: true });
    }

    // ——— إعادة تعيين كلمة السر: بنبطل الباسورد القديم ونرجّع الخادم للتفعيل ويختار باسورد جديد ———
    if (body.action === 'reset_activation') {
      const admin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const { data: p } = await admin
        .from('profiles')
        .select('role, email, display_name, birth_date')
        .eq('id', body.id)
        .maybeSingle();
      if (p?.role !== 'servant') return jsonRes({ error: 'مش خادم' }, 400);
      if (!p.email || !p.birth_date) return jsonRes({ error: 'الإيميل أو تاريخ الميلاد ناقص' }, 400);

      // الباسورد القديم بيتغير لقيمة عشوائية، فمحدش يقدر يدخل بيه غير لما الخادم يفعّل تاني
      const { error: authErr } = await admin.auth.admin.updateUserById(body.id, { password: randomPassword() });
      if (authErr) return jsonRes({ error: authErr.message }, 500);
      const { error: flagErr } = await admin.from('profiles').update({ must_change_password: true }).eq('id', body.id);
      if (flagErr) return jsonRes({ error: flagErr.message }, 500);

      try {
        await sendActivationEmail(p.email, p.display_name, p.email, String(p.birth_date));
      } catch (e) {
        return jsonRes({ error: (e as Error).message }, 502);
      }
      return jsonRes({ ok: true });
    }

    // ——— إعادة إرسال إيميل التفعيل لخادم لسه ما فعّلش حسابه ———
    if (body.action === 'resend_email') {
      const admin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const { data: p } = await admin
        .from('profiles')
        .select('role, email, display_name, birth_date, must_change_password')
        .eq('id', body.id)
        .maybeSingle();
      if (p?.role !== 'servant') return jsonRes({ error: 'مش خادم' }, 400);
      if (!p.must_change_password) return jsonRes({ error: 'الحساب ده اتفعّل قبل كده' }, 409);
      if (!p.email || !p.birth_date) return jsonRes({ error: 'الإيميل أو تاريخ الميلاد ناقص' }, 400);
      try {
        await sendActivationEmail(p.email, p.display_name, p.email, String(p.birth_date));
      } catch (e) {
        return jsonRes({ error: (e as Error).message }, 502);
      }
      return jsonRes({ ok: true });
    }

    // ——— إنشاء خادم بالبيانات الجديدة (اسم + تليفون + إيميل + تاريخ ميلاد) ———
    if (body.email !== undefined) {
      const admin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const name = String(body.display_name ?? '').trim();
      const email = String(body.email ?? '').trim().toLowerCase();
      if (!name || !email.includes('@')) return jsonRes({ error: 'بيانات ناقصة' }, 400);
      const birth = parseBirth(body.birth_date);
      const phone = String(body.phone ?? '').trim() || null;

      const { data: dupe } = await admin.from('profiles').select('id').eq('email', email).maybeSingle();
      if (dupe) return jsonRes({ error: `الإيميل ${email} موجود قبل كده` }, 409);

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password: randomPassword(),
        email_confirm: true,
      });
      if (createErr) return jsonRes({ error: createErr.message }, 400);

      const { error: profErr } = await admin.from('profiles').insert({
        id: created.user.id,
        role: 'servant',
        login_name: email,
        display_name: name,
        email,
        phone,
        birth_date: birth,
        must_change_password: true,
        is_active: true,
      });
      if (profErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return jsonRes({ error: profErr.message }, 400);
      }

      const ids: number[] = Array.isArray(body.event_ids) ? body.event_ids : [];
      if (ids.length > 0) {
        const { error: evtErr } = await admin
          .from('staff_events')
          .insert(ids.map((eid) => ({ staff_id: created.user.id, event_id: eid })));
        if (evtErr) return jsonRes({ error: evtErr.message }, 400);
      }
      let emailSent = true;
      let emailError = '';
      try {
        await sendActivationEmail(email, name, email, birth);
      } catch (e) {
        emailSent = false;
        emailError = (e as Error).message;
      }
      return jsonRes({ ok: true, id: created.user.id, email_sent: emailSent, email_error: emailError });
    }

    const { login_name, display_name, password, event_ids } = body;

    if (!login_name?.trim() || !display_name?.trim() || !password?.trim()) {
      return new Response(JSON.stringify({ error: 'بيانات ناقصة' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (password.length < 8) {
      return new Response(JSON.stringify({ error: 'كلمة السر لازم تكون 8 حروف على الأقل' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ——— إنشاء الـ user بـ service_role ———
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // اسم الدخول بيبقى الـ email المؤقت (login_name@servants.local)
    // UUID عشان الاسم العربي ممكن يترفض كإيميل (الدخول بيتم بالاسم عن طريق resolve_login)
    const fakeEmail = `${crypto.randomUUID()}@servants.local`;

    // تأكد مفيش حساب بنفس اسم الدخول
    const { data: existing } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('login_name', login_name.trim())
      .maybeSingle();

    if (existing) {
      return new Response(JSON.stringify({ error: `اسم الدخول "${login_name.trim()}" موجود قبل كده` }), {
        status: 409,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: newUser, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: fakeEmail,
      password: password.trim(),
      email_confirm: true, // bypass email confirmation
    });

    if (createErr) {
      return new Response(JSON.stringify({ error: createErr.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ——— إنشاء الـ profile ———
    const { error: profileErr } = await supabaseAdmin.from('profiles').insert({
      id: newUser.user.id,
      role: 'servant',
      login_name: login_name.trim(),
      display_name: display_name.trim(),
      must_change_password: true,
      is_active: true,
    });

    if (profileErr) {
      // cleanup the auth user if profile insert fails
      await supabaseAdmin.auth.admin.deleteUser(newUser.user.id);
      return new Response(JSON.stringify({ error: profileErr.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ——— إسناد الفعاليات ———
    const ids: number[] = Array.isArray(event_ids) ? event_ids : [];
    if (ids.length > 0) {
      const rows = ids.map((eid) => ({ staff_id: newUser.user.id, event_id: eid }));
      const { error: evtErr } = await supabaseAdmin.from('staff_events').insert(rows);
      if (evtErr) {
        return new Response(JSON.stringify({ error: evtErr.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(
      JSON.stringify({ ok: true, id: newUser.user.id }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
