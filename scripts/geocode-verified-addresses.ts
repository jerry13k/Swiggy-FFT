import { loadEnvConfig } from "@next/env";
import fs from "fs";
import path from "path";

loadEnvConfig(process.cwd());

import { JAMSHEDPUR_BBOX } from "../lib/env";
import { isInJamshedpur, loadManualLocations, saveManualLocations } from "../lib/resolve";

interface VerifiedAddress {
  name: string;
  area: string;
  address: string;
  queries: string[];
}

// Every address below was verified via web search for Jamshedpur, Jharkhand.
// Coordinates are resolved live via OpenStreetMap Nominatim / Photon — never invented.
const VERIFIED_ADDRESSES: VerifiedAddress[] = [
  { name: "Guild 45", area: "Contractors Area, Bistupur", address: "Shaswat Building, Inner Circle Road, Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Inner Circle Road, Bistupur, Jamshedpur", "Contractors Area, Bistupur, Jamshedpur"] },
  { name: "Browntown", area: "Bistupur", address: "K Road, Bistupur, Jamshedpur 831001", queries: ["K Road, Bistupur, Jamshedpur", "Bistupur, Jamshedpur"] },
  { name: "Mocha", area: "Contractors Area, Bistupur", address: "Inner Circle Road, Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Inner Circle Road, Bistupur, Jamshedpur", "Contractors Area, Bistupur, Jamshedpur"] },
  { name: "Tan Coffee", area: "Contractors Area, Bistupur", address: "43/A, Inner Circle Road, Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Inner Circle Road, Bistupur, Jamshedpur", "Contractors Area, Bistupur, Jamshedpur"] },
  { name: "Aaoka", area: "Contractors Area, Bistupur", address: "Kashi Kunj, Road No. 2, Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Road Number 2, Contractors Area, Bistupur, Jamshedpur", "Contractors Area, Bistupur, Jamshedpur"] },
  { name: "Pumpkin", area: "SNP Area, Sakchi", address: "Plot 148A, Dhalbhum Road, SNP Area, Ambagan, Sakchi, Jamshedpur 831001", queries: ["Dhalbhum Road, Sakchi, Jamshedpur", "Ambagan, Sakchi, Jamshedpur"] },
  { name: "Moon", area: "Bistupur", address: "Unite Mall, L Road, Bistupur, Jamshedpur 831001", queries: ["Unite Mall, Bistupur, Jamshedpur", "L Road, Bistupur, Jamshedpur"] },
  { name: "Mint Kitchen", area: "SNP Area, Sakchi", address: "Thakur Bari Road, SNP Area, Ambagan, Sakchi, Jamshedpur 831001", queries: ["Thakur Bari Road, Sakchi, Jamshedpur", "Ambagan, Sakchi, Jamshedpur"] },
  { name: "Chai Break", area: "Bistupur", address: "Regal Square, Bistupur Main Road, Bistupur, Jamshedpur 831001", queries: ["Regal Square, Bistupur, Jamshedpur", "Bistupur Main Road, Jamshedpur"] },
  { name: "Moti Mahal", area: "Bistupur", address: "Crystal Square, Kharkai Link Road, Bistupur, Jamshedpur 831001", queries: ["Kharkai Link Road, Bistupur, Jamshedpur", "Ram Das Bhatta, Bistupur, Jamshedpur"] },
  { name: "Blue Diamond", area: "Bistupur", address: "Crystal Square, Kharkai Link Road, Bistupur, Jamshedpur 831001", queries: ["Kharkai Link Road, Bistupur, Jamshedpur", "Ram Das Bhatta, Bistupur, Jamshedpur"] },
  { name: "Aami Bangali", area: "Sonari", address: "B Road, West Layout, Sonari, Jamshedpur 831011", queries: ["West Layout, Sonari, Jamshedpur", "Sonari, Jamshedpur"] },
  { name: "Nom Nom Wok", area: "Sonari", address: "Bindal Mall, Marine Drive Road, Sonari, Jamshedpur 831011", queries: ["Bindal Mall, Sonari, Jamshedpur", "Marine Drive, Sonari, Jamshedpur"] },
  { name: "Mashq", area: "Bistupur", address: "9 Line, N Road, Bistupur, Jamshedpur 831001", queries: ["N Road, Bistupur, Jamshedpur", "Bistupur, Jamshedpur"] },
  { name: "Panjab Warga", area: "Kadma", address: "Balbir Tower, New Rani Kudar, Kadma, Jamshedpur 831005", queries: ["New Rani Kudar, Kadma, Jamshedpur", "Kadma, Jamshedpur"] },
  { name: "Pind Balluchi", area: "Bistupur", address: "P&M Hi-Tech City Center Mall, Bistupur, Jamshedpur 831001", queries: ["P&M Hi-Tech City Center Mall, Jamshedpur", "Bistupur, Jamshedpur"] },
  { name: "Ganga Regency", area: "Sakchi", address: "171, Kasidih New Layout, New Baradwari, Sakchi, Jamshedpur 831001", queries: ["New Baradwari, Sakchi, Jamshedpur", "Kasidih, Sakchi, Jamshedpur"] },
  { name: "Cava by Ganga Regency", area: "Sakchi", address: "Hotel Ganga Regency, 171 New Baradwari, Sakchi, Jamshedpur 831001", queries: ["New Baradwari, Sakchi, Jamshedpur", "Kasidih, Sakchi, Jamshedpur"] },
  { name: "Biryani By Kilo", area: "Sakchi", address: "Kalimati Road, Hirasingh Bagan, Kasidih, Sakchi, Jamshedpur 831001", queries: ["Kalimati Road, Sakchi, Jamshedpur", "Kasidih, Jamshedpur"] },
  { name: "Bikkgane Biryani", area: "Sakchi", address: "Thakur Bari Road, SNP Area, Sakchi, Jamshedpur 831001", queries: ["Thakur Bari Road, Sakchi, Jamshedpur", "Sakchi, Jamshedpur"] },
  { name: "Chocolate Room", area: "Contractors Area, Bistupur", address: "Road No. 2, Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Road Number 2, Contractors Area, Bistupur, Jamshedpur", "Contractors Area, Bistupur, Jamshedpur"] },
  { name: "Lion's Pride", area: "Contractors Area, Bistupur", address: "Krishna Kunj, Inner Circle Road, Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Inner Circle Road, Bistupur, Jamshedpur", "Contractors Area, Bistupur, Jamshedpur"] },
  { name: "Tonik", area: "Sonari", address: "Bindal Mall, Marine Drive Road, Sonari, Jamshedpur 831011", queries: ["Bindal Mall, Sonari, Jamshedpur", "Marine Drive, Sonari, Jamshedpur"] },
  { name: "Little Italy", area: "Bistupur", address: "Inner Circle Road, Bistupur, Jamshedpur 831001", queries: ["Fortune Park Centre Point, Jamshedpur", "Inner Circle Road, Bistupur, Jamshedpur"] },
  { name: "Shreshtham", area: "Sakchi", address: "Tank Road, SNP Area, Sakchi, Jamshedpur 831001", queries: ["Tank Road, Sakchi, Jamshedpur", "Sakchi, Jamshedpur"] },
  { name: "Chappan Bhog", area: "Bistupur", address: "Bistupur Main Road, Near Power House, Bistupur, Jamshedpur 831001", queries: ["Bistupur Main Road, Jamshedpur", "Bistupur, Jamshedpur"] },
  { name: "Shiv Shambu", area: "Sakchi", address: "Ambagan, Sakchi, Jamshedpur 831001", queries: ["Ambagan, Sakchi, Jamshedpur", "Sakchi, Jamshedpur"] },
  { name: "Sukh Sagar", area: "Bistupur", address: "Pratap Tower, J Road, Bistupur, Jamshedpur 831001", queries: ["J Road, Bistupur, Jamshedpur", "Bistupur, Jamshedpur"] },
  { name: "Anand", area: "Bistupur", address: "7, J Road, Bistupur, Jamshedpur 831001", queries: ["J Road, Bistupur, Jamshedpur", "Bistupur, Jamshedpur"] },
  { name: "Dasprakash", area: "South Park, Bistupur", address: "South Park, O Road, Bistupur, Jamshedpur 831001", queries: ["O Road, Bistupur, Jamshedpur", "South Park, Bistupur, Jamshedpur"] },
  { name: "Udipi", area: "Sonari", address: "Bindal Mall, Marine Drive Road, Sonari, Jamshedpur 831011", queries: ["Bindal Mall, Sonari, Jamshedpur", "Marine Drive, Sonari, Jamshedpur"] },
  { name: "Mahakal Chai", area: "Bistupur", address: "25, M Road, Bistupur, Jamshedpur 831001", queries: ["M Road, Bistupur, Jamshedpur", "Bhatia Park, Bistupur, Jamshedpur"] },
  { name: "Arabian Shawarma", area: "Bistupur", address: "M Road, Bistupur, Jamshedpur 831001", queries: ["M Road, Bistupur, Jamshedpur", "Bistupur, Jamshedpur"] },
  { name: "Apna Shawarma", area: "Sakchi", address: "Near JNAC Office, Sakchi, Jamshedpur 831001", queries: ["JNAC, Sakchi, Jamshedpur", "Sakchi, Jamshedpur"] },
  { name: "Shawarmajaan", area: "Contractors Area, Bistupur", address: "Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Contractors Area, Bistupur, Jamshedpur", "Bistupur, Jamshedpur"] },
  { name: "Brothers Chaap", area: "Sakchi", address: "Sakchi, Jamshedpur 831001", queries: ["Sakchi, Jamshedpur"] },
  { name: "All That Bakes", area: "Contractors Area, Bistupur", address: "Inner Circle Road, Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Inner Circle Road, Bistupur, Jamshedpur", "Contractors Area, Bistupur, Jamshedpur"] },
  { name: "Starbucks", area: "Kadma", address: "Narayan Kripa, Inner Circle Road, Kadma, Jamshedpur 831005", queries: ["Inner Circle Road, Kadma, Jamshedpur", "Kadma, Jamshedpur"] },
  { name: "Banjara", area: "Sonari", address: "Bindal Mall, Marine Drive Road, Sonari, Jamshedpur 831011", queries: ["Bindal Mall, Sonari, Jamshedpur", "Marine Drive, Sonari, Jamshedpur"] },
  { name: "Kadhi Patta", area: "Sakchi", address: "Sakchi, Jamshedpur 831001", queries: ["Sakchi, Jamshedpur"] },
  { name: "Bottles", area: "Contractors Area, Bistupur", address: "Inner Circle Road, opposite Tata Football Academy, Contractors Area, Bistupur, Jamshedpur 831001", queries: ["Tata Football Academy, Jamshedpur", "Inner Circle Road, Bistupur, Jamshedpur"] },
  { name: "Hana", area: "Circuit House Area", address: "House No. 7, Road No. 10, CH Area, Northern Town, Jamshedpur 831001", queries: ["Circuit House Area, Jamshedpur", "Northern Town, Jamshedpur"] },
  { name: "Umami", area: "Bistupur", address: "Ramada by Wyndham, Bistupur, Jamshedpur 831001", queries: ["Ramada, Bistupur, Jamshedpur", "Bistupur Main Road, Jamshedpur"] },
];

