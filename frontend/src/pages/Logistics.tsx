import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap, apiError } from "../lib/api";
import { Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Table, fmtDate, fmtIDR } from "../components/ui";
import { printSuratJalan } from "../lib/printSuratJalan";

interface Position { id: string; lat: number; lng: number; note?: string; createdAt: string }
interface Shipment {
  id: string;
  number: string;
  status: string;
  driverName?: string;
  vehicleNo?: string;
  dispatchedAt?: string;
  deliveredAt?: string;
  lastLat?: number;
  lastLng?: number;
  podReceiver?: string;
  podNote?: string;
  podPhotoUrl?: string;
  carrierType?: string;
  carrierName?: string;
  trackingNo?: string;
  shippingCost?: string;
  freightPaid?: boolean;
  customer: { name: string };
  salesOrder: { number: string };
  positions?: Position[];
}

const WAREHOUSE = { lat: -6.1865, lng: 106.9008 }; // Gudang Pulogadung

const ST: Record<string, { label: string; cls: string }> = {
  PENDING: { label: "Menunggu", cls: "bg-slate-100 text-slate-600" },
  IN_TRANSIT: { label: "Dalam Perjalanan", cls: "bg-blue-100 text-blue-700" },
  DELIVERED: { label: "Terkirim", cls: "bg-green-100 text-green-700" },
  FAILED: { label: "Gagal", cls: "bg-red-100 text-red-600" },
};
function StatusBadge({ s }: { s: string }) {
  const x = ST[s] ?? { label: s, cls: "bg-slate-100 text-slate-600" };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${x.cls}`}>{x.label}</span>;
}

function MiniMap({ lat, lng }: { lat: number; lng: number }) {
  const d = 0.02;
  const bbox = `${lng - d},${lat - d},${lng + d},${lat + d}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`;
  return <iframe title="peta" className="w-full h-56 rounded-lg border border-slate-200" src={src} loading="lazy" />;
}

export default function Logistics() {
  const qc = useQueryClient();
  const [openCreate, setOpenCreate] = useState(false);
  const [soId, setSoId] = useState("");
  const [driver, setDriver] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [carrierType, setCarrierType] = useState<"INTERNAL" | "VENDOR">("INTERNAL");
  const [carrierVendorId, setCarrierVendorId] = useState("");
  const [trackingNo, setTrackingNo] = useState("");
  const [shippingCost, setShippingCost] = useState("");
  const [error, setError] = useState("");

  const [detailId, setDetailId] = useState<string | null>(null);
  const [trackFor, setTrackFor] = useState<Shipment | null>(null);
  const [podFor, setPodFor] = useState<Shipment | null>(null);
  const [trk, setTrk] = useState({ lat: "", lng: "", note: "" });
  const [pod, setPod] = useState({ podReceiver: "", podNote: "" });
  const [podFile, setPodFile] = useState<File | null>(null);

  const shipments = useQuery({ queryKey: ["shipments"], queryFn: () => unwrap<Shipment[]>(api.get("/logistics/shipments")) });
  const deliverable = useQuery({ queryKey: ["deliverable"], queryFn: () => unwrap<any[]>(api.get("/logistics/deliverable")) });
  const detail = useQuery({ queryKey: ["shipment", detailId], queryFn: () => unwrap<Shipment>(api.get(`/logistics/shipments/${detailId}`)), enabled: !!detailId });

  const invalidate = () => ["shipments", "deliverable", "shipment"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  // Cetak Surat Jalan: ambil detail (berisi item) + profil perusahaan, lalu buka jendela cetak.
  async function cetak(id: string) {
    try {
      const [s, company] = await Promise.all([
        unwrap<any>(api.get(`/logistics/shipments/${id}`)),
        unwrap<any>(api.get("/settings")),
      ]);
      printSuratJalan(s, company);
    } catch (e) {
      alert(apiError(e));
    }
  }

  const summary = useQuery({ queryKey: ["logistics-summary"], queryFn: () => unwrap<any>(api.get("/logistics/summary")) });
  const transporters = useQuery({ queryKey: ["transporters"], queryFn: () => unwrap<any[]>(api.get("/master/transporters")), enabled: openCreate });

  const payFreight = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/logistics/shipments/${id}/pay-freight`, {})),
    onSuccess: () => { invalidate(); qc.invalidateQueries({ queryKey: ["logistics-summary"] }); },
    onError: (e) => alert(apiError(e)),
  });

  const create = useMutation({
    mutationFn: () => unwrap(api.post("/logistics/shipments", {
      salesOrderId: soId, carrierType,
      driverName: driver || undefined,
      vehicleNo: vehicle || undefined,
      carrierVendorId: carrierType === "VENDOR" ? carrierVendorId : undefined,
      trackingNo: carrierType === "VENDOR" ? trackingNo : undefined,
      shippingCost: carrierType === "VENDOR" ? Number(shippingCost || 0) : 0,
    })),
    onSuccess: () => { invalidate(); qc.invalidateQueries({ queryKey: ["logistics-summary"] }); setOpenCreate(false); setSoId(""); setDriver(""); setVehicle(""); setCarrierVendorId(""); setTrackingNo(""); setShippingCost(""); setError(""); },
    onError: (e) => setError(apiError(e)),
  });
  const dispatch = useMutation({
    mutationFn: (id: string) => unwrap(api.post(`/logistics/shipments/${id}/dispatch`, WAREHOUSE)),
    onSuccess: invalidate,
    onError: (e) => alert(apiError(e)),
  });
  const track = useMutation({
    mutationFn: () => unwrap(api.post(`/logistics/shipments/${trackFor!.id}/track`, { lat: Number(trk.lat), lng: Number(trk.lng), note: trk.note })),
    onSuccess: () => { invalidate(); setTrackFor(null); setTrk({ lat: "", lng: "", note: "" }); },
    onError: (e) => alert(apiError(e)),
  });
  const deliver = useMutation({
    mutationFn: async () => {
      const id = podFor!.id;
      await unwrap(api.post(`/logistics/shipments/${id}/deliver`, pod));
      if (podFile) {
        const fd = new FormData();
        fd.append("photo", podFile);
        await api.post(`/logistics/shipments/${id}/pod-photo`, fd);
      }
    },
    onSuccess: () => { invalidate(); setPodFor(null); setPod({ podReceiver: "", podNote: "" }); setPodFile(null); },
    onError: (e) => alert(apiError(e)),
  });

  return (
    <div>
      <PageHeader title="Logistik & Ekspedisi" subtitle="Internal & vendor (3PL) · tracking · ongkir · POD" action={<Button onClick={() => { setError(""); setOpenCreate(true); }}>+ Surat Jalan</Button>} />

      {summary.data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: "linear-gradient(135deg,#0d9488,#0e7490)" }}>
            <div className="text-xs opacity-90">🚚 Armada Internal</div>
            <div className="text-2xl font-extrabold">{summary.data.internal.count}</div>
            <div className="text-[11px] opacity-90">Jalan {summary.data.internal.status.IN_TRANSIT} · Selesai {summary.data.internal.status.DELIVERED}</div>
          </div>
          <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: "linear-gradient(135deg,#7c3aed,#9333ea)" }}>
            <div className="text-xs opacity-90">🏭 Forwarder / Transporter</div>
            <div className="text-2xl font-extrabold">{summary.data.vendor.count}</div>
            <div className="text-[11px] opacity-90">Jalan {summary.data.vendor.status.IN_TRANSIT} · Selesai {summary.data.vendor.status.DELIVERED}</div>
          </div>
          <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: "linear-gradient(135deg,#d97706,#f59e0b)" }}>
            <div className="text-xs opacity-90">💸 Total Biaya Angkut</div>
            <div className="text-2xl font-extrabold">{fmtIDR(summary.data.vendor.totalShippingCost)}</div>
            <div className="text-[11px] opacity-90">akumulasi beban ongkos kirim</div>
          </div>
          <div className="rounded-2xl p-4 text-white shadow-md" style={{ background: "linear-gradient(135deg,#2563eb,#1d4ed8)" }}>
            <div className="text-xs opacity-90">📦 Status Keseluruhan</div>
            <div className="text-2xl font-extrabold">{summary.data.delivered}/{summary.data.total}</div>
            <div className="text-[11px] opacity-90">Menunggu {summary.data.pending} · Jalan {summary.data.inTransit}</div>
          </div>
        </div>
      )}

      <Card>
        {shipments.isLoading ? (
          <div className="p-8 text-center text-slate-400">Memuat...</div>
        ) : !shipments.data?.length ? (
          <Empty msg="Belum ada pengiriman" />
        ) : (
          <Table head={["No. Surat Jalan", "Order", "Pelanggan", "Pengangkut", "Status", ""]}>
            {shipments.data.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{s.number}</td>
                <td className="px-4 py-3 text-slate-500">{s.salesOrder.number}</td>
                <td className="px-4 py-3">{s.customer.name}</td>
                <td className="px-4 py-3 text-slate-600">
                  {s.carrierType === "VENDOR" ? (
                    <div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-700">🏭 Forwarder</span>
                      <div className="text-xs mt-0.5">{s.carrierName}{s.vehicleNo ? ` · ${s.vehicleNo}` : ""}{s.trackingNo ? ` · ${s.trackingNo}` : ""}</div>
                      {Number(s.shippingCost) > 0 && <div className="text-xs mt-0.5">{fmtIDR(s.shippingCost!)} {s.freightPaid ? <span className="text-green-600 font-semibold">· Lunas ✓</span> : <span className="text-amber-600 font-semibold">· Belum lunas</span>}</div>}
                    </div>
                  ) : (
                    <div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 text-teal-700">🚚 Internal</span>
                      <div className="text-xs mt-0.5">{s.driverName ?? "-"}{s.vehicleNo ? ` · ${s.vehicleNo}` : ""}</div>
                    </div>
                  )}
                </td>
                <td className="px-4 py-3"><StatusBadge s={s.status} /></td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Button variant="ghost" onClick={() => window.open(`/cetak/surat-jalan/${s.id}`, "_blank")}>🖨️ Surat Jalan</Button>
                  {s.status === "PENDING" && <Button variant="primary" onClick={() => dispatch.mutate(s.id)} disabled={dispatch.isPending}>Berangkatkan</Button>}
                  {s.status === "IN_TRANSIT" && <>
                    <Button variant="secondary" onClick={() => setTrackFor(s)}>+ GPS</Button>
                    <Button variant="primary" onClick={() => setPodFor(s)}>POD</Button>
                  </>}
                  {s.carrierType === "VENDOR" && Number(s.shippingCost) > 0 && !s.freightPaid && (
                    <Button variant="secondary" onClick={() => { if (confirm(`Lunasi biaya angkut ${fmtIDR(s.shippingCost!)} ke ${s.carrierName}?`)) payFreight.mutate(s.id); }} disabled={payFreight.isPending}>💵 Lunasi Ongkir</Button>
                  )}
                  <Button variant="secondary" onClick={() => cetak(s.id)}>🖨️ Cetak</Button>
                  <Button variant="ghost" onClick={() => setDetailId(s.id)}>Detail</Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {/* Create surat jalan */}
      {openCreate && (
        <Modal title="Surat Jalan Baru" onClose={() => setOpenCreate(false)}>
          <div className="space-y-3">
            <Field label="Sales Order (sudah difaktur) *">
              <Select value={soId} onChange={(e) => setSoId(e.target.value)}>
                <option value="">— pilih order —</option>
                {deliverable.data?.map((o) => <option key={o.id} value={o.id}>{o.number} — {o.customer.name}</option>)}
              </Select>
            </Field>
            {!deliverable.data?.length && <p className="text-xs text-amber-600">Tidak ada order siap kirim. Konfirmasi sales order dulu di menu Penjualan.</p>}

            <Field label="Moda Angkutan *">
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setCarrierType("INTERNAL")}
                  className={`p-3 rounded-xl border-2 text-left transition ${carrierType === "INTERNAL" ? "border-teal-500 bg-teal-50" : "border-slate-200 hover:border-slate-300"}`}>
                  <div className="font-semibold text-sm">🚚 Armada Internal</div>
                  <div className="text-[11px] text-slate-500">Truk & driver sendiri + GPS</div>
                </button>
                <button type="button" onClick={() => setCarrierType("VENDOR")}
                  className={`p-3 rounded-xl border-2 text-left transition ${carrierType === "VENDOR" ? "border-purple-500 bg-purple-50" : "border-slate-200 hover:border-slate-300"}`}>
                  <div className="font-semibold text-sm">🏭 Forwarder / Transporter</div>
                  <div className="text-[11px] text-slate-500">Pihak ketiga + biaya angkut</div>
                </button>
              </div>
            </Field>

            {carrierType === "VENDOR" && (
              <Field label="Forwarder / Transporter (dari master Vendor) *">
                <Select value={carrierVendorId} onChange={(e) => setCarrierVendorId(e.target.value)}>
                  <option value="">— pilih transporter —</option>
                  {transporters.data?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </Select>
                <p className="text-[11px] text-slate-400 mt-1">{transporters.data && !transporters.data.length ? "Belum ada transporter. Tambah Vendor & centang \"Transporter\"." : "Hanya menampilkan vendor berjenis Transporter."}</p>
              </Field>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field label={carrierType === "VENDOR" ? "Driver (dari transporter)" : "Nama Driver"}><Input value={driver} onChange={(e) => setDriver(e.target.value)} /></Field>
              <Field label={carrierType === "VENDOR" ? "No. Truk / Kendaraan" : "No. Kendaraan"}><Input value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="B 1234 XX" /></Field>
            </div>

            {carrierType === "VENDOR" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="No. SPK / Manifest"><Input value={trackingNo} onChange={(e) => setTrackingNo(e.target.value)} placeholder="SPK/manifest angkut" /></Field>
                  <Field label="Biaya Angkut (Rp)"><Input type="number" value={shippingCost} onChange={(e) => setShippingCost(e.target.value)} placeholder="cth: 250000" /></Field>
                </div>
                <p className="text-[11px] text-slate-500">Biaya angkut dijurnal otomatis (Beban Ongkos Kirim → Hutang ke transporter) saat barang diberangkatkan. GPS tetap bisa dilacak.</p>
              </>
            )}
            {error && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpenCreate(false)}>Batal</Button>
              <Button disabled={create.isPending || !soId} onClick={() => create.mutate()}>Simpan</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Track GPS */}
      {trackFor && (
        <Modal title={`Tambah Titik GPS — ${trackFor.number}`} onClose={() => setTrackFor(null)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Latitude"><Input value={trk.lat} onChange={(e) => setTrk({ ...trk, lat: e.target.value })} placeholder="-6.2088" /></Field>
              <Field label="Longitude"><Input value={trk.lng} onChange={(e) => setTrk({ ...trk, lng: e.target.value })} placeholder="106.8456" /></Field>
            </div>
            <Field label="Catatan"><Input value={trk.note} onChange={(e) => setTrk({ ...trk, note: e.target.value })} placeholder="cth: melintas Pancoran" /></Field>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setTrackFor(null)}>Batal</Button>
              <Button disabled={track.isPending || !trk.lat || !trk.lng} onClick={() => track.mutate()}>Simpan Posisi</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* POD */}
      {podFor && (
        <Modal title={`Bukti Terima (POD) — ${podFor.number}`} onClose={() => setPodFor(null)}>
          <div className="space-y-3">
            <Field label="Nama Penerima *"><Input value={pod.podReceiver} onChange={(e) => setPod({ ...pod, podReceiver: e.target.value })} /></Field>
            <Field label="Catatan"><Input value={pod.podNote} onChange={(e) => setPod({ ...pod, podNote: e.target.value })} placeholder="cth: diterima lengkap" /></Field>
            <Field label="Foto Bukti Terima (POD)">
              <input type="file" accept="image/*" capture="environment" onChange={(e) => setPodFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-slate-500 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 file:text-sm hover:file:bg-blue-100" />
            </Field>
            {podFile && <div className="text-xs text-green-600">📷 {podFile.name} siap diunggah ke MinIO</div>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => { setPodFor(null); setPodFile(null); }}>Batal</Button>
              <Button disabled={deliver.isPending || !pod.podReceiver} onClick={() => deliver.mutate()}>{deliver.isPending ? "Mengunggah..." : "Konfirmasi Terkirim"}</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Detail + map */}
      {detailId && detail.data && (
        <Modal title={`Pengiriman ${detail.data.number}`} onClose={() => setDetailId(null)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <Info label="Pelanggan" value={detail.data.customer.name} />
              <Info label="Order" value={detail.data.salesOrder.number} />
              <Info label="Driver" value={detail.data.driverName ?? "-"} />
              <Info label="Kendaraan" value={detail.data.vehicleNo ?? "-"} />
              <Info label="Berangkat" value={detail.data.dispatchedAt ? fmtDate(detail.data.dispatchedAt) : "-"} />
              <Info label="Terkirim" value={detail.data.deliveredAt ? fmtDate(detail.data.deliveredAt) : "-"} />
            </div>

            {detail.data.lastLat != null && detail.data.lastLng != null && (
              <div>
                <div className="text-xs font-medium text-slate-600 mb-1">Posisi Terakhir (GPS)</div>
                <MiniMap lat={detail.data.lastLat} lng={detail.data.lastLng} />
              </div>
            )}

            {!!detail.data.positions?.length && (
              <div>
                <div className="text-xs font-medium text-slate-600 mb-1">Riwayat Perjalanan ({detail.data.positions.length})</div>
                <div className="space-y-1 max-h-32 overflow-y-auto text-sm">
                  {detail.data.positions.map((p, i) => (
                    <div key={p.id} className="flex justify-between border-b border-slate-50 py-1">
                      <span className="text-slate-600">{i + 1}. {p.note ?? "Posisi"}</span>
                      <span className="text-slate-400 text-xs">{p.lat.toFixed(4)}, {p.lng.toFixed(4)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {detail.data.podPhotoUrl && (
              <div>
                <div className="text-xs font-medium text-slate-600 mb-1">Foto Bukti Terima (POD)</div>
                <PodPhoto shipmentId={detail.data.id} />
              </div>
            )}

            {detail.data.status === "DELIVERED" && (
              <div className="bg-green-50 text-green-800 rounded-lg px-3 py-2 text-sm">
                ✓ Diterima oleh <b>{detail.data.podReceiver}</b>{detail.data.podNote ? ` — ${detail.data.podNote}` : ""}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><span className="text-slate-400">{label}: </span><span className="text-slate-700 font-medium">{value}</span></div>;
}

/** Fetches the POD photo through the authenticated backend endpoint (MinIO stays internal). */
function PodPhoto({ shipmentId }: { shipmentId: string }) {
  const { data } = useQuery({
    queryKey: ["pod-photo", shipmentId],
    queryFn: async () => {
      const res = await api.get(`/logistics/shipments/${shipmentId}/pod-photo`, { responseType: "blob" });
      return URL.createObjectURL(res.data as Blob);
    },
  });
  if (!data) return <div className="text-xs text-slate-400">Memuat foto...</div>;
  return <img src={data} alt="Bukti Terima" className="w-full max-h-64 object-contain rounded-lg border border-slate-200" />;
}
