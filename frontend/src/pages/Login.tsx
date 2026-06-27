import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../store/auth";
import { apiError } from "../lib/api";
import { LogoFull } from "../components/Logo";

export default function Login() {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const login = useAuth((s) => s.login);
  const nav = useNavigate();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
      nav("/");
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-bg min-h-screen flex items-center justify-center p-4 overflow-hidden relative">
      {/* animated colorful blobs */}
      <span className="blob blob1" />
      <span className="blob blob2" />
      <span className="blob blob3" />
      <span className="blob blob4" />

      <div className="card-in relative z-10 w-full max-w-md">
        <div className="bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/40 overflow-hidden">
          {/* header band */}
          <div className="h-2 bg-gradient-to-r from-teal-400 via-blue-500 to-amber-400" />
          <div className="p-8">
            <div className="flex justify-center mb-6 logo-pop">
              <LogoFull />
            </div>
            <h1 className="text-center text-xl font-bold text-slate-800">Selamat Datang 👋</h1>
            <p className="text-center text-sm text-slate-500 mb-6">Masuk ke ERP Distribusi</p>

            <form onSubmit={submit} className="space-y-4">
              <div className="field">
                <label className="text-xs font-semibold text-slate-600">Username</label>
                <div className="mt-1 relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">👤</span>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoFocus
                    className="w-full pl-10 pr-3 py-3 rounded-xl border-2 border-slate-200 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/15 outline-none transition"
                  />
                </div>
              </div>
              <div className="field">
                <label className="text-xs font-semibold text-slate-600">Password</label>
                <div className="mt-1 relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">🔒</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-3 py-3 rounded-xl border-2 border-slate-200 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/15 outline-none transition"
                  />
                </div>
              </div>

              {error && (
                <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2 shake">{error}</div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl text-white font-semibold text-base shadow-lg transition hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60"
                style={{ background: "linear-gradient(135deg,#0e9488,#2563eb)" }}
              >
                {loading ? "Memproses..." : "Masuk →"}
              </button>
            </form>

            <div className="mt-5 text-center text-xs text-slate-400">admin / admin123 · staff / staff123</div>
            <div className="mt-2 text-center">
              <a href="/portal" className="text-xs font-medium text-teal-700 hover:underline">Masuk sebagai Mitra (Portal) →</a>
            </div>
          </div>
        </div>
        <p className="text-center text-white/70 text-xs mt-4">© PT Distriversa Buanamas · ERP Distribusi</p>
      </div>

      <style>{`
        .login-bg{
          background: linear-gradient(125deg,#0b1f3a,#0e7490,#1d4ed8,#0f766e);
          background-size: 300% 300%;
          animation: bgshift 14s ease infinite;
        }
        @keyframes bgshift{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
        .blob{position:absolute;border-radius:9999px;filter:blur(50px);opacity:.55;mix-blend-mode:screen;}
        .blob1{width:380px;height:380px;background:#2dd4bf;top:-80px;left:-60px;animation:float1 12s ease-in-out infinite}
        .blob2{width:320px;height:320px;background:#fbbf24;bottom:-80px;right:-40px;animation:float2 15s ease-in-out infinite}
        .blob3{width:300px;height:300px;background:#a78bfa;top:30%;right:8%;animation:float1 18s ease-in-out infinite}
        .blob4{width:260px;height:260px;background:#38bdf8;bottom:10%;left:6%;animation:float2 13s ease-in-out infinite}
        @keyframes float1{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(40px,30px) scale(1.12)}}
        @keyframes float2{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-40px,-30px) scale(1.1)}}
        .card-in{animation:cardin .6s cubic-bezier(.16,1,.3,1) both}
        @keyframes cardin{from{opacity:0;transform:translateY(24px) scale(.97)}to{opacity:1;transform:none}}
        .logo-pop{animation:logopop .7s .15s cubic-bezier(.16,1,.3,1) both}
        @keyframes logopop{from{opacity:0;transform:scale(.8)}to{opacity:1;transform:scale(1)}}
        .shake{animation:shake .4s}
        @keyframes shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
      `}</style>
    </div>
  );
}
