import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { readCache, writeCache } from "./cache";
import { countSentiments, type ExtractedMention } from "./extract";
import type { LlmProvider } from "./llm/provider";
import { formatMemberDisplay, sanitizeReviewQuote } from "./privacy";
import type { Dish, Review, SentimentCounts, SentimentLabel, VegTag } from "./types";

const dishNormalizationSchema = z.object({
  dishes: z.array(
    z.object({
      canonicalName: z.string().min(1),
      veg: z.enum(["veg", "non_veg", "unknown"]),
      rawVariants: z.array(z.string()).default([]),
    }),
  ),
});

const DISH_GEMINI_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    dishes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          canonicalName: { type: Type.STRING },
          veg: { type: Type.STRING, enum: ["veg", "non_veg", "unknown"] },
          rawVariants: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["canonicalName", "veg", "rawVariants"],
      },
    },
  },
  required: ["dishes"],
};

function heuristicVegTag(dishName: string): VegTag {
  const lower = dishName.toLowerCase();
  if (
    /\b(chicken|mutton|fish|prawn|prawns|shrimp|beef|pork|crab|surmai|bhetki|ilish|egg|eggs|keema|lamb|non[- ]?veg|sushi|galouti|kabiraji)\b/.test(
      lower,
    )
  ) {
    return "non_veg";
  }
  if (
    /\b(paneer|veg|vegetarian|mushroom|palak|dal|daal|chola|chole|aloo|potato|corn|falafel|falfal|hummus|humus|avo|avocado|margherita|pesto|cheese|nutella|cookie|pancake|tiramisu|french toast|matcha|coffee|frappe|chai|tea|minty|melon|crush|affogato|bhel|pani puri|rasgulla|halwa|sweet|thali|dosa|idli|samosa|chaat|waffle|ice cream|brownie|cake|pasta|arrabiata|lotus stem)\b/.test(
      lower,
    )
  ) {
    return "veg";
  }
  return "unknown";
}

