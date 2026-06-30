import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { useOptions } from "../components/CrudPage";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, Badge } from "../components/ui";

interface User {
  id: string; username: string; fullName: string; email?: string; phone?: string; address?: string;
  position?: string; photoUrl?: string; roleId: string; role: string; branchId?: string; branch?: string; isActive: boolean;
  salesmanId?: string; supervisorId?: string;
}
const EMPTY = { username: "", fullName: "", email: "", phone: "", address: "", position: "", roleId: "", branchId: "", password: "", isActive: true, supervisorId: "" };

export default function Users() {
  const qc = useQueryClient();
  const roles = useOptions("/admin/roles", "roles", (r) => ({ value: r.id, label: r.name }));
  const branches = useOptions("/master/branches", "branches", (b) => ({ value: b.id, label: `${b.code} — ${b.name}` }));
  const list = useQuery({ queryKey: ["users"], queryFn: () => unwrap<User[]>(api.get("/admin/users")) });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState<any>(EMPTY);
  const [photo, setPhoto] = useState<File | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => { if (open && editing) setForm({ ...EMPTY, ...editing, password: "" }); }, [open, editing]);
  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: async () => {
      const body = { ...form, branchId: form.branchId || null };
      const res = editing ? await unwrap<any>(api.put(`/admin/users/${editing.id}`, body)) : await unwrap<any>(api.post("/admin/users", body));
      const id = editing?.id ?? res.id;
      if (photo && id) { const fd = new FormData(); fd.append("photo", photo); await api.post(`/admin/users/${id}/photo`, fd); }
      return res;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["users"] }); setOpen(false); setEditing(null); setForm(EMPTY); setPhoto(null); setErr(""); },
    onError: (e) => setErr(apiError(e)),
  });

  function openCreate() { setEditing(null); setForm(EMPTY); setPhoto(null); setErr(""); setOpen(true); }
  function openEdit(u: User) { setEditing(u); setPhoto(null); setErr(""); setOpen(true); }

  return (
    <div>
      <PageHeader title="Manajemen Pengguna" subtitle="Biodata pengguna, foto, peran (role), & cabang" action={<Button onClick={openCreate}>+ Pengguna</Button>} />

      <Card>
        {list.isLoading ? <div className="p-8 text-center text-slate-400">Memuat...</div> : !list.data?.length ? <Empty /> : (
          <Table head={["", "Nama / Username", "Jabatan", "Peran", "Cabang", "Status", ""]}>
            {list.data.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5">
                  {u.photoUrl ? <UserPhoto id={u.id} /> : <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm">{u.fullName.charAt(0)}</div>}
                </td>
                <td className="px-4 py-2.5"><div className="font-medium">{u.fullName}</div><div className="text-xs text-slate-400">@{u.username}{u.email ? ` · ${u.email}` : ""}</div></td>
                <td className="px-4 py-2.5 text-slate-500">{u.position ?? "-"}</td>
                <td className="px-4 py-2.5"><span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-700 capitalize">{u.role}</span></td>
                <td className="px-4 py-2.5 text-slate-500">{u.branch ?? "-"}</td>
                <td className="px-4 py-2.5"><Badge value={u.isActive ? "PAID" : "CANCELLED"} /> <span className="text-xs text-slate-500">{u.isActive ? "Aktif" : "Nonaktif"}</span></td>
                <td className="px-4 py-2.5 text-right"><Button variant="ghost" onClick={() => openEdit(u)}>Edit</Button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title={editing ? `Edit Pengguna — ${editing.fullName}` : "Pengguna Baru"} onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nama Lengkap *"><Input value={form.fullName} onChange={(e) => set("fullName", e.target.value)} /></Field>
              <Field label="Username *"><Input value={form.username} disabled={!!editing} onChange={(e) => set("username", e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Email"><Input value={form.email} onChange={(e) => set("email", e.target.value)} /></Field>
              <Field label="Telepon"><Input value={form.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
            </div>
            <Field label="Jabatan"><Input value={form.position} onChange={(e) => set("position", e.target.value)} placeholder="cth: Kepala Gudang Cabang Bandung" /></Field>
            <Field label="Alamat"><Input value={form.address} onChange={(e) => set("address", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Peran (Role) *"><Select value={form.roleId} onChange={(e) => set("roleId", e.target.value)}><option value="">— pilih —</option>{roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select></Field>
              <Field label="Cabang"><Select value={form.branchId} onChange={(e) => set("branchId", e.target.value)}><option value="">— Pusat / tanpa cabang —</option>{branches.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</Select></Field>
            </div>
            {roles.find((r) => r.value === form.roleId)?.label === "salesman" && (
              <Field label="Supervisor / SPV (atasan salesman)">
                {editing?.salesmanId ? (
                  <Select value={form.supervisorId} onChange={(e) => set("supervisorId", e.target.value)}>
                    <option value="">— belum ditentukan —</option>
                    {(list.data ?? []).filter((u) => u.role === "spv").map((u) => <option key={u.id} value={u.id}>{u.fullName} (@{u.username})</option>)}
                  </Select>
                ) : <div className="text-xs text-amber-600 py-2">Simpan dulu sebagai salesman, lalu edit untuk menetapkan SPV. (User salesman perlu ter-link ke data Salesman.)</div>}
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label={editing ? "Password baru (kosongkan jika tetap)" : "Password *"}><Input type="password" value={form.password} onChange={(e) => set("password", e.target.value)} /></Field>
              <Field label="Foto Pegawai"><input type="file" accept="image/*" className="block w-full text-sm mt-2" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} /> Aktif</label>
            {err && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{err}</div>}
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button><Button disabled={save.isPending || !form.fullName || !form.username || !form.roleId} onClick={() => save.mutate()}>{save.isPending ? "Menyimpan..." : "Simpan"}</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function UserPhoto({ id }: { id: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let url = "";
    api.get(`/admin/users/${id}/photo`, { responseType: "blob" }).then((r) => { url = URL.createObjectURL(r.data); setSrc(url); }).catch(() => {});
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [id]);
  return src ? <img src={src} className="w-9 h-9 rounded-full object-cover" /> : <div className="w-9 h-9 rounded-full bg-slate-200" />;
}
