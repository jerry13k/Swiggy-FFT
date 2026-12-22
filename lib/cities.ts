export interface CityBbox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export interface CityConfig {
  name: string;
  centerLat: number;
  centerLng: number;
  bbox: CityBbox;
  aliases: string[];
}

export const INDIA_BBOX: CityBbox = {
  minLng: 68.0,
  minLat: 6.5,
  maxLng: 97.5,
  maxLat: 35.8,
};

function box(lat: number, lng: number, dLat = 0.25, dLng = 0.25): CityBbox {
  return {
    minLat: Number((lat - dLat).toFixed(4)),
    maxLat: Number((lat + dLat).toFixed(4)),
    minLng: Number((lng - dLng).toFixed(4)),
    maxLng: Number((lng + dLng).toFixed(4)),
  };
}

export const KNOWN_CITIES: CityConfig[] = [
  {
    name: "Jamshedpur",
    centerLat: 22.8046,
    centerLng: 86.2029,
    bbox: { minLng: 86.05, minLat: 22.7, maxLng: 86.35, maxLat: 22.9 },
    aliases: ["jsr", "tata", "tatanagar", "bistupur", "sakchi", "sonari", "kadma", "telco", "xlri"],
  },
  {
    name: "Kolkata",
    centerLat: 22.5726,
    centerLng: 88.3639,
    bbox: box(22.5726, 88.3639, 0.25, 0.25),
    aliases: ["calcutta", "kol", "ccu", "park street", "salt lake", "new town"],
  },
  {
    name: "Delhi",
    centerLat: 28.6139,
    centerLng: 77.209,
    bbox: box(28.6139, 77.209, 0.35, 0.38),
    aliases: ["new delhi", "delhi ncr", "ncr", "old delhi", "south delhi", "del"],
  },
  {
    name: "Gurgaon",
    centerLat: 28.4595,
    centerLng: 77.0266,
    bbox: box(28.4595, 77.0266, 0.2, 0.22),
    aliases: ["gurugram", "ggn", "cyberhub"],
  },
  {
    name: "Noida",
    centerLat: 28.5355,
    centerLng: 77.391,
    bbox: box(28.5355, 77.391, 0.2, 0.22),
    aliases: ["greater noida"],
  },
  {
    name: "Mumbai",
    centerLat: 19.076,
    centerLng: 72.8777,
    bbox: box(19.076, 72.8777, 0.32, 0.26),
    aliases: ["bombay", "bom", "bandra", "andheri", "colaba", "navi mumbai", "thane", "sobo"],
  },
  {
    name: "Bengaluru",
    centerLat: 12.9716,
    centerLng: 77.5946,
    bbox: box(12.9716, 77.5946, 0.28, 0.28),
    aliases: ["bangalore", "blr", "indiranagar", "koramangala", "whitefield", "hsr"],
  },
  {
    name: "Pune",
    centerLat: 18.5204,
    centerLng: 73.8567,
    bbox: box(18.5204, 73.8567, 0.25, 0.25),
    aliases: ["pnq", "koregaon park", "viman nagar", "baner", "hinjewadi"],
  },
  {
    name: "Hyderabad",
    centerLat: 17.385,
    centerLng: 78.4867,
    bbox: box(17.385, 78.4867, 0.25, 0.28),
    aliases: ["hyd", "secunderabad", "jubilee hills", "banjara hills", "gachibowli"],
  },
  {
    name: "Goa",
    centerLat: 15.4909,
    centerLng: 73.8278,
    bbox: { minLng: 73.65, minLat: 14.88, maxLng: 74.35, maxLat: 15.8 },
    aliases: ["north goa", "south goa", "panaji", "panjim", "anjuna", "vagator", "assagao", "calangute", "baga", "candolim", "margao"],
  },
  {
    name: "Chandigarh",
    centerLat: 30.7333,
    centerLng: 76.7794,
    bbox: box(30.7333, 76.7794, 0.18, 0.2),
    aliases: ["chd", "tricity", "mohali", "panchkula"],
  },
  {
    name: "Jaipur",
    centerLat: 26.9124,
    centerLng: 75.7873,
    bbox: box(26.9124, 75.7873, 0.22, 0.22),
    aliases: ["jai", "pink city"],
  },
  {
    name: "Ahmedabad",
    centerLat: 23.0225,
    centerLng: 72.5714,
    bbox: box(23.0225, 72.5714, 0.22, 0.22),
    aliases: ["amd", "ahmd", "gandhinagar"],
  },
  {
    name: "Chennai",
    centerLat: 13.0827,
    centerLng: 80.2707,
    bbox: box(13.0827, 80.2707, 0.25, 0.24),
    aliases: ["madras", "maa"],
  },
  {
    name: "Ranchi",
    centerLat: 23.3441,
    centerLng: 85.3096,
    bbox: box(23.3441, 85.3096, 0.18, 0.18),
    aliases: ["ixr"],
  },
  {
    name: "Patna",
    centerLat: 25.5941,
    centerLng: 85.1376,
    bbox: box(25.5941, 85.1376, 0.18, 0.18),
    aliases: ["pat"],
  },
  {
    name: "Bhubaneswar",
    centerLat: 20.2961,
    centerLng: 85.8245,
    bbox: box(20.2961, 85.8245, 0.18, 0.18),
    aliases: ["bbsr", "bhubaneshwar"],
  },
  {
    name: "Lucknow",
    centerLat: 26.8467,
    centerLng: 80.9462,
    bbox: box(26.8467, 80.9462, 0.2, 0.2),
    aliases: ["lko"],
  },
  {
    name: "Nagpur",
    centerLat: 21.1458,
    centerLng: 79.0882,
    bbox: box(21.1458, 79.0882, 0.18, 0.18),
    aliases: ["nag"],
  },
  {
    name: "Indore",
    centerLat: 22.7196,
    centerLng: 75.8577,
    bbox: box(22.7196, 75.8577, 0.18, 0.18),
    aliases: ["ind"],
  },
  {
    name: "Surat",
    centerLat: 21.1702,
    centerLng: 72.8311,
    bbox: box(21.1702, 72.8311, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Kochi",
    centerLat: 9.9312,
    centerLng: 76.2673,
    bbox: box(9.9312, 76.2673, 0.22, 0.2),
    aliases: ["cochin", "ernakulam"],
  },
  {
    name: "Varanasi",
    centerLat: 25.3176,
    centerLng: 82.9739,
    bbox: box(25.3176, 82.9739, 0.18, 0.18),
    aliases: ["banaras", "benaras", "kashi"],
  },
  {
    name: "Udaipur",
    centerLat: 24.5854,
    centerLng: 73.7125,
    bbox: box(24.5854, 73.7125, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Amritsar",
    centerLat: 31.634,
    centerLng: 74.8723,
    bbox: box(31.634, 74.8723, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Bhopal",
    centerLat: 23.2599,
    centerLng: 77.4126,
    bbox: box(23.2599, 77.4126, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Raipur",
    centerLat: 21.2514,
    centerLng: 81.6296,
    bbox: box(21.2514, 81.6296, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Guwahati",
    centerLat: 26.1445,
    centerLng: 91.7362,
    bbox: box(26.1445, 91.7362, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Shillong",
    centerLat: 25.5788,
    centerLng: 91.8933,
    bbox: box(25.5788, 91.8933, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Mysuru",
    centerLat: 12.2958,
    centerLng: 76.6394,
    bbox: box(12.2958, 76.6394, 0.18, 0.18),
    aliases: ["mysore"],
  },
  {
    name: "Mangaluru",
    centerLat: 12.9141,
    centerLng: 74.856,
    bbox: box(12.9141, 74.856, 0.18, 0.18),
    aliases: ["mangalore"],
  },
  {
    name: "Manipal",
    centerLat: 13.3525,
    centerLng: 74.7928,
    bbox: box(13.3525, 74.7928, 0.15, 0.15),
    aliases: ["udupi"],
  },
  {
    name: "Dehradun",
    centerLat: 30.3165,
    centerLng: 78.0322,
    bbox: box(30.3165, 78.0322, 0.18, 0.18),
    aliases: ["mussoorie"],
  },
  {
    name: "Puri",
    centerLat: 19.8135,
    centerLng: 85.8312,
    bbox: box(19.8135, 85.8312, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Darjeeling",
    centerLat: 27.041,
    centerLng: 88.2663,
    bbox: box(27.041, 88.2663, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Gangtok",
    centerLat: 27.3389,
    centerLng: 88.6065,
    bbox: box(27.3389, 88.6065, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Vadodara",
    centerLat: 22.3072,
    centerLng: 73.1812,
    bbox: box(22.3072, 73.1812, 0.18, 0.18),
    aliases: ["baroda"],
  },
  {
    name: "Kanpur",
    centerLat: 26.4499,
    centerLng: 80.3319,
    bbox: box(26.4499, 80.3319, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Agra",
    centerLat: 27.1767,
    centerLng: 78.0081,
    bbox: box(27.1767, 78.0081, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Nashik",
    centerLat: 19.9975,
    centerLng: 73.7898,
    bbox: box(19.9975, 73.7898, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Coimbatore",
    centerLat: 11.0168,
    centerLng: 76.9558,
    bbox: box(11.0168, 76.9558, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Visakhapatnam",
    centerLat: 17.6868,
    centerLng: 83.2185,
    bbox: box(17.6868, 83.2185, 0.2, 0.2),
    aliases: ["vizag"],
  },
  {
    name: "Thiruvananthapuram",
    centerLat: 8.5241,
    centerLng: 76.9366,
    bbox: box(8.5241, 76.9366, 0.18, 0.18),
    aliases: ["trivandrum"],
  },
  {
    name: "Gwalior",
    centerLat: 26.2183,
    centerLng: 78.1828,
    bbox: box(26.2183, 78.1828, 0.18, 0.18),
    aliases: [],
  },
  {
    name: "Jodhpur",
    centerLat: 26.2389,
    centerLng: 73.0243,
    bbox: box(26.2389, 73.0243, 0.18, 0.18),
    aliases: [],
  },
];

const ALIAS_TO_CITY = new Map<string, CityConfig>();
for (const c of KNOWN_CITIES) {
  ALIAS_TO_CITY.set(c.name.toLowerCase(), c);
  for (const a of c.aliases) {
    ALIAS_TO_CITY.set(a.toLowerCase(), c);
  }
}

export function normalizeCityName(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .trim()
    .replace(/,?\s*india$/i, "")
    .replace(/\s+/g, " ");
  if (!cleaned) return undefined;

  const low = cleaned.toLowerCase();
  const exact = ALIAS_TO_CITY.get(low);
  if (exact) return exact.name;

  // Match if city/alias appears inside string (e.g. "South Delhi" or "North Goa")
  for (const c of KNOWN_CITIES) {
    if (low === c.name.toLowerCase()) return c.name;
    if (low.includes(c.name.toLowerCase())) return c.name;
  }
  for (const [alias, cfg] of ALIAS_TO_CITY) {
    if (alias.length >= 4 && low.includes(alias)) return cfg.name;
  }

  return cleaned
    .split(" ")
    .map((w) => (w.length > 0 ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(" ");
}

export function getCityConfig(city?: string | null): CityConfig | undefined {
  const norm = normalizeCityName(city);
  if (!norm) return undefined;
  return ALIAS_TO_CITY.get(norm.toLowerCase());
}

export function isInBbox(lat: number, lng: number, bbox: CityBbox): boolean {
  return lat >= bbox.minLat && lat <= bbox.maxLat && lng >= bbox.minLng && lng <= bbox.maxLng;
}
