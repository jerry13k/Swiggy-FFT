import { loadEnvConfig } from "@next/env";
import fs from "fs";
import path from "path";

loadEnvConfig(process.cwd());

import { loadPlaces } from "../lib/data";
import { liveSwiggyAdapter } from "../lib/swiggy/mcp";
import type { SwiggySnapshotFile } from "../lib/types";

const SNAPSHOT_PATH = path.join(process.cwd(), "data", "processed", "swiggy-snapshot.json");

async function main() {
  if (!process.env.SWIGGY_MCP_TOKEN?.trim()) {
    console.error(
      "SWIGGY_MCP_TOKEN is missing. Complete Swiggy MCP OAuth (https://mcp.swiggy.com/builders/docs/) and add SWIGGY_MCP_TOKEN to .env.local.",
    );
    process.exit(1);
  }

  const places = loadPlaces();
  if (places.length === 0) {
    console.error("No places found in data/processed/places.json. Run `npm run ingest` first.");
    process.exit(1);
  }

  console.log(`Capturing live Swiggy MCP snapshot for ${places.length} places...`);
  const snapshot: SwiggySnapshotFile = {
    generatedAt: new Date().toISOString(),
    source: "live",
    places: {},
  };

  for (const place of places) {
    const match = await liveSwiggyAdapter.matchPlace(place);
    const dishPrices = await liveSwiggyAdapter.getDishPrices(place);
    snapshot.places[place.id] = {
      match,
      dishPrices: Object.keys(dishPrices).length > 0 ? dishPrices : undefined,
    };
    console.log(
      `  - ${place.name}: food=${match.food ? "yes" : "no"}, dineout=${match.dineout ? "yes" : "no"}`,
    );
  }

  fs.mkdirSync(path.dirname(SNAPSHOT_PATH), { recursive: true });
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2), "utf-8");
  console.log(`\nSnapshot written to ${SNAPSHOT_PATH}`);
}

main().catch((err) => {
  console.error("Snapshot failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
