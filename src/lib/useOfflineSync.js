/**
 * useOfflineSync.js
 *
 * Hook بيدير:
 *   - كشف الـ online / offline
 *   - رفع الطابور المحلي لـ Supabase لما الاتصال يرجع
 *   - عداد السجلات المنتظِرة (pendingCount) عشان يتعرض في الـ UI
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase.js';
import { enqueue, getPending, pendingCount, remove } from './offlineQueue.js';

export function useOfflineSync() {
  const [isOnline, setIsOnline]       = useState(() => navigator.onLine);
  const [pending,  setPending]        = useState(0);   // عدد المسحات المحفوظة محلياً
  const [syncing,  setSyncing]        = useState(false);
  const [lastSync, setLastSync]       = useState(null); // { ok, failed } لآخر sync
  const flushRef = useRef(null);                        // منع تشغيل flush مرتين

  /* ——— تحديث الـ badge (count) ——— */
  const refreshCount = useCallback(async () => {
    try {
      const n = await pendingCount();
      setPending(n);
    } catch { /* IndexedDB not available */ }
  }, []);

  /* ——— رفع الطابور كله لـ Supabase ——— */
  const flush = useCallback(async () => {
    if (flushRef.current) return; // فعلاً شغّال
    flushRef.current = true;
    setSyncing(true);
    let ok = 0;
    let failed = 0;
    let dupes = 0;
    try {
      const items = await getPending();
      for (const item of items) {
        try {
          const { data, error } = await supabase.rpc('record_scan', {
            p_card_code: item.card_code,
            p_event_id:  item.event_id,
          });
          if (error) {
            // لو الفعالية خلصت أو مش موجودة → نمسح من الطابور (مش هيتسجل أبداً)
            const unrecoverable = error.message?.includes('event not found')
              || error.message?.includes('not today');
            if (unrecoverable) {
              await remove(item.id);
              failed++;
            } else {
              failed++;
            }
          } else {
            // 'closed' أو 'not_today' → الفعالية خلصت أو مش النهارده → نمسح بدون عدّ كـ ok
            if (data?.type === 'closed' || data?.type === 'not_today') {
              await remove(item.id);
              failed++;
            } else if (data?.type === 'duplicate') {
              await remove(item.id);
              dupes++;
            } else {
              // ok أو unknown → اتعالجوا
              await remove(item.id);
              ok++;
            }
          }
        } catch {
          failed++;
        }
      }
    } catch { /* ignore */ }
    setLastSync({ ok, failed, dupes });
    setSyncing(false);
    flushRef.current = false;
    await refreshCount();
  }, [refreshCount]);

  /* ——— متابعة حالة الشبكة ——— */
  useEffect(() => {
    const handleOnline  = () => { setIsOnline(true);  flush(); };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online',  handleOnline);
    window.addEventListener('offline', handleOffline);

    // اللي اتجمع قبل فتح الصفحة دي → حاول ترفعه فوراً لو online
    if (navigator.onLine) flush();
    refreshCount();

    return () => {
      window.removeEventListener('online',  handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flush, refreshCount]);

  /**
   * بيحاول يسجّل مسحة:
   * - لو online: يبعتها لـ Supabase مباشرة
   * - لو offline (أو فشل الـ network): يحفظها في IndexedDB
   *
   * @returns {{ type, text, ok, savedOffline? }}
   */
  const recordScan = useCallback(async ({ card_code, event_id, kid_name }) => {
    if (navigator.onLine) {
      try {
        const { data, error } = await supabase.rpc('record_scan', {
          p_card_code: card_code,
          p_event_id:  Number(event_id),
        });
        if (error) {
          // خطأ شبكة حقيقي (not a business-logic error) → نحفظ offline
          if (isNetworkError(error)) {
            return await saveOffline({ card_code, event_id, kid_name });
          }
          throw error;
        }
        return data; // { type, kid, points, position }
      } catch (e) {
        if (isNetworkError(e)) {
          return await saveOffline({ card_code, event_id, kid_name });
        }
        throw e;
      }
    } else {
      return await saveOffline({ card_code, event_id, kid_name });
    }

    async function saveOffline({ card_code, event_id, kid_name }) {
      const result = await enqueue({ card_code, event_id: Number(event_id), kid_name });
      await refreshCount();
      setIsOnline(false);
      if (result === 'duplicate') {
        return { type: 'duplicate', kid: kid_name };
      }
      return { type: 'offline_queued', kid: kid_name };
    }
  }, [refreshCount]);

  return { isOnline, pending, syncing, lastSync, flush, recordScan, refreshCount };
}

/** هل الـ error ده من الشبكة وليس من السيرفر؟ */
function isNetworkError(e) {
  const msg = e?.message ?? '';
  return (
    msg === 'Failed to fetch'
    || msg.includes('NetworkError')
    || msg.includes('fetch')
    || msg.includes('network')
    || e?.code === 20 // AbortError
  );
}
