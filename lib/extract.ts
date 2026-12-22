import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { readCache, writeCache } from "./cache";
import type { LlmProvider } from "./llm/provider";
import type { SanitizedMessage } from "./privacy";
import type { PlaceCategory, SentimentLabel } from "./types";

const WINDOW_SIZE = 60;
const WINDOW_OVERLAP = 5;
const CONTEXT_MESSAGES = 3;
const PROMPT_VERSION = "v3-multi-city";

export const mentionSchema = z.object({
  messageId: z.string(),
  placeName: z.string().min(1),
  canonicalName: z.string().min(1),
  areaHint: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  isJamshedpur: z.boolean().optional().default(false),
  category: z.enum([
    "restaurant",
    "cafe",
    "pub",
    "bakery",
    "street_food",
    "sweet_shop",
    "fast_food",
    "cloud_kitchen",
    "other",
  ]),
  sentiment: z.enum(["pos", "neu", "neg"]),
  dishes: z.array(z.string()).default([]),
  isClosed: z.boolean().optional().default(false),
});

export const extractionWindowSchema = z.object({
  mentions: z.array(mentionSchema).default([]),
});

export type ExtractedMention = z.output<typeof mentionSchema> & {
  date: string;
  alias: string;
  text: string;
};

const EXTRACTION_GEMINI_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    mentions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          messageId: { type: Type.STRING },
          placeName: { type: Type.STRING },
          canonicalName: { type: Type.STRING },
          areaHint: { type: Type.STRING, nullable: true },
          city: { type: Type.STRING, nullable: true },
          isJamshedpur: { type: Type.BOOLEAN },
          category: {
            type: Type.STRING,
            enum: [
              "restaurant",
              "cafe",
              "pub",
              "bakery",
              "street_food",
              "sweet_shop",
              "fast_food",
              "cloud_kitchen",
              "other",
            ],
          },
          sentiment: { type: Type.STRING, enum: ["pos", "neu", "neg"] },
          dishes: { type: Type.ARRAY, items: { type: Type.STRING } },
          isClosed: { type: Type.BOOLEAN },
        },
        required: [
          "messageId",
          "placeName",
          "canonicalName",
          "isJamshedpur",
          "category",
          "sentiment",
          "dishes",
        ],
      },
    },
  },
  required: ["mentions"],
};

const EXTRACTION_SYSTEM_PROMPT = `You extract food place recommendations from an Indian college WhatsApp food group (multi-city).
Messages mix English, Hinglish (e.g. "bekar jagah hai matt jao", "goated", "mast", "thoda mid"), emojis, typos, and nicknames.

CRITICAL RULES:
1. Only extract real named restaurants, cafes, pubs, bakeries, sweet shops, street food stalls, fast food outlets, or cloud kitchens. Do NOT extract generic foods, cities, malls alone, or jokes.
2. DO NOT extract pure questions/requests (e.g. "any veg recos in chandigarh?") or exclusions (e.g. "(except novelty)"). Only extract when a member is naming, recommending, or commenting on a place.
3. MULTI-CITY: Extract places for ALL Indian cities discussed in the chat!
   - Determine the "city" accurately from the message AND the surrounding thread context (e.g., if a message asks "Any veg food recommendations for Chandigarh?" and replies list "Ovenfresh", "Pal dhaba sector 22", set city="Chandigarh" for each reply!).
   - Use standard city names: "Jamshedpur", "Kolkata", "Delhi", "Gurgaon", "Noida", "Mumbai", "Bengaluru", "Pune", "Hyderabad", "Goa", "Chandigarh", "Jaipur", "Ahmedabad", "Chennai", "Ranchi", "Patna", "Bhubaneswar", "Lucknow", "Nagpur", "Indore", "Surat", "Kochi", "Varanasi", "Udaipur", "Amritsar", "Bhopal", "Raipur", "Guwahati", "Shillong", "Mysuru", "Mangaluru", "Manipal", "Dehradun", etc.
   - If NO city is stated in the message or thread context and the place is a Jamshedpur/XLRI campus hangout (e.g. Browntown, Mocha, Guild 45, Moon, Aaoka, Pumpkin, Tan Coffee, Mint Kitchen, Novelty, Moti Mahal, Chai Break, Blue Diamond, Ganga Regency, Cava, Pind Balluchi PNM, Panjab Warga, Aami Bangali, Shreshtham, Shaligram Sweets, Chappan Bhog, Arabian Shawarma, Apna Shawarma, Mashq, Bottles, Nom Nom Wok, Chocolate Room, Lion's Pride, Tonik, Anand, Dasprakash, Udipi, Sukh Sagar, Brothers Chaap, Banjara, Kadhi Patta, Little Italy, All That Bakes), set city="Jamshedpur" and isJamshedpur=true.
   - Set isJamshedpur=true ONLY when city is "Jamshedpur". If a city truly cannot be determined from context, set city=null.
   - Skip foreign/international cities outside India (e.g., Bangkok, New York, Dubai, London).
4. Resolve obvious typos/short names into clean Title Case canonicalName:
   - "Guild" / "guild 45" -> "Guild 45"
   - "Pumpkkin" / "Pumpkin jsr" -> "Pumpkin"
   - "Srestham" -> "Shreshtham"
   - "Ami Bangali" -> "Aami Bangali"
   - "Mint" -> "Mint Kitchen"
   - "Browntown" / "Brown Town" -> "Browntown"
   - "Tan" / "Tan Coffee jsr" -> "Tan Coffee"
5. Only include dishes explicitly mentioned for that place in THAT message (or directly replying to a question about that place). Never invent dishes.
6. Sentiment: "pos" for recommendations/praise ("goated", "must try", "amazing", "best", "seconded", "🔥", listing a spot in response to a recommendation request), "neg" for warnings/criticism ("bekar", "hated it", "terrible", "undercooked", "skip", "sub par", "average", "2/5", "don't go"), "neu" for factual/neutral mentions or "okayish"/"decent"/"mid".
7. Extract ONLY from messages listed under "TARGET MESSAGES" (do not re-extract from "CONTEXT ONLY").`;

