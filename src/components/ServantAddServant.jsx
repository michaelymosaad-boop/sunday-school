import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { DateSelect } from './EventForm.jsx';

// شاشة الخادم بصلاحية "عرض وإضافة الخدام": يشوف الخدام ويضيف خادم جديد بس
// الإضافة بتتم من Edge Function create-servant (بتتحقق من الصلاحية على السيرفر)
function normName(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ');
}
function normEmail(s) {
  return String(s ?? '').trim().toLowerCase();
}
function phoneCell(v) {
  const s = String(v ?? '').replace(/\s+/g, '').trim();
  return /^1\d{9}$/.test(s) ? '0' + s : s;
}

const EMPTY = { name: '', email: '', phone: '', birth: '' };

export default function ServantAddServant() {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [dateKey, setDateKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function load() {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, phone, is_active')
      .eq('role', 'servant')
      .order('display_name');
    if (error) return setErr(error.message);
    setList(data ?? []);
  }

  useEffect(() => {
    load();
  }, []);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    const name = normName(form.name);
    const email = normEmail(form.email);
    if (!name || !email || !form.birth) return setErr('كمّل الاسم والإيميل وتاريخ الميلاد');
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-servant', {
        body: { display_name: name, email, phone: phoneCell(form.phone), birth_date: form.birth },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setMsg(`تم إنشاء حساب "${name}" — يفعّله بنفسه من شاشة الدخول بالاسم وتاريخ الميلاد`);
      setForm(EMPTY);
      setDateKey((k) => k + 1);
      await load();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full rounded-xl border border-[#e9cfa3] bg-white px-3 py-2 text-sm';

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-3 rounded-2xl bg-white p-4 shadow">
        <h3 className="font-bold text-slate-700">خادم جديد</h3>
        <input className={input} placeholder="الاسم الثلاثي" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="grid gap-2 sm:grid-cols-2">
          <input type="email" className={input} placeholder="الإيميل" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input type="tel" className={input} placeholder="رقم الواتساب" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </div>
        <div className="space-y-1">
          <span className="block text-sm font-semibold text-slate-600">تاريخ الميلاد</span>
          <DateSelect key={dateKey} value={form.birth} onChange={(v) => setForm({ ...form, birth: v })} fromYear={1930} toYear={new Date().getFullYear()} />
        </div>
        {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
        {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-xl bg-brand-700 py-2 font-bold text-white disabled:opacity-50">
          {busy ? '...' : 'إضافة الخادم'}
        </button>
      </form>

      <div className="space-y-2 rounded-2xl bg-white p-4 shadow">
        <h3 className="font-bold text-slate-700">الخدام {list ? `(${list.length})` : ''}</h3>
        {list === null ? (
          <p className="text-sm text-slate-400">جاري التحميل...</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((s) => (
              <li key={s.id} className={`flex items-center justify-between gap-2 py-2 text-sm ${s.is_active ? '' : 'opacity-50'}`}>
                <span className="font-semibold text-slate-800">{s.display_name}</span>
                <span className="text-xs text-slate-500">{s.phone ?? ''}{s.is_active ? '' : ' · موقوف'}</span>
              </li>
            ))}
            {list.length === 0 && <li className="py-3 text-center text-sm text-slate-400">مفيش خدام</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
