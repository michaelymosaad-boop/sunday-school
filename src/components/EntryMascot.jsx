// شخصية داود الكرتونية (حوالي 12 سنة) ماسك كاس، ومعاها الكتاب المقدس على الشمال والصليب الذهبي على اليمين
// كلها SVG بسيط بألوان الشاشة (ذهبي + كحلي)

export function DavidMascot({ className = 'h-32 w-28' }) {
  return (
    <svg viewBox="0 0 200 240" className={className} aria-hidden="true">
      {/* الشعر الخلفي */}
      <path
        d="M52 92c-6-30 8-56 34-60 10-14 36-18 52-4 20 4 30 26 26 48 6 14 4 30-4 40l-10-10-6 12-12-14-14 12-10-16-14 10-10-12-10 6z"
        fill="#2a1a12"
      />
      {/* الرقبة */}
      <rect x="90" y="126" width="20" height="16" rx="6" fill="#a8693f" />
      {/* الإسوارة/الجسم (لبس الرعاة الكتاني) */}
      <path d="M58 150q42-16 84 0l12 80H46z" fill="#d9cdb4" stroke="#b39c74" strokeWidth="1.5" />
      <path d="M86 140q14 18 28 0" fill="none" stroke="#9a7a4a" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="54" y="188" width="92" height="9" rx="4" fill="#6b4a2a" />
      <rect x="92" y="186" width="16" height="13" rx="3" fill="#c9a24a" />
      {/* الذراع الشمال (ورا) */}
      <path d="M60 154l-22 44 12 6 24-40z" fill="#d9cdb4" stroke="#b39c74" strokeWidth="1.5" />
      <circle cx="46" cy="206" r="7" fill="#b97a4f" />
      {/* الوش */}
      <ellipse cx="100" cy="92" rx="36" ry="40" fill="#b97a4f" />
      <circle cx="64" cy="96" r="7" fill="#a8693f" />
      <circle cx="136" cy="96" r="7" fill="#a8693f" />
      {/* الشعر الأمامي المموج */}
      <path d="M64 84c2-26 20-40 38-40 18 0 34 12 36 40-10-10-22-14-36-14-14 0-26 4-38 14z" fill="#2a1a12" />
      <path d="M78 60c8-6 14-6 20-2" fill="none" stroke="#4a3022" strokeWidth="3" strokeLinecap="round" />
      {/* العيون */}
      <circle cx="86" cy="96" r="4.5" fill="#1a100a" />
      <circle cx="114" cy="96" r="4.5" fill="#1a100a" />
      <circle cx="87.5" cy="94.5" r="1.5" fill="#fff" />
      <circle cx="115.5" cy="94.5" r="1.5" fill="#fff" />
      <path d="M78 88q8-5 16 0M106 88q8-5 16 0" fill="none" stroke="#2a1a12" strokeWidth="2" strokeLinecap="round" />
      {/* الخدود والابتسامة */}
      <ellipse cx="80" cy="110" rx="6" ry="3.5" fill="#e08a6a" opacity="0.5" />
      <ellipse cx="120" cy="110" rx="6" ry="3.5" fill="#e08a6a" opacity="0.5" />
      <path d="M90 115q10 9 20 0" fill="none" stroke="#5a2e1a" strokeWidth="3" strokeLinecap="round" />
      {/* الرجلين */}
      <rect x="84" y="226" width="12" height="12" rx="4" fill="#b97a4f" />
      <rect x="104" y="226" width="12" height="12" rx="4" fill="#b97a4f" />
      {/* الذراع اليمين (ماسك الكاس) */}
      <path d="M138 154l24 26-10 8-22-26z" fill="#d9cdb4" stroke="#b39c74" strokeWidth="1.5" />
      {/* الكاس */}
      <path d="M150 128h26q-2 24-13 30q-11-6-13-30z" fill="#d4af37" stroke="#7a5a1e" strokeWidth="1.5" />
      <path d="M154 136h18" stroke="#7a5a1e" strokeWidth="1.5" />
      <rect x="161" y="158" width="6" height="12" fill="#c9a24a" />
      <ellipse cx="164" cy="172" rx="10" ry="3" fill="#b08d24" />
      {/* إيد ماسكة الكاس */}
      <circle cx="160" cy="176" r="6" fill="#b97a4f" />
    </svg>
  );
}

// الصليب الذهبي (يتحط على اليمين جنب داود)
export function GoldCross({ className = 'h-12 w-12' }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <path d="M17 3h6v14h14v6H23v14h-6V23H3v-6h14z" fill="#d4af37" stroke="#7a5f12" strokeWidth="1" />
    </svg>
  );
}

// الكتاب المقدس (يتحط على الشمال بنفس مستوى الصليب)
export function HolyBook({ className = 'h-10 w-12' }) {
  return (
    <svg viewBox="0 0 48 40" className={className} aria-hidden="true">
      <rect x="3" y="6" width="42" height="30" rx="4" fill="#6b2e1a" />
      <rect x="7" y="9" width="34" height="24" rx="2" fill="#f5ecd6" />
      <path d="M24 9v24" stroke="#d9cdb4" strokeWidth="1" />
      <rect x="22" y="14" width="4" height="12" fill="#d4af37" />
      <rect x="18" y="18" width="12" height="3" fill="#d4af37" />
    </svg>
  );
}
