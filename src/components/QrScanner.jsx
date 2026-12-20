import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

// قارئ QR بالكاميرا الخلفية.
// variant="member": شاشة دخول المخدوم بالكارت (ملء الشاشة، فلاش، إدخال يدوي، إلغاء). بتقف بعد أول قراءة.
// variant="servant": نص الشاشة فوق لتسجيل الحضور. بتفضل شغالة، وبتقرأ كل كارت، ومش بتكرر نفس الكارت في فترة قصيرة.
export default function QrScanner({ onResult, onClose, variant = 'member', eventName = '', children }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const trackRef = useRef(null);
  const [err, setErr] = useState('');
  const [flashOn, setFlashOn] = useState(false);
  const [canFlash, setCanFlash] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');
  const continuous = variant === 'servant';
  // نقرأ آخر onResult من ref، علشان تغيّر الدالة ما يقفلش الكاميرا ويفتحها من جديد
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  useEffect(() => {
    let stream = null;
    let frame = null;
    let done = false;
    let lastCode = '';
    let lastAt = 0;

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        const video = videoRef.current;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play();
        trackRef.current = stream.getVideoTracks()[0] ?? null;
        setCanFlash(!!trackRef.current?.getCapabilities?.()?.torch);
        tick();
      } catch (e) {
        console.error(e);
        setErr('ما قدرناش نفتح الكاميرا. اسمح للموقع بالكاميرا من إعدادات المتصفح.');
      }
    }

    function tick() {
      if (done) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h);
        const code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
        if (code && code.data) {
          const now = Date.now();
          const repeat = code.data === lastCode && now - lastAt < 2500;
          if (!repeat) {
            lastCode = code.data;
            lastAt = now;
            if (!continuous) done = true;
            onResultRef.current(code.data);
            if (!continuous) return;
          }
        }
      }
      frame = requestAnimationFrame(tick);
    }

    start();
    return () => {
      done = true;
      if (frame) cancelAnimationFrame(frame);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
    };
  }, [continuous]);

  async function toggleFlash() {
    const t = trackRef.current;
    if (!t) return;
    const next = !flashOn;
    try {
      await t.applyConstraints({ advanced: [{ torch: next }] });
      setFlashOn(next);
    } catch {
      setErr('الفلاش مش مدعوم على الجهاز ده');
    }
  }

  const video = <video ref={videoRef} className="absolute inset-0 h-full w-full object-cover" muted playsInline />;
  const hiddenCanvas = <canvas ref={canvasRef} className="hidden" />;

  if (variant === 'servant') {
    return (
      <div>
        <div className="relative h-72 overflow-hidden rounded-t-2xl bg-slate-900">
          {video}
          {hiddenCanvas}
          {eventName && (
            <span className="absolute right-3 top-3 z-20 rounded-full bg-slate-900/70 px-3 py-1.5 text-xs font-extrabold text-white">
              🎪 {eventName}
            </span>
          )}
          <button
            type="button"
            onClick={toggleFlash}
            disabled={!canFlash}
            aria-label="الفلاش"
            className={`absolute left-3 top-3 z-20 grid h-10 w-10 place-items-center rounded-full text-base disabled:opacity-40 ${
              flashOn ? 'bg-amber-400 text-slate-900' : 'bg-slate-900/70 text-white'
            }`}
          >
            🔦
          </button>
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
            <div className="relative h-44 w-44 rounded-2xl shadow-[0_0_0_9999px_rgba(15,23,42,0.42)]">
              <span className="absolute -left-0.5 -top-0.5 h-9 w-9 rounded-tl-2xl border-l-4 border-t-4 border-cyan-400" />
              <span className="absolute -right-0.5 -top-0.5 h-9 w-9 rounded-tr-2xl border-r-4 border-t-4 border-cyan-400" />
              <span className="absolute -bottom-0.5 -left-0.5 h-9 w-9 rounded-bl-2xl border-b-4 border-l-4 border-amber-400" />
              <span className="absolute -bottom-0.5 -right-0.5 h-9 w-9 rounded-br-2xl border-b-4 border-r-4 border-amber-400" />
            </div>
          </div>
          <div className="absolute inset-x-3 bottom-3 z-20 rounded-xl bg-white/90 px-3 py-1.5 text-center text-slate-900">
            <strong className="block text-xs font-extrabold">📷 وجّه الكاميرا على الـ QR اللي على ID المخدوم</strong>
          </div>
        </div>
        {err && <p className="px-3 pt-2 text-sm font-semibold text-red-600">{err}</p>}
        {children}
      </div>
    );
  }

  // شاشة دخول المخدوم (ملء الشاشة)
  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900 text-white">
      {video}
      {hiddenCanvas}

      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 bg-gradient-to-b from-slate-900/80 to-transparent p-5">
        <span className="rounded-full border border-white/25 bg-white/15 px-4 py-2 text-sm font-extrabold backdrop-blur">
          🪪 بوابة دخول المخدوم
        </span>
        <span className="flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3 py-2 text-xs font-bold backdrop-blur">
          <i className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10B981]" />
          جاهز للمسح
        </span>
      </div>

      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
        <div className="relative h-60 w-60 rounded-[28px] shadow-[0_0_0_9999px_rgba(15,23,42,0.48)]">
          <span className="absolute -left-1 -top-1 h-12 w-12 rounded-tl-3xl border-l-[5px] border-t-[5px] border-orange-500" />
          <span className="absolute -right-1 -top-1 h-12 w-12 rounded-tr-3xl border-r-[5px] border-t-[5px] border-amber-500" />
          <span className="absolute -bottom-1 -left-1 h-12 w-12 rounded-bl-3xl border-b-[5px] border-l-[5px] border-amber-500" />
          <span className="absolute -bottom-1 -right-1 h-12 w-12 rounded-br-3xl border-b-[5px] border-r-[5px] border-cyan-500" />
          <span className="absolute inset-3 rounded-[18px] border-2 border-cyan-500/45" />
          <span className="scan-laser absolute inset-x-[10%] h-[3px] bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_14px_#F97316]" />
        </div>
        <div className="mt-6 rounded-2xl border border-white/20 bg-slate-800/70 px-5 py-2.5 text-center shadow-lg backdrop-blur">
          <span className="block text-sm font-extrabold">🪪 وجّه الكاميرا على الـ QR اللي على الكارت</span>
          <span className="block text-xs text-slate-300">Point your camera at the QR code on your ID card</span>
        </div>
      </div>

      {err && (
        <p className="absolute inset-x-4 bottom-40 z-20 rounded-xl bg-red-600/90 p-2 text-center text-sm font-bold">{err}</p>
      )}

      <div className="absolute inset-x-0 bottom-0 z-10 p-5">
        <div className="flex items-center justify-between gap-3 rounded-3xl border border-white/20 bg-slate-800/70 px-4 py-3.5 backdrop-blur-xl">
          <button
            type="button"
            onClick={toggleFlash}
            disabled={!canFlash}
            className={`flex flex-col items-center gap-1 text-xs font-bold disabled:opacity-40 ${flashOn ? 'text-amber-300' : ''}`}
          >
            <span className={`grid h-11 w-11 place-items-center rounded-full border border-white/25 text-lg ${flashOn ? 'bg-amber-400 text-slate-900' : 'bg-white/15'}`}>🔦</span>
            فلاش
          </button>
          <button type="button" onClick={() => setManualOpen(true)} className="flex flex-col items-center gap-1 text-xs font-bold">
            <span className="grid h-11 w-11 place-items-center rounded-full border border-white/25 bg-white/15 text-lg">⌨️</span>
            إدخال يدوي
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-gradient-to-r from-orange-500 to-red-500 px-7 py-3 font-extrabold shadow-lg shadow-red-500/30"
          >
            إلغاء
          </button>
        </div>
      </div>

      {manualOpen && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-slate-900/80 p-6 backdrop-blur-sm">
          <form
            className="w-full rounded-3xl bg-white p-6 text-center text-slate-900"
            onSubmit={(e) => {
              e.preventDefault();
              const v = manualValue.trim();
              if (!v) return;
              setManualOpen(false);
              onResult(v);
            }}
          >
            <h3 className="mb-3 font-extrabold">أدخل رقم الكارت الخاص بك</h3>
            <input
              value={manualValue}
              onChange={(e) => setManualValue(e.target.value)}
              autoFocus
              placeholder="الكود"
              className="mb-4 w-full rounded-2xl border-2 border-slate-300 p-3 text-center"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setManualOpen(false)} className="flex-1 rounded-xl bg-slate-100 py-3 font-bold">
                إغلاق
              </button>
              <button type="submit" className="flex-1 rounded-xl bg-orange-500 py-3 font-bold text-white">
                دخول للموقع
              </button>
            </div>
          </form>
        </div>
      )}

      <style>{`@keyframes scanLaser{0%,100%{top:15%}50%{top:85%}} .scan-laser{animation:scanLaser 2.2s infinite ease-in-out}`}</style>
    </div>
  );
}
