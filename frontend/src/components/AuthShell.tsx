import type { ReactNode } from "react";
import { LogoFull } from "./Logo";

/** Kerangka halaman autentikasi konsisten (login admin & Portal Mitra). */
export function AuthShell({ badge, title, subtitle, children, footer }: {
  badge?: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="auth-bg min-h-screen flex items-center justify-center p-4 overflow-hidden relative">
      <span className="ab-blob ab1" />
      <span className="ab-blob ab2" />
      <span className="ab-blob ab3" />
      <span className="ab-blob ab4" />

      <div className="ab-cardin relative z-10 w-full max-w-md">
        <div className="bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/40 overflow-hidden">
          <div className="h-2 bg-gradient-to-r from-teal-400 via-blue-500 to-amber-400" />
          <div className="p-8">
            <div className="flex justify-center mb-5 ab-logopop"><LogoFull /></div>
            {badge && <div className="flex justify-center mb-3">{badge}</div>}
            <h1 className="text-center text-xl font-bold text-slate-800">{title}</h1>
            <p className="text-center text-sm text-slate-500 mb-6">{subtitle}</p>
            {children}
            {footer && <div className="mt-5">{footer}</div>}
          </div>
        </div>
        <p className="text-center text-white/70 text-xs mt-4">© PT Distriversa Buanamas (DBM) · Distributor Pharmaceutical, Cosmetic, Consumer &amp; Food</p>
      </div>

      <style>{`
        .auth-bg{background:linear-gradient(125deg,#0b1f3a,#0e7490,#1d4ed8,#0f766e);background-size:300% 300%;animation:abshift 14s ease infinite}
        @keyframes abshift{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
        .ab-blob{position:absolute;border-radius:9999px;filter:blur(50px);opacity:.55;mix-blend-mode:screen}
        .ab1{width:380px;height:380px;background:#2dd4bf;top:-80px;left:-60px;animation:abf1 12s ease-in-out infinite}
        .ab2{width:320px;height:320px;background:#fbbf24;bottom:-80px;right:-40px;animation:abf2 15s ease-in-out infinite}
        .ab3{width:300px;height:300px;background:#a78bfa;top:30%;right:8%;animation:abf1 18s ease-in-out infinite}
        .ab4{width:260px;height:260px;background:#38bdf8;bottom:10%;left:6%;animation:abf2 13s ease-in-out infinite}
        @keyframes abf1{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(40px,30px) scale(1.12)}}
        @keyframes abf2{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-40px,-30px) scale(1.1)}}
        .ab-cardin{animation:abcardin .6s cubic-bezier(.16,1,.3,1) both}
        @keyframes abcardin{from{opacity:0;transform:translateY(24px) scale(.97)}to{opacity:1;transform:none}}
        .ab-logopop{animation:ablogo .7s .15s cubic-bezier(.16,1,.3,1) both}
        @keyframes ablogo{from{opacity:0;transform:scale(.8)}to{opacity:1;transform:scale(1)}}
      `}</style>
    </div>
  );
}

/** Input ber-ikon yang dipakai di form auth. */
export function AuthInput({ icon, ...props }: { icon: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">{icon}</span>
      <input {...props} className="w-full pl-10 pr-3 py-3 rounded-xl border-2 border-slate-200 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/15 outline-none transition" />
    </div>
  );
}

export function AuthButton({ loading, children }: { loading?: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={loading}
      className="w-full py-3 rounded-xl text-white font-semibold text-base shadow-lg transition hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60"
      style={{ background: "linear-gradient(135deg,#0e9488,#2563eb)" }}>
      {children}
    </button>
  );
}