const VERIFY_DISHES_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    supportedDishes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["supportedDishes"],
};

const verifyDishesZodSchema = z.object({
  supportedDishes: z.array(z.string()),
});

export interface WindowDef {
  context: SanitizedMessage[];
  target: SanitizedMessage[];
}

export function buildWindows(
  messages: SanitizedMessage[],
  windowSize = WINDOW_SIZE,
  overlap = WINDOW_OVERLAP,
  contextSize = CONTEXT_MESSAGES,
): WindowDef[] {
  const step = Math.max(1, windowSize - overlap);
  const windows: WindowDef[] = [];
  for (let start = 0; start < messages.length; start += step) {
    const end = Math.min(messages.length, start + windowSize);
    const contextStart = Math.max(0, start - contextSize);
    windows.push({
      context: messages.slice(contextStart, start),
      target: messages.slice(start, end),
    });
    if (end >= messages.length) break;
  }
  return windows;
}

function formatMsg(m: SanitizedMessage): string {
  return `[${m.id}] (${m.date}) ${m.alias}: ${m.text}`;
}

function renderProgressBar(current: number, total: number, width = 24): string {
  const ratio = total > 0 ? current / total : 1;
  const filled = Math.round(ratio * width);
  return `[${"#".repeat(filled)}${"-".repeat(width - filled)}] ${current}/${total}`;
}

