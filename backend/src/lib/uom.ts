import { ApiError } from "./http.js";

type Client = {
  productUom: { findUnique: (args: any) => Promise<{ factorToBase: unknown } | null> };
  product: { findUnique: (args: any) => Promise<{ uomId: string } | null> };
};

/**
 * Resolve the conversion factor (satuan dasar per 1 unit kemasan) for a given
 * product + UoM. If uomId is empty/null OR equals the product's base unit,
 * the factor is 1.
 */
export async function factorToBase(
  client: Client,
  productId: string,
  uomId?: string | null,
): Promise<number> {
  if (!uomId) return 1;
  const pu = await client.productUom.findUnique({
    where: { productId_uomId: { productId, uomId } },
  });
  if (pu) return Number(pu.factorToBase);
  const product = await client.product.findUnique({ where: { id: productId } });
  if (product?.uomId === uomId) return 1; // satuan dasar
  throw ApiError.badRequest("Satuan tidak terdaftar untuk produk ini");
}

/** Convert a qty in the given UoM into base units. */
export async function toBaseQty(
  client: Client,
  productId: string,
  qty: number,
  uomId?: string | null,
): Promise<number> {
  return qty * (await factorToBase(client, productId, uomId));
}
