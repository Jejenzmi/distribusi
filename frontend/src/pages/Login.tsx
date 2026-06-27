import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../store/auth";
import { apiError } from "../lib/api";
import { AuthShell, AuthInput, AuthButton } from "../components/AuthShell";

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
    <AuthShell
      title="Selamat Datang 👋"
      subtitle="Masuk ke ERP Distribusi"
      footer={
        <>
          <div className="text-center text-xs text-slate-400">admin / admin123 · staff / staff123</div>
          <div className="mt-2 text-center"><a href="/portal" className="text-xs font-medium text-teal-700 hover:underline">Masuk sebagai Mitra (Portal) →</a></div>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="text-xs font-semibold text-slate-600">Username</label>
          <div className="mt-1"><AuthInput icon="👤" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></div>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-600">Password</label>
          <div className="mt-1"><AuthInput icon="🔒" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        </div>
        {error && <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{error}</div>}
        <AuthButton loading={loading}>{loading ? "Memproses..." : "Masuk →"}</AuthButton>
      </form>
    </AuthShell>
  );
}
