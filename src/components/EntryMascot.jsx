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
