import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "../lib/api";
import { Select } from "./ui";

interface UomOpt { uomId: string; uom: { code: string }; factorToBase: string; isBase?: boolean }

export function useProductUoms(productId: string) {
  return useQuery({
    queryKey: ["product-uoms", productId],
    queryFn: () => unwrap<{ uoms: UomOpt[] }>(api.get(`/master/products/${productId}/uoms`)),
    enabled: !!productId,
  });
}

/** Packaging-unit dropdown for a product. Hidden when the product has no packaging (base only). */
export function UomSelect({ productId, value, onChange, className }: {
  productId: string;
  value: string;
  onChange: (uomId: string) => void;
  className?: string;
}) {
  const { data } = useProductUoms(productId);
  const uoms = data?.uoms ?? [];
  if (!productId || uoms.length <= 1) return null;
  return (
    <Select className={className} value={value} onChange={(e) => onChange(e.target.value)}>
      {uoms.map((u) => <option key={u.uomId} value={u.isBase ? "" : u.uomId}>{u.uom.code}</option>)}
    </Select>
  );
}