function titleCase(s: string): string {
  return s
    .trim()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export interface AggregatedPlaceCore {
  mentions: number;
  memberCount: number;
  sentiment: SentimentCounts;
  lastMentioned: string;
  groupFavourite: boolean;
  dishes: Dish[];
  reviews: Review[];
}

export async function aggregatePlace(params: {
  canonicalName: string;
  mentions: ExtractedMention[];
  aliasToSender: Map<string, string>;
  anonymizeMembers: boolean;
  llm: LlmProvider;
}): Promise<{ core: AggregatedPlaceCore; llmCallsMade: number; llmCacheHits: number }> {
  const { canonicalName, mentions, aliasToSender, anonymizeMembers, llm } = params;
  let llmCallsMade = 0;
  let llmCacheHits = 0;

  const distinctMembers = new Set(mentions.map((m) => m.alias));
  const sentiment = countSentiments(mentions.map((m) => m.sentiment));
  const lastMentioned = mentions
    .map((m) => m.date)
    .sort()
    .at(-1) ?? "";

  const totalSent = sentiment.pos + sentiment.neu + sentiment.neg;
  const posRatio = totalSent > 0 ? sentiment.pos / totalSent : 0;
  const groupFavourite = distinctMembers.size >= 3 && posRatio >= 0.7;

  // Collect raw dish occurrences with sentiment per mention
  const rawOccurrences: Array<{ raw: string; sentiment: SentimentLabel; mentionIdx: number }> = [];
  mentions.forEach((m, idx) => {
    for (const d of m.dishes) {
      const cleaned = d.trim();
      if (cleaned) rawOccurrences.push({ raw: cleaned, sentiment: m.sentiment, mentionIdx: idx });
    }
  });

  const uniqueRawDishes = Array.from(new Set(rawOccurrences.map((o) => o.raw)));
  const rawToCanonical = new Map<string, { name: string; veg: VegTag }>();

  // Use fast deterministic dish normalization when only a few raw variants exist,
  // avoiding unnecessary rate-limit bursts across hundreds of multi-city places.
  if (
    process.env.OFFLINE_CACHE_ONLY !== "1" &&
    uniqueRawDishes.length > 1 &&
    uniqueRawDishes.length <= 20 &&
    mentions.length >= 2
  ) {
    const cacheKey = JSON.stringify({
      version: "v1-dish-norm",
      provider: llm.name,
      model: llm.model,
      place: canonicalName,
      rawDishes: uniqueRawDishes,
    });

    let norm: z.output<typeof dishNormalizationSchema> | null = readCache<
      z.output<typeof dishNormalizationSchema>
    >("llm-dishes", cacheKey);
    if (norm) {
      llmCacheHits++;
    } else {
      try {
        const generated = await llm.generateJson({
          systemPrompt:
            "Merge obvious synonym/typo variants of dishes for one restaurant into clean Title Case canonical dish names, and classify veg/non_veg/unknown. Never invent dishes. Keep each input raw variant mapped to one canonical entry.",
          userPrompt: `Restaurant: ${canonicalName}\nRaw dish mentions: ${JSON.stringify(uniqueRawDishes)}`,
          zodSchema: dishNormalizationSchema,
          geminiSchema: DISH_GEMINI_SCHEMA,
        });
        norm = generated;
        writeCache("llm-dishes", cacheKey, norm);
        llmCallsMade++;
      } catch {
        norm = {
          dishes: uniqueRawDishes.map((raw) => ({
            canonicalName: titleCase(raw),
            veg: heuristicVegTag(raw),
            rawVariants: [raw],
          })),
        };
      }
    }

    for (const entry of norm.dishes) {
      const cleanName = titleCase(entry.canonicalName);
      rawToCanonical.set(entry.canonicalName.toLowerCase().trim(), {
        name: cleanName,
        veg: entry.veg,
      });
      for (const variant of entry.rawVariants) {
        rawToCanonical.set(variant.toLowerCase().trim(), {
          name: cleanName,
          veg: entry.veg,
        });
      }
    }
  }

  // Build Dish stats and track canonical dishes per mention index (so UI can highlight quotes)
  const dishMap = new Map<string, Dish>();
  const mentionDishes = new Map<number, Set<string>>();

  for (const occ of rawOccurrences) {
    const mapped = rawToCanonical.get(occ.raw.toLowerCase().trim()) ?? {
      name: titleCase(occ.raw),
      veg: heuristicVegTag(occ.raw),
    };
    const key = mapped.name.toLowerCase();
    let dish = dishMap.get(key);
    if (!dish) {
      dish = {
        name: mapped.name,
        veg: mapped.veg,
        mentions: 0,
        sentiment: { pos: 0, neu: 0, neg: 0 },
      };
      dishMap.set(key, dish);
    }
    dish.mentions++;
    dish.sentiment[occ.sentiment]++;

    let set = mentionDishes.get(occ.mentionIdx);
    if (!set) {
      set = new Set<string>();
      mentionDishes.set(occ.mentionIdx, set);
    }
    set.add(dish.name);
  }

  const dishes = Array.from(dishMap.values()).sort(
    (a, b) => b.mentions - a.mentions || b.sentiment.pos - a.sentiment.pos || a.name.localeCompare(b.name),
  );

  const LUKEWARM_RE = /\b(okayish|okish|mid|meh|average|mediocre|overrated|overpriced|underwhelming)\b/i;
  const EXCLUSION_RE = /\b(except|other than|apart from|don'?t recommend|skip|avoid)\b/i;

  const reviews: Review[] = mentions
    .filter((m) => {
      if (m.sentiment === "neg") return false;
      const t = m.text.trim();
      if (!t) return false;
      if (t.includes("?")) return false;
      if (LUKEWARM_RE.test(t) || EXCLUSION_RE.test(t)) return false;
      return true;
    })
    .map((m) => {
      const idx = mentions.indexOf(m);
      return {
        memberAlias: formatMemberDisplay(m.alias, aliasToSender, anonymizeMembers),
        text: sanitizeReviewQuote(m.text, 200),
        date: m.date,
        sentiment: m.sentiment,
        dishes: mentionDishes.has(idx) ? Array.from(mentionDishes.get(idx)!) : undefined,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    core: {
      mentions: mentions.length,
      memberCount: distinctMembers.size,
      sentiment,
      lastMentioned,
      groupFavourite,
      dishes,
      reviews,
    },
    llmCallsMade,
    llmCacheHits,
  };
}
