/**
 * offlineQueue.js
 *
 * طابور محلي للمسحات اللي اتسجّلت وهو offline.
 * بيستخدم IndexedDB عشان البيانات متتمسحش لو الصفحة اتقفلت.
 *
 * كل سجل فيه:
 *   id          — UUID بيتعمل محلياً (لمنع التكرار)
 *   card_code   — كود الكارت أو الـ short_code
 *   event_id    — رقم الفعالية
 *   service_date — تاريخ الخدمة (Cairo) وقت الحفظ
 *   queued_at   — وقت الحفظ (ISO string)
 *   kid_name    — اسم المخدوم لو اتعرف (عشان نعرضه في الـ UI)
 */

const DB_NAME = 'sunday_offline';
const STORE   = 'pending_scans';
const DB_VER  = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        // index عشان نتحقق من التكرار: card_code + event_id + service_date
        store.createIndex('dedup', ['card_code', 'event_id', 'service_date'], { unique: false });
      }
    };
    req.onsuccess  = (e) => resolve(e.target.result);
    req.onerror    = (e) => reject(e.target.error);
  });
}

/** يولّد UUID بسيط متوافق مع كل المتصفحات */
function uid() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Cairo date string "YYYY-MM-DD" */
function cairoDate() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
}

/**
 * يحفظ مسحة في الطابور.
 * بيتحقق الأول لو نفس card_code + event_id + service_date موجود → يرفض (duplicate).
 * @returns {Promise<'queued'|'duplicate'>}
 */
export async function enqueue({ card_code, event_id, kid_name = '' }) {
  const db = await openDB();
  const service_date = cairoDate();

  // فحص التكرار المحلي
  const existing = await new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const idx   = store.index('dedup');
    const req   = idx.getAll(IDBKeyRange.only([card_code, event_id, service_date]));
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
  if (existing.length > 0) return 'duplicate';

  const record = {
    id: uid(),
    card_code,
    event_id,
    service_date,
    queued_at: new Date().toISOString(),
    kid_name,
  };

  await new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req   = store.add(record);
    req.onsuccess = () => resolve();
    req.onerror   = (e) => reject(e.target.error);
  });

  return 'queued';
}

/** يرجع كل السجلات المنتظِرة */
export async function getPending() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const req   = store.getAll();
    req.onsuccess = (e) => resolve(e.target.result ?? []);
    req.onerror   = (e) => reject(e.target.error);
  });
}

/** يحذف سجل واحد بعد ما يتسجّل بنجاح */
export async function remove(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req   = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror   = (e) => reject(e.target.error);
  });
}

/** عدد السجلات المنتظِرة (للعرض في الـ badge) */
export async function pendingCount() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const req   = store.count();
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror   = (e) => reject(e.target.error);
  });
}