const cache = new Map<string, { lat: number; lng: number } | null>();
let lastNomAt = 0;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function geocodeQuery(q: string, userAgent: string): Promise<{ lat: number; lng: number } | null> {
  if (cache.has(q)) return cache.get(q)!;

  // Nominatim first (<= 1 req/s)
  const elapsed = Date.now() - lastNomAt;
  if (elapsed < 1100) await sleep(1100 - elapsed);
  lastNomAt = Date.now();

  const viewbox = `${JAMSHEDPUR_BBOX.minLng},${JAMSHEDPUR_BBOX.maxLat},${JAMSHEDPUR_BBOX.maxLng},${JAMSHEDPUR_BBOX.minLat}`;
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=3&viewbox=${encodeURIComponent(viewbox)}&bounded=1`;
    const r = await fetch(nomUrl, { headers: { "User-Agent": userAgent, Accept: "application/json" } });
    if (r.ok) {
      const items = (await r.json()) as Array<{ lat: string; lon: string }>;
      for (const it of items) {
        const lat = Number(it.lat);
        const lng = Number(it.lon);
        if (isInJamshedpur(lat, lng)) {
          const hit = { lat, lng };
          cache.set(q, hit);
          return hit;
        }
      }
    }
  } catch {
    // fallback to Photon
  }

  // Photon fallback
  try {
    const phUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=22.8046&lon=86.2029&limit=3`;
    const r = await fetch(phUrl, { headers: { Accept: "application/json" } });
    if (r.ok) {
      const data = (await r.json()) as { features?: Array<{ geometry: { coordinates: [number, number] } }> };
      for (const f of data.features ?? []) {
        const [lng, lat] = f.geometry.coordinates;
        if (isInJamshedpur(lat, lng)) {
          const hit = { lat, lng };
          cache.set(q, hit);
          return hit;
        }
      }
    }
  } catch {
    // ignore
  }

  cache.set(q, null);
  return null;
}

async function main() {
  const userAgent = process.env.NOMINATIM_USER_AGENT?.trim() || "FEXI-Map/0.1 (local-dev@example.com)";
  const overrides = loadManualLocations();
  const now = new Date().toISOString();
  let resolved = 0;

  console.log(`Geocoding ${VERIFIED_ADDRESSES.length} verified Jamshedpur street/building addresses via OSM...`);
  for (const entry of VERIFIED_ADDRESSES) {
    let coords: { lat: number; lng: number } | null = null;
    for (const q of entry.queries) {
      coords = await geocodeQuery(q, userAgent);
      if (coords) break;
    }
    if (coords) {
      overrides[entry.name] = {
        name: entry.name,
        area: entry.area,
        address: entry.address,
        lat: Number(coords.lat.toFixed(6)),
        lng: Number(coords.lng.toFixed(6)),
        updatedAt: now,
      };
      resolved++;
      console.log(`  [OK] ${entry.name.padEnd(24)} -> ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)} (${entry.area})`);
    } else {
      console.log(`  [--] ${entry.name} (no OSM street match)`);
    }
  }

  saveManualLocations(overrides);
  console.log(`\nSaved ${resolved}/${VERIFIED_ADDRESSES.length} verified pins to data/manual-locations.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
