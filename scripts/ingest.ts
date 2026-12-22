import { loadEnvConfig } from "@next/env";
import fs from "fs";
import path from "path";

// Load .env.local explicitly for standalone tsx script execution (before reading env)
loadEnvConfig(process.cwd());

import { aggregatePlace } from "../lib/aggregate";
import { getCityConfig, normalizeCityName } from "../lib/cities";
import { EnvConfigError, requireIngestEnv } from "../lib/env";
import {
  dominantCategory,
  extractMentions,
  verifyHighImpactDishes,
  type ExtractedMention,
} from "../lib/extract";
import { createLlmProvider } from "../lib/llm/provider";
import { parseWhatsAppChat } from "../lib/parse";
import { formatMemberDisplay, sanitizeMessagesForLlm, sanitizeReviewQuote } from "../lib/privacy";
import {
  buildReviewQueueItem,
  loadManualLocations,
  resolvePlaceLocation,
} from "../lib/resolve";
import { slugify } from "../lib/slug";
import type { IngestStats, Place, ReviewQueueItem } from "../lib/types";

const RAW_CHAT_PATH = path.join(process.cwd(), "data", "raw", "whatsapp-chat.txt");
const ALIASES_PATH = path.join(process.cwd(), "data", "private", "aliases.json");
const PROCESSED_DIR = path.join(process.cwd(), "data", "processed");

