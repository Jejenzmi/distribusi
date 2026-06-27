// Rekonstruksi logo DBM — PT Distriversa Buanamas sebagai SVG.
// Ganti dengan file asli (PNG/SVG) bila tersedia.

export function Emblem({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="32" cy="32" rx="30" ry="20" fill="#0e2a52" opacity="0.06" />
      {/* swoosh teal */}
      <path d="M6 38 C 18 14, 46 14, 58 28 C 48 22, 24 24, 14 40 Z" fill="#1aa6a0" />
      {/* swoosh gold */}
      <path d="M58 26 C 46 50, 18 50, 6 36 C 16 42, 40 40, 50 24 Z" fill="#c89b3c" />
      <circle cx="46" cy="22" r="4.5" fill="#1aa6a0" />
    </svg>
  );
}

/** Logo penuh (DBM + nama perusahaan + tagline) — untuk login. */
export function LogoFull({ light = false }: { light?: boolean }) {
  const navy = light ? "#ffffff" : "#13284b";
  const sub = light ? "rgba(255,255,255,.8)" : "#5b6b85";
  return (
    <div className="flex items-center gap-3">
      <Emblem size={52} />
      <div className="leading-none">
        <div className="flex items-baseline gap-2">
          <span style={{ color: navy, fontFamily: "Georgia, 'Times New Roman', serif" }} className="text-3xl font-extrabold tracking-tight">DBM</span>
        </div>
        <div style={{ color: navy, fontFamily: "Georgia, serif" }} className="text-base font-bold tracking-wide mt-1">PT. DISTRIVERSA BUANAMAS</div>
        <div style={{ color: sub }} className="text-[9px] tracking-wider mt-0.5">DISTRIBUTOR OF PHARMACEUTICAL, COSMETIC, CONSUMER &amp; FOOD PRODUCTS</div>
      </div>
    </div>
  );
}

/** Logo ringkas — untuk sidebar (latar gelap). */
export function LogoCompact() {
  return (
    <div className="flex items-center gap-3">
      <Emblem size={40} />
      <div className="leading-none">
        <div className="text-white font-extrabold text-lg tracking-tight" style={{ fontFamily: "Georgia, serif" }}>DBM</div>
        <div className="text-[10px] text-slate-400 font-semibold tracking-wide">DISTRIVERSA BUANAMAS</div>
      </div>
    </div>
  );
}
