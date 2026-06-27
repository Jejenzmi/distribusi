import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { ok, asyncHandler } from "../lib/http.js";

const router = Router();
const EMSIFA = "https://www.emsifa.com/api-wilayah-indonesia/api";

async function fetchEmsifa(path: string): Promise<any[]> {
  try {
    const r = await fetch(EMSIFA + path);
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}

// Daftar provinsi (level 1) dari master DB.
router.get(
  "/provinces",
  asyncHandler(async (_req, res) => {
    ok(res, await prisma.region.findMany({ where: { level: 1 }, orderBy: { name: "asc" } }));
  }),
);

// Anak wilayah (kab/kota → kecamatan → desa). Desa di-lazy-load dari API lalu disimpan ke DB.
router.get(
  "/children/:parentCode",
  asyncHandler(async (req, res) => {
    const parentCode = req.params.parentCode;
    const parent = await prisma.region.findUnique({ where: { code: parentCode } });
    let rows = await prisma.region.findMany({ where: { parentCode }, orderBy: { name: "asc" } });

    // Desa/Kelurahan (anak Kecamatan/level 3) belum ada → ambil dari API & simpan sebagai master.
    if (rows.length === 0 && parent?.level === 3) {
      const villages = await fetchEmsifa(`/villages/${parentCode}.json`);
      if (villages.length) {
        await prisma.region.createMany({
          data: villages.map((v: any) => ({ code: v.id, name: v.name, level: 4, parentCode })),
          skipDuplicates: true,
        });
        rows = await prisma.region.findMany({ where: { parentCode }, orderBy: { name: "asc" } });
      }
    }
    ok(res, rows);
  }),
);

// Resolusi kode → nama (untuk menampilkan alamat tersimpan: "Desa, Kec, Kab, Prov").
router.get(
  "/resolve",
  asyncHandler(async (req, res) => {
    const codes = String(req.query.codes ?? "").split(",").filter(Boolean);
    const rows = await prisma.region.findMany({ where: { code: { in: codes } } });
    const byCode = Object.fromEntries(rows.map((r) => [r.code, r.name]));
    ok(res, byCode);
  }),
);

export default router;
