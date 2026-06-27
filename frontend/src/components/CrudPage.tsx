import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table } from "./ui";
import { AddressPicker } from "./AddressPicker";

const REGION_KEYS = ["provinceCode", "regencyCode", "districtCode", "villageCode"] as const;

export interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "number" | "select" | "checkbox" | "address" | "date";
  required?: boolean;
  options?: { value: string; label: string }[];
  editable?: boolean; // default true; false = only on create
  defaultValue?: string | number | boolean;
}

export interface ColumnDef<T> {
  header: string;
  render: (row: T) => React.ReactNode;
}

interface Props<T> {
  title: string;
  subtitle?: string;
  endpoint: string; // e.g. "/master/products"
  queryKey: string;
  columns: ColumnDef<T>[];
  fields: FieldDef[];
  searchable?: boolean;
  headerExtra?: React.ReactNode; // tombol tambahan di header (mis. Impor)
}

export function CrudPage<T extends { id: string }>({
  title,
  subtitle,
  endpoint,
  queryKey,
  columns,
  fields,
  searchable = true,
  headerExtra,
}: Props<T>) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<T | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [error, setError] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: [queryKey, q],
    queryFn: () => unwrap<T[]>(api.get(endpoint, { params: { q, pageSize: 200 } })),
  });

  const save = useMutation({
    mutationFn: async (payload: Record<string, any>) => {
      if (editing) return unwrap(api.put(`${endpoint}/${editing.id}`, payload));
      return unwrap(api.post(endpoint, payload));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [queryKey] });
      setOpen(false);
      setEditing(null);
      setForm({});
      setError("");
    },
    onError: (e) => setError(apiError(e)),
  });

  function openCreate() {
    const init: Record<string, any> = {};
    fields.forEach((f) => {
      if (f.type === "address") REGION_KEYS.forEach((k) => (init[k] = ""));
      else if (f.type === "checkbox") init[f.name] = f.defaultValue ?? false;
      else init[f.name] = f.defaultValue ?? "";
    });
    setForm(init);
    setEditing(null);
    setError("");
    setOpen(true);
  }

  function openEdit(row: T) {
    const init: Record<string, any> = {};
    fields.forEach((f) => {
      if (f.type === "address") REGION_KEYS.forEach((k) => (init[k] = (row as any)[k] ?? ""));
      else init[f.name] = (row as any)[f.name] ?? (f.type === "checkbox" ? false : "");
    });
    setForm(init);
    setEditing(row);
    setError("");
    setOpen(true);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload: Record<string, any> = {};
    fields.forEach((f) => {
      if (editing && f.editable === false) return;
      if (f.type === "address") {
        REGION_KEYS.forEach((k) => (payload[k] = form[k] || null));
        return;
      }
      if (f.type === "checkbox") {
        payload[f.name] = !!form[f.name];
        return;
      }
      let v = form[f.name];
      if (v === "" && !f.required) return;
      if (f.type === "number") v = Number(v);
      payload[f.name] = v;
    });
    save.mutate(payload);
  }

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        action={<div className="flex gap-2">{headerExtra}<Button onClick={openCreate}>+ Tambah</Button></div>}
      />

      {searchable && (
        <div className="mb-4 max-w-xs">
          <Input placeholder="Cari..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}

      <Card>
        {isLoading ? (
          <div className="p-8 text-center text-slate-400">Memuat...</div>
        ) : !data?.length ? (
          <Empty />
        ) : (
          <Table head={[...columns.map((c) => c.header), ""]}>
            {data.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50">
                {columns.map((c, i) => (
                  <td key={i} className="px-4 py-3 text-slate-700">{c.render(row)}</td>
                ))}
                <td className="px-4 py-3 text-right">
                  <Button variant="ghost" onClick={() => openEdit(row)}>Edit</Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {open && (
        <Modal title={editing ? `Edit ${title}` : `Tambah ${title}`} onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="space-y-3">
            {fields.map((f) => {
              const disabled = !!editing && f.editable === false;
              if (f.type === "address") {
                return (
                  <Field key={f.name} label={f.label}>
                    <AddressPicker
                      value={{ provinceCode: form.provinceCode, regencyCode: form.regencyCode, districtCode: form.districtCode, villageCode: form.villageCode }}
                      onChange={(patch) => setForm({ ...form, ...patch })}
                    />
                  </Field>
                );
              }
              if (f.type === "checkbox") {
                return (
                  <label key={f.name} className="flex items-center gap-2 cursor-pointer py-1">
                    <input type="checkbox" checked={!!form[f.name]} disabled={disabled} onChange={(e) => setForm({ ...form, [f.name]: e.target.checked })} className="w-4 h-4 rounded" />
                    <span className="text-sm text-slate-700">{f.label}</span>
                  </label>
                );
              }
              return (
                <Field key={f.name} label={f.label + (f.required ? " *" : "")}>
                  {f.type === "select" ? (
                    <Select
                      value={form[f.name] ?? ""}
                      disabled={disabled}
                      required={f.required}
                      onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    >
                      <option value="">— pilih —</option>
                      {f.options?.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </Select>
                  ) : (
                    <Input
                      type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                      step="any"
                      value={form[f.name] ?? ""}
                      disabled={disabled}
                      required={f.required}
                      onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}
                    />
                  )}
                </Field>
              );
            })}
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Batal</Button>
              <Button type="submit" disabled={save.isPending}>{save.isPending ? "Menyimpan..." : "Simpan"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/** Helper to load select options from a master endpoint. */
export function useOptions(endpoint: string, key: string, map: (r: any) => { value: string; label: string }) {
  const { data } = useQuery({
    queryKey: [key, "options"],
    queryFn: () => unwrap<any[]>(api.get(endpoint, { params: { pageSize: 200 } })),
  });
  return (data ?? []).map(map);
}
