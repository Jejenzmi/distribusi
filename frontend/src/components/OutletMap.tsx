import { useEffect, useRef } from "react";

declare global {
  interface Window { L?: any }
}

/** Muat Leaflet dari CDN sekali (tanpa dependency npm). */
function loadLeaflet(): Promise<any> {
  if (window.L) return Promise.resolve(window.L);
  return new Promise((resolve) => {
    if (!document.getElementById("leaflet-css")) {
      const css = document.createElement("link");
      css.id = "leaflet-css"; css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(css);
    }
    const existing = document.getElementById("leaflet-js") as HTMLScriptElement | null;
    if (existing) {
      if (window.L) resolve(window.L);
      else existing.addEventListener("load", () => resolve(window.L));
      return;
    }
    const s = document.createElement("script");
    s.id = "leaflet-js"; s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    s.onload = () => resolve(window.L);
    document.head.appendChild(s);
  });
}

export interface MapPoint { lat: number; lng: number; label: string; done?: boolean }

/** Peta outlet (OpenStreetMap/Leaflet). Marker hijau = sudah dikunjungi. */
export function OutletMap({ points, height = 380 }: { points: MapPoint[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !ref.current) return;
      if (!mapRef.current) {
        mapRef.current = L.map(ref.current).setView([-6.2, 106.85], 10);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap", maxZoom: 19 }).addTo(mapRef.current);
      }
      const map = mapRef.current;
      map.eachLayer((ly: any) => { if (ly instanceof L.Marker) map.removeLayer(ly); });
      const valid = points.filter((p) => p.lat && p.lng);
      const icon = (color: string) => L.divIcon({
        className: "", iconSize: [22, 22], iconAnchor: [11, 22],
        html: `<div style="width:18px;height:18px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
      });
      const markers = valid.map((p) => L.marker([p.lat, p.lng], { icon: icon(p.done ? "#16a34a" : "#2563eb") }).addTo(map).bindPopup(p.label));
      if (valid.length) {
        const g = L.featureGroup(markers);
        map.fitBounds(g.getBounds().pad(0.25), { maxZoom: 16 });
      }
      setTimeout(() => map.invalidateSize(), 150);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(points)]);

  return <div ref={ref} style={{ height }} className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100" />;
}
