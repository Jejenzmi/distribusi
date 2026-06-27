// Import master wilayah Indonesia (Provinsi → Kab/Kota → Kecamatan) dari API emsifa
// ke tabel Region. Desa/Kelurahan di-load lazy saat dipakai (endpoint /regions/children).
// Jalankan: npx tsx scripts/import-regions.ts
import { prisma } from "../src/lib/prisma.js";

const EMSIFA = "https://www.emsifa.com/api-wilayah-indonesia/api";

async function get(path: string): Promise<any[]> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(EMSIFA + path);
      if (r.ok) return await r.json();
    } catch {
      /* retry */
    }
  }
  return [];
}

async function pool<T>(items: T[], size: number, fn: (t: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn));
  }
}

async function main() {
  const provinces = await get("/provinces.json");
  await prisma.region.createMany({
    data: provinces.map((p) => ({ code: p.id, name: p.name, level: 1, parentCode: null })),
    skipDuplicates: true,
  });
  console.log(`Provinsi: ${provinces.length}`);

  let kabTotal = 0;
  let kecTotal = 0;
  for (const prov of provinces) {
    const regencies = await get(`/regencies/${prov.id}.json`);
    if (regencies.length) {
      await prisma.region.createMany({
        data: regencies.map((r) => ({ code: r.id, name: r.name, level: 2, parentCode: prov.id })),
        skipDuplicates: true,
      });
      kabTotal += regencies.length;
    }
    // Kecamatan per kab/kota — paralel terbatas agar cepat tapi sopan ke API.
    await pool(regencies, 8, async (reg: any) => {
      const districts = await get(`/districts/${reg.id}.json`);
      if (districts.length) {
        await prisma.region.createMany({
          data: districts.map((d) => ({ code: d.id, name: d.name, level: 3, parentCode: reg.id })),
          skipDuplicates: true,
        });
        kecTotal += districts.length;
      }
    });
    console.log(`  ${prov.name}: ${regencies.length} kab/kota`);
  }
  console.log(`SELESAI → Provinsi ${provinces.length}, Kab/Kota ${kabTotal}, Kecamatan ${kecTotal}. Desa lazy-load saat dipakai.`);
  await prisma.$disconnect();
}

main();
