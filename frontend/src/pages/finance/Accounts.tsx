import { CrudPage } from "../../components/CrudPage";

interface Account {
  id: string;
  code: string;
  name: string;
  type: string;
}

const TYPES = [
  { value: "ASSET", label: "Aset" },
  { value: "LIABILITY", label: "Kewajiban" },
  { value: "EQUITY", label: "Ekuitas" },
  { value: "REVENUE", label: "Pendapatan" },
  { value: "EXPENSE", label: "Beban" },
];

export default function Accounts() {
  return (
    <CrudPage<Account>
      title="Chart of Accounts"
      subtitle="Akun buku besar (PSAK) — kode OTOMATIS sesuai tipe (1·Aset 2·Kewajiban 3·Ekuitas 4·Pendapatan 6·Beban)"
      endpoint="/finance/accounts"
      queryKey="accounts"
      columns={[
        { header: "Kode", render: (r) => <span className="font-medium">{r.code}</span> },
        { header: "Nama Akun", render: (r) => r.name },
        { header: "Tipe", render: (r) => TYPES.find((t) => t.value === r.type)?.label ?? r.type },
      ]}
      fields={[
        { name: "type", label: "Tipe Akun (kode dibuat otomatis)", type: "select", required: true, editable: false, options: TYPES },
        { name: "name", label: "Nama Akun", required: true },
      ]}
    />
  );
}
