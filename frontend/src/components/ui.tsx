import type { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes } from "react";

export const fmtIDR = (n: number | string) =>
  "Rp " + Number(n).toLocaleString("id-ID", { maximumFractionDigits: 0 });

export const fmtNum = (n: number | string) => Number(n).toLocaleString("id-ID");

export const fmtDate = (d: string | Date) =>
  new Date(d).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`bg-white rounded-2xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,.05),0_12px_28px_-14px_rgba(15,23,42,.18)] ${className}`}>{children}</div>;
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between mb-6 gap-3">
      <div className="flex items-center gap-3">
        <span className="w-1.5 h-9 rounded-full bg-gradient-to-b from-teal-500 to-blue-600" />
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const styles = {
    primary: "bg-gradient-to-br from-teal-600 to-blue-700 text-white shadow-md hover:shadow-lg hover:-translate-y-px",
    secondary: "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:border-slate-400",
    danger: "bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-md hover:shadow-lg hover:-translate-y-px",
    ghost: "text-slate-600 hover:bg-slate-100",
  }[variant];
  return (
    <button
      className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-150 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:translate-y-0 disabled:shadow-none ${styles} ${className}`}
      {...props}
    />
  );
}

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-teal-500/10 focus:border-teal-500 transition ${className}`}
      {...props}
    />
  );
}

export function Select({ className = "", children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  return (
    <select
      className={`w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 text-sm bg-white focus:outline-none focus:ring-4 focus:ring-teal-500/10 focus:border-teal-500 transition ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

const badgeColors: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-600",
  CONFIRMED: "bg-blue-100 text-blue-700",
  INVOICED: "bg-green-100 text-green-700",
  RECEIVED: "bg-green-100 text-green-700",
  CANCELLED: "bg-red-100 text-red-600",
  PAID: "bg-green-100 text-green-700",
  PARTIAL: "bg-amber-100 text-amber-700",
  UNPAID: "bg-red-100 text-red-600",
};

export function Badge({ value }: { value: string }) {
  return <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide ${badgeColors[value] ?? "bg-slate-100 text-slate-600"}`}>{value}</span>;
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-separate border-spacing-0">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50/80">
            {head.map((h, i) => (
              <th key={h} className={`px-4 py-3.5 font-bold ${i === 0 ? "rounded-tl-xl" : ""} ${i === head.length - 1 ? "rounded-tr-xl" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 [&>tr]:transition-colors">{children}</tbody>
      </table>
    </div>
  );
}

export function Empty({ msg = "Belum ada data" }: { msg?: string }) {
  return <div className="text-center text-slate-400 py-10 text-sm">{msg}</div>;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  variant = "primary",
  icon = "❓",
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "danger";
  icon?: string;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  const ring = variant === "danger" ? "bg-red-100 text-red-600" : "bg-blue-100 text-blue-600";
  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-[60] p-4 animate-[fadeIn_.15s_ease-out]" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-[popIn_.18s_cubic-bezier(.16,1,.3,1)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 text-center">
          <div className={`mx-auto w-14 h-14 rounded-full flex items-center justify-center text-2xl mb-4 ${ring}`}>{icon}</div>
          <h2 className="text-lg font-bold text-slate-800">{title}</h2>
          <div className="text-sm text-slate-500 mt-2">{message}</div>
        </div>
        <div className="flex gap-2 px-6 pb-6">
          <Button variant="secondary" className="flex-1 justify-center" onClick={onClose} disabled={loading}>{cancelLabel}</Button>
          <Button variant={variant} className="flex-1 justify-center" onClick={onConfirm} disabled={loading}>
            {loading ? "Memproses..." : confirmLabel}
          </Button>
        </div>
      </div>
      <style>{`@keyframes fadeIn{from{opacity:0}to{opacity:1}}@keyframes popIn{from{opacity:0;transform:scale(.94) translateY(8px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 className="font-semibold text-slate-800">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl leading-none">×</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
