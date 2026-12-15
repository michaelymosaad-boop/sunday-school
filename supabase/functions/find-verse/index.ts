// Edge Function: find-verse
// الأدمن بيكتب وصف للآية (مثلاً: "الرب راعيّ")، والدالة بتجيب الآية من ترجمة فاندايك
// بالتشكيل، ومعاها المرجع. الأدمن بيراجع الآية قبل ما يحفظها.
// بتستخدم Google Gemini (طبقة مجانية). المفتاح GEMINI_API_KEY بيتحط كسر في Supabase،
// واسم الموديل في GEMINI_MODEL (اختياري، الافتراضي gemini-3.5-flash-lite).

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

const SYSTEM = `أنت خبير في الكتاب المقدس بالعربي، ترجمة فاندايك (1865).
المطلوب: من وصف المستخدم، تحدد آية واحدة من ترجمة فاندايك بنصها الحرفي، مع التشكيل الكامل.
قواعد صارمة:
- النص لازم يكون حرفياً من ترجمة فاندايك، ومش تأليف ولا تلخيص.
- المرجع بالاسم العربي للسفر ورقم الإصحاح والآية بأرقام عربية هندية، مثال: "فيلبي ٤:٤" أو "مزمور ٢٣:١".
- لو مش متأكد من النص الحرفي أو الوصف مش واضح، رجّع error بدل ما تخمّن.
- رجّع JSON بس، من غير أي كلام تاني، بالشكل ده:
  {"text": "...", "reference": "..."}
  أو {"error": "..."}`;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);

    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !user) return json({ error: 'Unauthorized' }, 401);

    const { data: profile, error: profErr } = await supabaseUser
      .from('profiles')
      .select('role, permissions')
      .eq('id', user.id)
      .single();
    const isAdminLike = profile?.role === 'admin' || profile?.permissions?.admin === 'direct';
    if (profErr || !isAdminLike) return json({ error: 'Forbidden — admins only' }, 403);

    const body = await req.json();
    const description = String(body?.description ?? '').trim();
    if (description.length < 2) return json({ error: 'اكتب وصف للآية الأول' }, 400);

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) return json({ error: 'مفتاح الـ AI مش متظبط على السيرفر' }, 500);
    const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'x-goog-api-key': apiKey,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text: `الوصف: ${description}` }] }],
          generationConfig: { maxOutputTokens: 400, responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) {
      // التفاصيل التقنية بتتسجل في اللوج بس، والمستخدم بيشوف رسالة مفهومة
      const detail = (await res.text()).slice(0, 300);
      console.error('gemini error', res.status, detail);
      if (res.status === 429 || res.status === 503) {
        return json({ error: 'خدمة الـ AI مشغولة دلوقتي. جرّب بعد دقايق.' }, 503);
      }
      if (res.status === 401 || res.status === 403) {
        return json({ error: 'مفتاح الـ AI مش شغال. كلّم الأدمن الرئيسي.' }, 500);
      }
      // خطأ مش معروف: الـ AI يشرحه بكلام بسيط، ولو هو كمان واقع نرجع للرسالة الثابتة
      const msg = await friendlyError(apiKey, model, `status ${res.status}: ${detail}`);
      return json({ error: msg }, 502);
    }

    const data = await res.json();
    const raw = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((p: { text?: string }) => p.text ?? '')
      .join('')
      .trim();

    // بنطلع الـ JSON من الرد حتى لو جاي في كود بلوك
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return json({ error: 'مقدرناش نفهم الرد. جرّب توصف الآية بشكل تاني.' }, 502);
    let parsed: { text?: string; reference?: string; error?: string };
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      return json({ error: 'مقدرناش نفهم الرد. جرّب توصف الآية بشكل تاني.' }, 502);
    }
    // الـ AI بيرجع error لما الوصف مش واضح: بنعرضه كتوضيح مطلوب مش كخطأ
    if (parsed.error) return json({ error: `محتاج توضيح أكتر: ${parsed.error}` }, 422);
    if (!parsed.text || !parsed.reference) {
      return json({ error: 'مش لاقيين آية واضحة للوصف ده. جرّب تكتب كلمات من الآية.' }, 422);
    }

    return json({ text: String(parsed.text).trim(), reference: String(parsed.reference).trim() });
  } catch (e) {
    console.error('find-verse error', e);
    return json({ error: 'حصلت مشكلة غير متوقعة. جرّب تاني.' }, 500);
  }
});

const FALLBACK_ERROR = 'حصلت مشكلة مع خدمة الـ AI. جرّب تاني بعد شوية.';

// بيطلب من الـ AI يشرح الخطأ بكلام بسيط للأدمن. لو فشل أو اتأخر (8 ثواني) بيرجع الرسالة الثابتة
async function friendlyError(apiKey: string, model: string, tech: string): Promise<string> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [{ text:
              'اكتب جملة أو جملتين بالعربي البسيط لأدمن بيستخدم تطبيق مدارس الأحد، ' +
              'توضح إن البحث عن الآية فشل، وتقترح خطوة واحدة يعملها. ' +
              'ما تذكرش أي تفاصيل تقنية ولا أكواد. ' +
              `التفاصيل (للفهم بس): ${tech}` }],
          }],
          generationConfig: { maxOutputTokens: 120 },
        }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return FALLBACK_ERROR;
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((p: { text?: string }) => p.text ?? '')
      .join('')
      .trim();
    return text && text.length < 300 ? text : FALLBACK_ERROR;
  } catch {
    return FALLBACK_ERROR;
  }
}
