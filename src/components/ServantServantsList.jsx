import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

// قايمة الخدام للخدام: عرض بس (الاسم والتليفون وتاريخ الميلاد)، من غير إضافة ولا تعديل
export default function ServantServantsList() {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    supabase.rpc('staff_servants_list').then(({ data, error }) => {
      if (!alive) return;
      if (error) setErr(error.message);
      else setList(data ?? []);
    });
    return () => { alive = false; };
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-lg font-black text-[#1d2f52]">الخدام {list ? `(${list.length})` : ''}</h3>
      {err && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{err}</p>}
      {list === null && !err && <p className="text-sm text-slate-500">جاري التحميل...</p>}
      {list && list.length === 0 && <p className="text-sm text-slate-500">مفيش خدام لسه.</p>}
      {list && list.length > 0 && (
        <ul className="divide-y divide-[#e9cfa3] rounded-2xl border border-[#e9cfa3] bg-white">
          {list.map((s) => (
            <li key={s.id} className={`flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between ${s.is_active ? '' : 'opacity-50'}`}>
              <span className="font-bold text-[#1d2f52]">
                {s.display_name}
                {!s.is_active && <span className="ms-2 text-xs font-semibold text-slate-500">· موقوف</span>}
              </span>
              <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#684a2c]">
                <div className="flex gap-1">
                  <dt className="text-[#806039]">التليفون:</dt>
                  <dd dir="ltr" className="font-semibold">{s.phone || '—'}</dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-[#806039]">الميلاد:</dt>
                  <dd dir="ltr" className="font-semibold">{s.birth_date || '—'}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