export async function extractMentions(
  messages: SanitizedMessage[],
  llm: LlmProvider,
): Promise<{
  mentions: ExtractedMention[];
  jsrMentions: ExtractedMention[];
  llmCallsMade: number;
  llmCacheHits: number;
}> {
  const windows = buildWindows(messages);
  const byId = new Map(messages.map((m) => [m.id, m]));
  const dedup = new Set<string>();
  const allMentions: ExtractedMention[] = [];
  let llmCallsMade = 0;
  let llmCacheHits = 0;

  console.log(`\nExtracting mentions across ${windows.length} windows (concurrency: 1, model: ${llm.model})...`);

  for (let i = 0; i < windows.length; i++) {
    const w = windows[i]!;
    const userPrompt = [
      w.context.length > 0 ? "CONTEXT ONLY (do NOT extract from these):\n" + w.context.map(formatMsg).join("\n") : "",
      "TARGET MESSAGES (extract mentions ONLY from these):\n" + w.target.map(formatMsg).join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n");

    const cacheKey = JSON.stringify({
      version: PROMPT_VERSION,
      provider: llm.name,
      model: llm.model,
      prompt: userPrompt,
    });

    let result: z.output<typeof extractionWindowSchema> | null = readCache<
      z.output<typeof extractionWindowSchema>
    >("llm-extract", cacheKey);
    if (result) {
      llmCacheHits++;
    } else {
      const generated = await llm.generateJson({
        systemPrompt: EXTRACTION_SYSTEM_PROMPT,
        userPrompt,
        zodSchema: extractionWindowSchema,
        geminiSchema: EXTRACTION_GEMINI_SCHEMA,
      });
      result = generated;
      writeCache("llm-extract", cacheKey, result);
      llmCallsMade++;
      // Gentle pacing between live free-tier calls to avoid transient 429/503 spikes
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }

    for (const m of result.mentions) {
      const msg = byId.get(m.messageId);
      if (!msg) continue;
      // Deduplicate overlapping windows by messageId + city + canonicalName
      const cityKey = (m.city ?? (m.isJamshedpur ? "Jamshedpur" : "")).toLowerCase().trim();
      const key = `${m.messageId}|${cityKey}|${m.canonicalName.toLowerCase().trim()}`;
      if (dedup.has(key)) continue;
      dedup.add(key);

      allMentions.push({
        ...m,
        isJamshedpur: m.isJamshedpur || cityKey === "jamshedpur",
        date: msg.date,
        alias: msg.alias,
        text: msg.text,
      });
    }

    process.stdout.write(`\r  ${renderProgressBar(i + 1, windows.length)}  (cache hits: ${llmCacheHits}, calls: ${llmCallsMade})`);
  }
  process.stdout.write("\n");

  const jsrMentions = allMentions.filter((m) => m.isJamshedpur);
  return { mentions: allMentions, jsrMentions, llmCallsMade, llmCacheHits };
}

/**
 * Second verification pass: for places with >=3 mentions, verify each extracted dish
 * is genuinely supported by at least one quoted message and drop unsupported ones.
 */
export async function verifyHighImpactDishes(
  groups: Map<string, { canonicalName: string; mentions: ExtractedMention[] }>,
  llm: LlmProvider,
): Promise<{ llmCallsMade: number; llmCacheHits: number; droppedCount: number }> {
  let llmCallsMade = 0;
  let llmCacheHits = 0;
  let droppedCount = 0;

  for (const [, group] of groups) {
    if (group.mentions.length < 3) continue;
    const rawDishes = Array.from(
      new Set(
        group.mentions.flatMap((m) => m.dishes.map((d) => d.trim()).filter(Boolean)),
      ),
    );
    if (rawDishes.length === 0) continue;

    const quotes = group.mentions.map((m) => `- ${m.text}`).join("\n");
    const userPrompt = [
      `Place: ${group.canonicalName}`,
      `Candidate dishes: ${JSON.stringify(rawDishes)}`,
      `Quoted group messages:\n${quotes}`,
      `Return ONLY the candidate dishes that are genuinely mentioned or directly recommended in the quoted messages above. Drop anything unsupported, hallucinated, or unrelated.`,
    ].join("\n\n");

    const cacheKey = JSON.stringify({
      version: "v1-verify-dishes",
      provider: llm.name,
      model: llm.model,
      place: group.canonicalName,
      dishes: rawDishes,
      quotes,
    });

    let res = readCache<{ supportedDishes: string[] }>("llm-verify", cacheKey);
    if (res) {
      llmCacheHits++;
    } else {
      res = await llm.generateJson({
        systemPrompt:
          "You are a strict fact-checker. Given a restaurant name, candidate dish list, and quoted WhatsApp messages, return only the exact dishes from the candidate list that appear in or are clearly referenced by the messages.",
        userPrompt,
        zodSchema: verifyDishesZodSchema,
        geminiSchema: VERIFY_DISHES_SCHEMA,
      });
      writeCache("llm-verify", cacheKey, res);
      llmCallsMade++;
    }

    const allowed = new Set(res.supportedDishes.map((d) => d.toLowerCase().trim()));
    for (const m of group.mentions) {
      const before = m.dishes.length;
      m.dishes = m.dishes.filter((d) => allowed.has(d.toLowerCase().trim()));
      droppedCount += before - m.dishes.length;
    }
  }

  return { llmCallsMade, llmCacheHits, droppedCount };
}

export function dominantCategory(categories: PlaceCategory[]): PlaceCategory {
  const counts = new Map<PlaceCategory, number>();
  for (const c of categories) counts.set(c, (counts.get(c) ?? 0) + 1);
  let best: PlaceCategory = "restaurant";
  let bestCount = -1;
  for (const [k, v] of counts) {
    if (v > bestCount) {
      best = k;
      bestCount = v;
    }
  }
  return best;
}

export function countSentiments(sentiments: SentimentLabel[]) {
  let pos = 0;
  let neu = 0;
  let neg = 0;
  for (const s of sentiments) {
    if (s === "pos") pos++;
    else if (s === "neg") neg++;
    else neu++;
  }
  return { pos, neu, neg };
}
