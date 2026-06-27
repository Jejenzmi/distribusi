import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { Select } from "./ui";

export interface RegionValue {
  provinceCode?: string;
  regencyCode?: string;
  districtCode?: string;
  villageCode?: string;
}

const fetchRegions = (path: string) => unwrap<any[]>(api.get(path));

/** Pemilih alamat bertingkat: Provinsi → Kab/Kota → Kecamatan → Desa/Kelurahan (dari master DB). */
export function AddressPicker({ value, onChange }: { value: RegionValue; onChange: (patch: RegionValue) => void }) {
  const prov = useQuery({ queryKey: ["rg-prov"], queryFn: () => fetchRegions("/regions/provinces") });
  const kab = useQuery({ queryKey: ["rg-kab", value.provinceCode], queryFn: () => fetchRegions(`/regions/children/${value.provinceCode}`), enabled: !!value.provinceCode });
  const kec = useQuery({ queryKey: ["rg-kec", value.regencyCode], queryFn: () => fetchRegions(`/regions/children/${value.regencyCode}`), enabled: !!value.regencyCode });
  const desa = useQuery({ queryKey: ["rg-desa", value.districtCode], queryFn: () => fetchRegions(`/regions/children/${value.districtCode}`), enabled: !!value.districtCode });

  return (
    <div className="grid grid-cols-2 gap-2">
      <RSelect label="Provinsi" data={prov.data} loading={prov.isFetching} value={value.provinceCode}
        onChange={(v) => onChange({ provinceCode: v, regencyCode: "", districtCode: "", villageCode: "" })} />
      <RSelect label="Kabupaten / Kota" data={kab.data} loading={kab.isFetching} value={value.regencyCode} disabled={!value.provinceCode}
        onChange={(v) => onChange({ regencyCode: v, districtCode: "", villageCode: "" })} />
      <RSelect label="Kecamatan" data={kec.data} loading={kec.isFetching} value={value.districtCode} disabled={!value.regencyCode}
        onChange={(v) => onChange({ districtCode: v, villageCode: "" })} />
      <RSelect label="Desa / Kelurahan" data={desa.data} loading={desa.isFetching} value={value.villageCode} disabled={!value.districtCode}
        onChange={(v) => onChange({ villageCode: v })} />
    </div>
  );
}

function RSelect({ label, data, value, onChange, disabled, loading }: {
  label: string; data?: any[]; value?: string; onChange: (v: string) => void; disabled?: boolean; loading?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-slate-600">{label}{loading ? " (memuat…)" : ""}</span>
      <div className="mt-1">
        <Select value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          <option value="">— pilih —</option>
          {data?.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
        </Select>
      </div>
    </label>
  );
}
