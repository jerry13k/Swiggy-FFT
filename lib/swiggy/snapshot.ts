import fs from "fs";
import path from "path";
import type { Place, SwiggyDiscoveryFile, SwiggyMatch, SwiggySnapshotFile } from "../types";
import type { SwiggyAdapter } from "./types";

const SNAPSHOT_PATH = path.join(process.cwd(), "data", "processed", "swiggy-snapshot.json");
const DISCOVERY_PATH = path.join(process.cwd(), "data", "processed", "swiggy-discovery.json");

let cachedSnapshot: SwiggySnapshotFile | null | undefined;
let cachedDiscovery: SwiggyDiscoveryFile | null | undefined;

export function loadSwiggySnapshot(): SwiggySnapshotFile | null {
  if (cachedSnapshot !== undefined) return cachedSnapshot;
  if (!fs.existsSync(SNAPSHOT_PATH)) {
    cachedSnapshot = null;
    return null;
  }
  try {
    cachedSnapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf-8")) as SwiggySnapshotFile;
    return cachedSnapshot;
  } catch {
    cachedSnapshot = null;
    return null;
  }
}

export function loadSwiggyDiscovery(): SwiggyDiscoveryFile | null {
  if (cachedDiscovery !== undefined) return cachedDiscovery;
  if (!fs.existsSync(DISCOVERY_PATH)) {
    cachedDiscovery = null;
    return null;
  }
  try {
    cachedDiscovery = JSON.parse(fs.readFileSync(DISCOVERY_PATH, "utf-8")) as SwiggyDiscoveryFile;
    return cachedDiscovery;
  } catch {
    cachedDiscovery = null;
    return null;
  }
}

export function resetSwiggySnapshotCache() {
  cachedSnapshot = undefined;
  cachedDiscovery = undefined;
}

export const snapshotSwiggyAdapter: SwiggyAdapter = {
  mode: "snapshot",
  async matchPlace(place: Place): Promise<SwiggyMatch> {
    const snap = loadSwiggySnapshot();
    const entry = snap?.places[place.id];
    if (!entry) {
      return {
        food: false,
        dineout: false,
        checkedAt: snap?.generatedAt ?? "",
        source: "snapshot",
      };
    }
    return {
      ...entry.match,
      source: "snapshot",
    };
  },
  async getDishPrices(place: Place): Promise<Record<string, number>> {
    const snap = loadSwiggySnapshot();
    return snap?.places[place.id]?.dishPrices ?? {};
  },
  async getRating(place: Place): Promise<number | undefined> {
    const snap = loadSwiggySnapshot();
    const entry = snap?.places[place.id];
    return entry?.swiggyRating ?? entry?.match.rating;
  },
};
