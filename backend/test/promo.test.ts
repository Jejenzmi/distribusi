import { describe, it, expect } from "vitest";
import { bonusesFrom } from "../src/services/promo.js";

const promo = { buyProductId: "A", minQty: 10, bonusProductId: "B", bonusQty: 1, channel: null, name: "Beli 10 Gratis 1" };
const now = new Date("2026-07-01");

describe("bonusesFrom (promo bonus barang)", () => {
  it("tak ada bonus bila qty < minQty", () => {
    expect(bonusesFrom([promo], [{ productId: "A", qty: 9 }], null, now)).toHaveLength(0);
  });

  it("bonus 1 saat qty = minQty", () => {
    const b = bonusesFrom([promo], [{ productId: "A", qty: 10 }], null, now);
    expect(b).toEqual([{ productId: "B", qty: 1, promoName: "Beli 10 Gratis 1" }]);
  });

  it("kelipatan: qty 25 → bonus 2", () => {
    expect(bonusesFrom([promo], [{ productId: "A", qty: 25 }], null, now)[0].qty).toBe(2);
  });

  it("promo channel-spesifik tak berlaku utk channel lain", () => {
    const p2 = { ...promo, channel: "APOTEK" };
    expect(bonusesFrom([p2], [{ productId: "A", qty: 10 }], "MINIMARKET", now)).toHaveLength(0);
    expect(bonusesFrom([p2], [{ productId: "A", qty: 10 }], "APOTEK", now)).toHaveLength(1);
  });

  it("di luar periode tak berlaku", () => {
    const p3 = { ...promo, startDate: new Date("2026-08-01") };
    expect(bonusesFrom([p3], [{ productId: "A", qty: 10 }], null, now)).toHaveLength(0);
  });
});