async function main() {
  console.log("=== FEXI Map — Data Ingest Pipeline ===");

  let env;
  try {
    env = requireIngestEnv();
  } catch (err) {
    if (err instanceof EnvConfigError) {
      console.error(`\n[Config Error] ${err.message}`);
      process.exit(1);
    }
    throw err;
  }

  if (!fs.existsSync(RAW_CHAT_PATH)) {
    console.error(
      `\n[Input Error] Missing chat export at ${RAW_CHAT_PATH}.\nSave your WhatsApp .txt export to data/raw/whatsapp-chat.txt and re-run npm run ingest.`,
    );
    process.exit(1);
  }

  if (env.llmProvider === "gemini") {
    console.log(
      "\n[Privacy Notice] Using Gemini free tier. Prompts may be used by Google to improve products.",
    );
    console.log(
      "  -> All senders are replaced with aliases (M1, M2, ...), and phone numbers + URLs are stripped BEFORE any text leaves this machine.",
    );
    console.log("  -> Alias mapping is kept strictly local in data/private/aliases.json (gitignored).\n");
  }

  // 1. Parse
  const rawContent = fs.readFileSync(RAW_CHAT_PATH, "utf-8");
  const parsed = parseWhatsAppChat(rawContent, env.dateOrder);
  console.log(
    `Parsed ${parsed.messages.length} messages (date order: ${parsed.dateOrder} [mode: ${env.dateOrder}], dropped ${parsed.droppedSystemLines} system, ${parsed.droppedMediaOrDeleted} media/deleted, ${parsed.duplicatesRemoved} duplicates).`,
  );

  // 2. Sanitize & alias before LLM
  const { sanitized, aliasMap } = sanitizeMessagesForLlm(parsed.messages, ALIASES_PATH);
  const aliasToSender = new Map<string, string>();
  for (const [sender, alias] of Object.entries(aliasMap.senderToAlias)) {
    aliasToSender.set(alias, sender);
  }

  // 3. Extract
  const llm = createLlmProvider(env);
  const extracted = await extractMentions(sanitized, llm);
  let llmCallsMade = extracted.llmCallsMade;
  let llmCacheHits = extracted.llmCacheHits;

  console.log(
    `Extracted ${extracted.mentions.length} total place mentions (${extracted.jsrMentions.length} in Jamshedpur).`,
  );

  // Group ALL Indian city mentions by (city, canonical slug) so chains across cities never collide
  const groups = new Map<
    string,
    {
      city: string;
      placeSlug: string;
      canonicalName: string;
      rawNames: Set<string>;
      areaHints: string[];
      mentions: ExtractedMention[];
    }
  >();

  for (const m of extracted.mentions) {
    const city = normalizeCityName(m.city) ?? (m.isJamshedpur ? "Jamshedpur" : undefined);
    if (!city) continue;
    // Skip pure negative-only warnings from cluttering recommendations
    const placeSlug = slugify(m.canonicalName);
    if (!placeSlug) continue;
    const id = city === "Jamshedpur" ? placeSlug : `${slugify(city)}-${placeSlug}`;

    let group = groups.get(id);
    if (!group) {
      group = {
        city,
        placeSlug,
        canonicalName: m.canonicalName.trim(),
        rawNames: new Set(),
        areaHints: [],
        mentions: [],
      };
      groups.set(id, group);
    }
    group.rawNames.add(m.placeName.trim());
    if (m.areaHint?.trim()) group.areaHints.push(m.areaHint.trim());
    group.mentions.push({ ...m, city });
  }

  // 4. Second verification pass for high-impact places (3+ mentions)
  console.log("\nVerifying dishes for places with 3+ mentions...");
  const verified = await verifyHighImpactDishes(groups, llm);
  llmCallsMade += verified.llmCallsMade;
  llmCacheHits += verified.llmCacheHits;
  console.log(`  Dropped ${verified.droppedCount} unsupported dish entries.`);

  // 5. Resolve + Aggregate (merge by city + OSM type+id if two spellings resolve to same OSM node/way)
  const manualOverrides = loadManualLocations();
  const resolvedByOsmKey = new Map<string, Place>();
  const resolvedList: Place[] = [];
  const reviewQueue: ReviewQueueItem[] = [];
  let placesIgnored = 0;

  console.log(`\nResolving ${groups.size} distinct places across Indian cities (Photon + Nominatim <= 1 req/s)...`);

  let resolvedCount = 0;
  let processedIdx = 0;
  for (const [id, group] of groups) {
    processedIdx++;
    if (processedIdx % 20 === 0 || processedIdx === groups.size) {
      process.stdout.write(`\r  Geocoding ${processedIdx}/${groups.size} (resolved: ${resolvedList.length}, queued: ${reviewQueue.length})`);
    }
    const areaHint = group.areaHints[0];
    const cityCfg = getCityConfig(group.city);
    const category = dominantCategory(group.mentions.map((m) => m.category));
    const resolution = await resolvePlaceLocation({
      canonicalName: group.canonicalName,
      city: group.city,
      areaHint,
      userAgent: env.nominatimUserAgent,
      centerLat: cityCfg?.centerLat ?? env.cityCenterLat,
      centerLng: cityCfg?.centerLng ?? env.cityCenterLng,
      manualOverrides,
    });

    if (resolution.status === "ignored") {
      placesIgnored++;
      continue;
    }

    if (resolution.status === "queued" || resolution.lat === undefined || resolution.lng === undefined) {
      const distinctMembers = new Set(group.mentions.map((m) => m.alias)).size;
      reviewQueue.push(
        buildReviewQueueItem({
          id,
          canonicalName: group.canonicalName,
          rawNames: Array.from(group.rawNames),
          city: group.city,
          areaHint,
          category,
          mentions: group.mentions.length,
          memberCount: distinctMembers,
          quotes: group.mentions.slice(0, 6).map((m) => ({
            text: sanitizeReviewQuote(m.text, 200),
            date: m.date,
            memberAlias: formatMemberDisplay(m.alias, aliasToSender, env.anonymizeMembers),
          })),
          candidates: resolution.candidates,
          reason: resolution.reason ?? "Unresolved",
        }),
      );
      continue;
    }

    const agg = await aggregatePlace({
      canonicalName: group.canonicalName,
      mentions: group.mentions,
      aliasToSender,
      anonymizeMembers: env.anonymizeMembers,
      llm,
    });
    llmCallsMade += agg.llmCallsMade;
    llmCacheHits += agg.llmCacheHits;

    const closedFromMentions = group.mentions.some((m) => m.isClosed);

    const place: Place = {
      id,
      name: group.canonicalName,
      city: group.city,
      area: resolution.area || areaHint,
      category,
      lat: resolution.lat,
      lng: resolution.lng,
      address: resolution.address || `${areaHint ? areaHint + ", " : ""}${group.city}, India`,
      ...agg.core,
      osm: resolution.osm,
      cuisine: resolution.cuisine,
      openingHours: resolution.openingHours,
      locationSource: resolution.locationSource ?? "photon",
      closed: resolution.closed ?? (closedFromMentions || undefined),
    };

    // Merge if same city + OSM type+id already resolved
    const osmKey = place.osm ? `${group.city}:${place.osm.type}:${place.osm.id}` : null;
    if (osmKey && resolvedByOsmKey.has(osmKey)) {
      const existing = resolvedByOsmKey.get(osmKey)!;
      existing.mentions += place.mentions;
      existing.memberCount = Math.max(existing.memberCount, place.memberCount);
      existing.sentiment.pos += place.sentiment.pos;
      existing.sentiment.neu += place.sentiment.neu;
      existing.sentiment.neg += place.sentiment.neg;
      if (place.lastMentioned > existing.lastMentioned) {
        existing.lastMentioned = place.lastMentioned;
      }
      const dishMap = new Map(existing.dishes.map((d) => [d.name.toLowerCase(), d]));
      for (const d of place.dishes) {
        const cur = dishMap.get(d.name.toLowerCase());
        if (cur) {
          cur.mentions += d.mentions;
          cur.sentiment.pos += d.sentiment.pos;
          cur.sentiment.neu += d.sentiment.neu;
          cur.sentiment.neg += d.sentiment.neg;
        } else {
          dishMap.set(d.name.toLowerCase(), d);
        }
      }
      existing.dishes = Array.from(dishMap.values()).sort((a, b) => b.mentions - a.mentions);
      existing.reviews = [...existing.reviews, ...place.reviews].sort((a, b) =>
        b.date.localeCompare(a.date),
      );
      const total = existing.sentiment.pos + existing.sentiment.neu + existing.sentiment.neg;
      existing.groupFavourite = existing.memberCount >= 3 && total > 0 && existing.sentiment.pos / total >= 0.7;
    } else {
      if (osmKey) resolvedByOsmKey.set(osmKey, place);
      resolvedList.push(place);
    }
    resolvedCount++;
  }

  process.stdout.write("\n");
  resolvedList.sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name));
  reviewQueue.sort((a, b) => b.mentions - a.mentions || a.canonicalName.localeCompare(b.canonicalName));

  const citiesCount: Record<string, number> = {};
  for (const p of resolvedList) {
    const c = p.city ?? "Jamshedpur";
    citiesCount[c] = (citiesCount[c] ?? 0) + 1;
  }

  fs.mkdirSync(PROCESSED_DIR, { recursive: true });
  fs.writeFileSync(path.join(PROCESSED_DIR, "places.json"), JSON.stringify(resolvedList, null, 2), "utf-8");
  fs.writeFileSync(
    path.join(PROCESSED_DIR, "chat-places.json"),
    JSON.stringify(resolvedList, null, 2),
    "utf-8",
  );
  fs.writeFileSync(
    path.join(PROCESSED_DIR, "review-queue.json"),
    JSON.stringify(reviewQueue, null, 2),
    "utf-8",
  );

  const stats: IngestStats = {
    generatedAt: new Date().toISOString(),
    messagesParsed: parsed.messages.length,
    messagesSentToLlm: sanitized.length,
    mentionsExtracted: extracted.mentions.length,
    jsrMentions: extracted.jsrMentions.length,
    placesResolved: resolvedList.length,
    placesUnresolved: reviewQueue.length,
    placesIgnored,
    llmProvider: llm.name,
    llmModel: llm.model,
    llmCallsMade,
    llmCacheHits,
    dateOrderDetected: parsed.dateOrder,
    citiesCount,
  };

  fs.writeFileSync(path.join(PROCESSED_DIR, "stats.json"), JSON.stringify(stats, null, 2), "utf-8");

  console.log("\n=== Ingest Summary ===");
  console.log(`  Messages parsed     : ${stats.messagesParsed} (date order: ${stats.dateOrderDetected})`);
  console.log(`  Total mentions      : ${stats.mentionsExtracted}`);
  console.log(`  Jamshedpur mentions : ${stats.jsrMentions}`);
  console.log(`  Places resolved     : ${stats.placesResolved} across ${Object.keys(citiesCount).length} cities`);
  console.log(`  Places queued       : ${stats.placesUnresolved} (review at /admin/review in dev)`);
  console.log(`  Places ignored      : ${stats.placesIgnored}`);
  console.log(`  Cities              : ${Object.entries(citiesCount).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} (${n})`).join(", ")}`);
  console.log(`  LLM calls made      : ${stats.llmCallsMade} (cache hits: ${stats.llmCacheHits})`);
  console.log(`  Outputs written to  : data/processed/{places,chat-places,review-queue,stats}.json`);
}

main().catch((err) => {
  console.error("\n[Ingest Failed]", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
