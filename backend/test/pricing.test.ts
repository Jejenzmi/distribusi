import { describe, it, expect } from "vitest";
import { selectPrice } from "../src/services/pricing.js";

describe("selectPrice (price-list per channel + tier qty)", () => {
  const rows = [
    { channel: "APOTEK", minQty: 1, price: 10000 },
    { channel: "APOTEK", minQty: 12, price: 9000 }, // grosir per lusin
    { channel: null, minQty: 1, price: 11000 }, // umum
  ];

  it("pakai harga channel-spesifik utk qty kecil", () => {
    expect(selectPrice(rows, "APOTEK", 1, 8000).price).toBe(10000);
  });

  it("naik ke tier grosir saat qty ≥ minQty tier", () => {
    expect(selectPrice(rows, "APOTEK", 12, 8000).price).toBe(9000);
    expect(selectPrice(rows, "APOTEK", 25, 8000).price).toBe(9000);
  });

  it("channel lain jatuh ke harga umum", () => {
    expect(selectPrice(rows, "MINIMARKET", 1, 8000).price).toBe(11000);
  });

  it("fallback ke harga produk bila tak ada baris cocok", () => {
    expect(selectPrice([], "APOTEK", 1, 8000)).toMatchObject({ price: 8000, source: "default" });
  });

  it("channel-spesifik diprioritaskan di atas umum pada qty sama", () => {
    expect(selectPrice(rows, "APOTEK", 1, 8000).source).toBe("channel:APOTEK");
  });
});
