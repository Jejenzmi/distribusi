import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../store/auth";
import { apiError } from "../lib/api";
import { Button, Input } from "../components/ui";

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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-blue-900 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-8">
        <div className="text-center mb-6">
          <div className="text-2xl font-bold text-slate-800">ERP Distribusi</div>
          <div className="text-sm text-slate-500">PT Distriversa Buanamas</div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-600">Username</label>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600">Password</label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
          <Button type="submit" disabled={loading} className="w-full justify-center">
            {loading ? "Memproses..." : "Masuk"}
          </Button>
        </form>
        <div className="mt-5 text-center text-xs text-slate-400">
          admin / admin123 &nbsp;·&nbsp; staff / staff123
        </div>
        <div className="mt-3 text-center"><a href="/portal" className="text-xs text-blue-700 hover:underline">Masuk sebagai Mitra (Portal) →</a></div>
      </div>
    </div>
  );
}
