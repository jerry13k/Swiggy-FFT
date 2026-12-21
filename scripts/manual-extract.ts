import { loadEnvConfig } from "@next/env";
import fs from "fs";
import path from "path";

loadEnvConfig(process.cwd());

import {
  DEFAULT_CITY_CENTER_LAT,
  DEFAULT_CITY_CENTER_LNG,
} from "../lib/env";
import { parseWhatsAppChat, type ParsedMessage } from "../lib/parse";
import {
  formatMemberDisplay,
  sanitizeMessagesForLlm,
  sanitizeReviewQuote,
} from "../lib/privacy";
import {
  buildReviewQueueItem,
  loadManualLocations,
  resolvePlaceLocation,
} from "../lib/resolve";
import { slugify } from "../lib/slug";
import type {
  Dish,
  IngestStats,
  Place,
  PlaceCategory,
  Review,
  ReviewQueueItem,
  SentimentLabel,
  VegTag,
} from "../lib/types";

const RAW_CHAT_PATH = path.join(process.cwd(), "data", "raw", "whatsapp-chat.txt");
const ALIASES_PATH = path.join(process.cwd(), "data", "private", "aliases.json");
const PROCESSED_DIR = path.join(process.cwd(), "data", "processed");

interface CuratedPlaceRule {
  canonicalName: string;
  category: PlaceCategory;
  areaHint?: string;
  /** Exact substrings (case-insensitive) to match a Jamshedpur message */
  patterns: RegExp[];
  /** Optional date/text filter to exclude identical names mentioned in OTHER cities */
  exclude?: (msg: ParsedMessage) => boolean;
  /** Known dishes explicitly mentioned in those chat messages (checked against message text!) */
  dishPatterns: Array<{ name: string; veg: VegTag; pattern: RegExp }>;
  /** Sentiment override helper per quote */
  closed?: boolean;
}

const OTHER_CITY_DATES_FOR_MOCHA = new Set(["2026-08-04", "2026-08-09"]); // Ahmedabad & Mocha Delhi
const OTHER_CITY_DATES_FOR_UDIPI = new Set(["2026-07-11", "2026-07-15"]); // Mumbai & Manipal

const CURATED_PLACES: CuratedPlaceRule[] = [
  {
    canonicalName: "Browntown",
    category: "cafe",
    patterns: [/\bbrown\s*town\b/i],
    dishPatterns: [
      { name: "Ema Datshi", veg: "veg", pattern: /ema datshi/i },
      { name: "Affogato", veg: "veg", pattern: /affogato/i },
      { name: "Thai Green Curry", veg: "unknown", pattern: /thai green curry/i },
      { name: "Palak Patta Chaat", veg: "veg", pattern: /palak patta chaat/i },
      { name: "Avo Toast", veg: "veg", pattern: /avo toast/i },
      { name: "Falafel Hummus Platter", veg: "veg", pattern: /falfal humus|falafel/i },
      { name: "Chola Kulcha", veg: "veg", pattern: /chola kulcha/i },
      { name: "Matcha", veg: "veg", pattern: /matcha/i },
    ],
  },
  {
    canonicalName: "Mocha",
    category: "cafe",
    patterns: [/\bmocha\b/i],
    exclude: (m) => OTHER_CITY_DATES_FOR_MOCHA.has(m.date) || /mocha delhi/i.test(m.text),
    dishPatterns: [
      { name: "Boss Style Spaghetti", veg: "unknown", pattern: /boss style spaghetti/i },
      { name: "Pasta", veg: "unknown", pattern: /\bpasta\b/i },
      { name: "Veg Burger", veg: "veg", pattern: /veg burger/i },
    ],
  },
  {
    canonicalName: "Guild 45",
    category: "restaurant",
    patterns: [/\bguild(?:\s*45)?\b/i],
    dishPatterns: [
      { name: "Cream Cheese Dumplings", veg: "veg", pattern: /cream cheese dumplings/i },
      { name: "Pizza", veg: "unknown", pattern: /\bpizzas?\b/i },
      { name: "Tiramisu", veg: "veg", pattern: /tiramisu/i },
    ],
  },
  {
    canonicalName: "Tan Coffee",
    category: "cafe",
    patterns: [/\btan\s+coffee\b/i, /\bbrowntown,\s*tan,\s*starbucks\b/i],
    dishPatterns: [{ name: "Matcha", veg: "veg", pattern: /matcha/i }],
  },
  {
    canonicalName: "Pumpkin",
    category: "cafe",
    patterns: [/\bpumpk+in\b/i],
    dishPatterns: [{ name: "Tiramisu", veg: "veg", pattern: /tiramisu/i }],
  },
  {
    canonicalName: "Moon",
    category: "restaurant",
    patterns: [/\bmoon\b/i],
    exclude: (m) => /full moon cafe/i.test(m.text), // Havelock Island, Andaman
    dishPatterns: [
      { name: "Skillet Cookie", veg: "veg", pattern: /skillet cookie/i },
    ],
  },
  {
    canonicalName: "Aaoka",
    category: "cafe",
    patterns: [/\baaoka\b/i],
    dishPatterns: [
      { name: "Penne Arrabiata", veg: "veg", pattern: /penne arrabiata/i },
      { name: "Matcha", veg: "veg", pattern: /matcha/i },
      { name: "Tiramisu", veg: "veg", pattern: /tiramisu/i },
    ],
  },
  {
    canonicalName: "Mint Kitchen",
    category: "restaurant",
    patterns: [/\bmint(?:\s+kitchen)?\b/i],
    exclude: (m) => /minty/i.test(m.text),
    dishPatterns: [],
  },
  {
    canonicalName: "Aami Bangali",
    category: "restaurant",
    patterns: [/\ba+mi\s+bangali\b/i],
    dishPatterns: [
      { name: "Fish Fingers", veg: "non_veg", pattern: /fish fingers/i },
      { name: "Fish Kabiraji", veg: "non_veg", pattern: /fish kabiraji/i },
      { name: "Ilish Sorshe", veg: "non_veg", pattern: /ilish sorshe/i },
      { name: "Mutton Kosha", veg: "non_veg", pattern: /mutton kosha/i },
    ],
  },
  {
    canonicalName: "Nom Nom Wok",
    category: "restaurant",
    patterns: [/\bnom\s+nom\s+wok\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Mashq",
    category: "restaurant",
    patterns: [/\bmashq\b/i],
    dishPatterns: [{ name: "Nahari", veg: "non_veg", pattern: /nahari/i }],
  },
  {
    canonicalName: "Chai Break",
    category: "cafe",
    patterns: [/\bchai\s+break\b/i],
    dishPatterns: [{ name: "Arrabiata Pasta", veg: "veg", pattern: /arrabiata pasta/i }],
  },
  {
    canonicalName: "Moti Mahal",
    category: "restaurant",
    patterns: [/\bmoti\s+mahal\b/i],
    dishPatterns: [
      { name: "Chicken Tikka Biryani", veg: "non_veg", pattern: /chicken tikka biryani/i },
    ],
  },
  {
    canonicalName: "Blue Diamond",
    category: "restaurant",
    patterns: [/\bblue\s+diamond\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Novelty",
    category: "restaurant",
    patterns: [/\bnovelty\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Panjab Warga",
    category: "restaurant",
    patterns: [/\bpanjab\s+warga\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Pind Balluchi",
    category: "restaurant",
    areaHint: "PNM Mall",
    patterns: [/\bpind\s+balluchi\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Ganga Regency",
    category: "restaurant",
    patterns: [/\bganga\s+regency\b/i],
    exclude: (m) => /cava by ganga regency/i.test(m.text),
    dishPatterns: [],
  },
  {
    canonicalName: "Cava by Ganga Regency",
    category: "cafe",
    patterns: [/\bcava by ganga regency\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Biryani By Kilo",
    category: "cloud_kitchen",
    patterns: [/\bbiriy?ani\s+by\s+kilo\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Bikkgane Biryani",
    category: "cloud_kitchen",
    patterns: [/\bbikkgane\b/i],
    exclude: (m) => m.date === "2026-08-22", // Juhu thread
    dishPatterns: [],
  },
  {
    canonicalName: "Chocolate Room",
    category: "cafe",
    patterns: [/\bchocolate\s+room\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Lion's Pride",
    category: "pub",
    patterns: [/\blion['’]s\s+pride\b/i],
    dishPatterns: [
      { name: "Butter Garlic Prawns", veg: "non_veg", pattern: /butter garlic prawns/i },
      { name: "Honey Lemon Chicken", veg: "non_veg", pattern: /honey lemon chicken/i },
    ],
  },
  {
    canonicalName: "Tonik",
    category: "pub",
    patterns: [/\btonik\b/i],
    dishPatterns: [{ name: "Mango Beer", veg: "veg", pattern: /mango beer/i }],
  },
  {
    canonicalName: "Little Italy",
    category: "restaurant",
    patterns: [/\blittle\s+italy\b/i],
    dishPatterns: [{ name: "Pizza", veg: "veg", pattern: /pizza/i }],
  },
  {
    canonicalName: "Shreshtham",
    category: "sweet_shop",
    patterns: [/\bsh?resh?tham\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Shaligram Sweets",
    category: "sweet_shop",
    patterns: [/\bshaligram\s+sweets\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Chappan Bhog",
    category: "sweet_shop",
    patterns: [/\bchappan\s+bhog\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Shiv Shambu",
    category: "street_food",
    areaHint: "Sakchi",
    patterns: [/\bshiv\s+shambu\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Sukh Sagar",
    category: "restaurant",
    areaHint: "Sakchi",
    patterns: [/\bsukh\s+sagar\b/i],
    dishPatterns: [{ name: "Thali", veg: "veg", pattern: /\bthali\b/i }],
  },
  {
    canonicalName: "Anand",
    category: "restaurant",
    patterns: [/\banand\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Dasprakash",
    category: "restaurant",
    patterns: [/\bdasprakash\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Udipi",
    category: "restaurant",
    patterns: [/\budipi\b/i],
    exclude: (m) => OTHER_CITY_DATES_FOR_UDIPI.has(m.date),
    dishPatterns: [],
  },
  {
    canonicalName: "Khao Galli",
    category: "street_food",
    areaHint: "Bistupur",
    patterns: [/\bkhao\s+galli\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Mahakal Chai",
    category: "street_food",
    areaHint: "Bistupur",
    patterns: [/\bmahakal\s+chai\b/i],
    dishPatterns: [{ name: "Chai", veg: "veg", pattern: /\bchai\b/i }],
  },
  {
    canonicalName: "Arabian Shawarma",
    category: "fast_food",
    areaHint: "Bistupur",
    patterns: [/\barabian\s+shawarma\b/i],
    dishPatterns: [{ name: "Shawarma", veg: "non_veg", pattern: /shawarma/i }],
  },
  {
    canonicalName: "Apna Shawarma",
    category: "fast_food",
    areaHint: "Sakchi",
    patterns: [/\bapna\s+shawarma\b/i],
    dishPatterns: [{ name: "Shawarma", veg: "non_veg", pattern: /shawarma/i }],
  },
  {
    canonicalName: "Shawarmajaan",
    category: "fast_food",
    patterns: [/\bshawarmajaan\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Brothers Chaap",
    category: "restaurant",
    areaHint: "Sakchi",
    patterns: [/\bbrothers\s+chaap\b/i],
    dishPatterns: [{ name: "Chaap", veg: "veg", pattern: /chaap/i }],
  },
  {
    canonicalName: "All That Bakes",
    category: "bakery",
    patterns: [/\ball\s+that\s+bakes\b/i],
    dishPatterns: [{ name: "Tiramisu", veg: "veg", pattern: /tiramisu/i }],
  },
  {
    canonicalName: "Starbucks",
    category: "cafe",
    patterns: [/\bstarbucks\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Banjara",
    category: "restaurant",
    patterns: [/\bbanjara\b/i],
    exclude: (m) => /banjara hills/i.test(m.text), // Hyderabad
    dishPatterns: [],
  },
  {
    canonicalName: "Kadhi Patta",
    category: "restaurant",
    patterns: [/\bkadhi\s+patta\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Bottles",
    category: "pub",
    patterns: [/\bbottles\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Harida",
    category: "restaurant",
    patterns: [/\bharida\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Bon Appétit",
    category: "cafe",
    patterns: [/\bbon\s+app[eé]tit\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Sora",
    category: "restaurant",
    patterns: [/\bsora\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Hasapi",
    category: "restaurant",
    patterns: [/\bhasapi\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Universal",
    category: "restaurant",
    patterns: [/\buniversal\b/i],
    dishPatterns: [{ name: "Noodles", veg: "unknown", pattern: /noodles/i }],
  },
  {
    canonicalName: "Hana",
    category: "restaurant",
    patterns: [/\bhana\b/i],
    dishPatterns: [],
  },
  {
    canonicalName: "Umami",
    category: "restaurant",
    patterns: [/\bumami\b/i],
    dishPatterns: [],
  },
];

// Direct thread-context dishes verified line-by-line from the chat export
// (attaches replies directly answering a question about that specific Jamshedpur spot)
const VERIFIED_THREAD_DISHES: Record<string, Array<{ name: string; veg: VegTag; matchText: RegExp }>> = {
  Browntown: [
    { name: "Chicken Popcorn", veg: "non_veg", matchText: /^chicken popcorn/i },
    { name: "Sushi", veg: "non_veg", matchText: /^sushi$/i },
    { name: "Galouti Tart", veg: "non_veg", matchText: /galouti tart/i },
  ],
  Mocha: [
    { name: "Shish Taouk", veg: "non_veg", matchText: /shish taouk/i },
    { name: "Burger", veg: "unknown", matchText: /^burger$/i },
    { name: "Fish and Chips", veg: "non_veg", matchText: /fish and chips/i },
    { name: "Wild Mushroom Pasta", veg: "veg", matchText: /wild mushroom pasta/i },
    { name: "Dragon Cigar", veg: "veg", matchText: /dragon cigar/i },
    { name: "Amritsari Kulcha", veg: "veg", matchText: /amritsari kulcha/i },
  ],
  Aaoka: [
    { name: "Korean Bun", veg: "veg", matchText: /korean bun/i },
    { name: "French Fries", veg: "veg", matchText: /french fries/i },
    { name: "Mushroom Pate Toast", veg: "veg", matchText: /mushroom pate toast/i },
    { name: "Loaded Nachos", veg: "veg", matchText: /loaded nachos/i },
  ],
  "Guild 45": [
    { name: "Manchow Soup", veg: "veg", matchText: /manchow soup/i },
    { name: "Pan Seared Gyoza", veg: "unknown", matchText: /pan seared gyoza/i },
    { name: "White Sauce Pasta", veg: "veg", matchText: /white sauce pasta/i },
    { name: "Honey Glazed Pork Belly", veg: "non_veg", matchText: /honey glazed pork belly/i },
    { name: "Dosa Tacos", veg: "unknown", matchText: /dosa tacos/i },
    { name: "Butter Chicken Pizza", veg: "non_veg", matchText: /butter chicken pizza/i },
  ],
  "Tan Coffee": [
    { name: "Hell Pepper Burger", veg: "unknown", matchText: /hell pepper burger/i },
    { name: "Nutella Pancakes", veg: "veg", matchText: /nutella pancakes/i },
    { name: "Burnt Butter Frappe", veg: "veg", matchText: /burnt butter frappe/i },
    { name: "Pink Sauce Pasta", veg: "veg", matchText: /pink sauce pasta/i },
    { name: "Chipotle Nachos", veg: "veg", matchText: /chipotle.*nachos/i },
    { name: "Pancakes", veg: "veg", matchText: /\bpancakes\b/i },
    { name: "Mushroom Toast", veg: "veg", matchText: /mushroom toast/i },
    { name: "Caramel Burst Frappe", veg: "veg", matchText: /caramel burst frappe/i },
    { name: "Paneer Pizza", veg: "veg", matchText: /paneer pizza/i },
  ],
  Pumpkin: [
    { name: "Truffle Wedges", veg: "veg", matchText: /truffle wedges/i },
    { name: "Peri Peri Wedges", veg: "veg", matchText: /peri peri wedges/i },
    { name: "Schezwan Bao", veg: "veg", matchText: /schezwan bao/i },
    { name: "Minty Melon Crush", veg: "veg", matchText: /minty.*crush/i },
    { name: "Cinnamon Sugar French Toast", veg: "veg", matchText: /cinnamon sugar french toast/i },
    { name: "Khao Suey", veg: "veg", pattern: undefined, matchText: /khao suey/i } as never,
    { name: "Tacos", veg: "veg", matchText: /^khao suey[\s\S]*tacos/i },
    { name: "Chilli Paneer", veg: "veg", matchText: /chilli paneer/i },
    { name: "Honey Chilli Potato", veg: "veg", matchText: /honey chilli potato/i },
  ],
  Moon: [
    { name: "Mexican Rice Bowl", veg: "veg", matchText: /mexican rice bowl/i },
    { name: "Pesto Pasta", veg: "veg", matchText: /pesto pasta/i },
    { name: "Cream Cheese Dumplings", veg: "veg", matchText: /cream cheese dumplings/i },
    { name: "Lotus Stem", veg: "veg", matchText: /lotus stem/i },
  ],
  "Cava by Ganga Regency": [
    { name: "Mushroom Soup", veg: "veg", matchText: /mushroom soup/i },
  ],
  Hana: [
    { name: "BBQ Chicken Skewers", veg: "non_veg", matchText: /bbq chicken skewers/i },
  ],
  Umami: [
    { name: "Dahi Ke Kebab", veg: "veg", matchText: /dahi ke kebab/i },
  ],
};

function isQuestionOrRequest(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  // Pure questions asking for recommendations or opinions
  if (t.includes("?")) return true;
  // Exclusions like "(except novelty)" or "apart from X"
  if (/\b(except|apart from|other than|already tried)\b/i.test(t)) return true;
  // Recommendation-request phrasing even without '?'
  if (
    /\b(reccos?|recos?|recommendations?)\s+(please|pls|plz|plis|ples)\b/i.test(t) ||
    /\b(please|pls|plz|plis|ples)\s+(suggest|give|tell)\b/i.test(t) ||
    /\b(has anyone been|how is|can you suggest|can someone suggest|any good|any idea where|where can i|i am at .* for the first time)\b/i.test(t) ||
    /\b(for the first time)\b/i.test(t)
  ) {
    return true;
  }
  // Bare question-only lines like "Hasapi recommendations please" or "Pumpkin jsr recos pls"
  if (/^\s*[a-z0-9 '&-]+\s+(veg\s+)?(food\s+)?(jsr\s+)?(reccos?|recos?|recommendations?)\b/i.test(t)) {
    return true;
  }
  return false;
}

function classifySentiment(text: string): SentimentLabel {
  const lower = text.toLowerCase();
  if (/(bekar|matt jao|hated|terrible|don't go|dont go|undercooked|skip|average|sub par|don't order|2\/5|worst)/i.test(lower)) {
    return "neg";
  }
  if (/(best|amazing|goated|must try|love|beloved|great|good|nice|decent|affordable|🔥|😋|😍|✨|🤌|>>|pretty good|one of the best|seconded|truee|top)/i.test(lower)) {
    return "pos";
  }
  return "neu";
}

async function main() {
  console.log("=== FEXI Map — Manual (Zero-LLM) Extract + OSM Geocode ===");

  const userAgent =
    process.env.NOMINATIM_USER_AGENT?.trim() || "FEXI-Map/0.1 (local-dev@example.com)";
  const centerLat = Number(process.env.CITY_CENTER_LAT || DEFAULT_CITY_CENTER_LAT);
  const centerLng = Number(process.env.CITY_CENTER_LNG || DEFAULT_CITY_CENTER_LNG);
  const anonymize = (process.env.ANONYMIZE_MEMBERS ?? "true").toLowerCase() !== "false";

  const raw = fs.readFileSync(RAW_CHAT_PATH, "utf-8");
  const parsed = parseWhatsAppChat(raw, "MM/DD");
  const { sanitized, aliasMap } = sanitizeMessagesForLlm(parsed.messages, ALIASES_PATH);
  const aliasToSender = new Map<string, string>();
  for (const [s, a] of Object.entries(aliasMap.senderToAlias)) aliasToSender.set(a, s);

  const manualOverrides = loadManualLocations();
  const allChatPlaces: Array<Place & { pinned: boolean }> = [];
  const resolvedList: Place[] = [];
  const reviewQueue: ReviewQueueItem[] = [];
  let totalJsrMentions = 0;

  console.log(
    `Parsed ${parsed.messages.length} messages (MM/DD). Matching ${CURATED_PLACES.length} curated Jamshedpur places...`,
  );

  for (const rule of CURATED_PLACES) {
    const matchedMsgs = parsed.messages.filter((m, idx) => {
      if (rule.exclude && rule.exclude(m)) return false;
      return rule.patterns.some((re) => re.test(m.text)) && sanitized[idx] !== undefined;
    });

    const matchedSanitized = parsed.messages
      .map((m, idx) => ({ m, s: sanitized[idx]! }))
      .filter(({ m }) => {
        if (rule.exclude && rule.exclude(m)) return false;
        if (!rule.patterns.some((re) => re.test(m.text))) return false;
        // Skip questions, pure recommendation requests, and exclusions like "(except novelty)"
        if (/\b(except|apart from|other than)\s+[^.!?\n]*\b/i.test(m.text)) {
          // Ensure we only drop when THIS place is inside the exclusion phrase
          const excludedHit = rule.patterns.some((re) => {
            const mEx = /\b(?:except|apart from|other than)\s+([^.!?\n)]+)/i.exec(m.text);
            return mEx && mEx[1] ? re.test(mEx[1]) : false;
          });
          if (excludedHit) return false;
        }
        return true;
      });

    if (matchedSanitized.length === 0) continue;

    // Only keep good/positive or clean factual recommendation reviews — NEVER questions, requests, or negative reviews
    const reviewMessages = matchedSanitized.filter(({ m }) => {
      if (isQuestionOrRequest(m.text)) return false;
      if (classifySentiment(m.text) === "neg") return false;
      if (/\b(okayish|mid|meh)\b/i.test(m.text)) return false;
      return true;
    });
    if (reviewMessages.length === 0) {
      // Skip places that only ever had questions or negative reviews (unless they have verified recommended dishes)
      if ((VERIFIED_THREAD_DISHES[rule.canonicalName]?.length ?? 0) === 0) continue;
    }
    const effectiveMentions = reviewMessages.length > 0 ? reviewMessages : matchedSanitized.filter(({ m }) => classifySentiment(m.text) !== "neg");
    if (effectiveMentions.length === 0) continue;
    totalJsrMentions += effectiveMentions.length;

    const distinctMembers = new Set(effectiveMentions.map((x) => x.s.alias));
    const sentiment = { pos: 0, neu: 0, neg: 0 };
    const dishMap = new Map<string, Dish>();
    const reviews: Review[] = [];

    for (const { m, s } of reviewMessages) {
      const sent = classifySentiment(m.text);
      sentiment[sent]++;
      const taggedDishes: string[] = [];

      for (const dp of rule.dishPatterns) {
        if (dp.pattern.test(m.text)) {
          taggedDishes.push(dp.name);
          const cur = dishMap.get(dp.name) ?? {
            name: dp.name,
            veg: dp.veg,
            mentions: 0,
            sentiment: { pos: 0, neu: 0, neg: 0 },
          };
          cur.mentions++;
          cur.sentiment[sent]++;
          dishMap.set(dp.name, cur);
        }
      }

      reviews.push({
        memberAlias: formatMemberDisplay(s.alias, aliasToSender, anonymize),
        text: sanitizeReviewQuote(s.text, 200),
        date: m.date,
        sentiment: sent,
        dishes: taggedDishes.length > 0 ? taggedDishes : undefined,
      });
    }

    // Attach verified direct-reply dishes from the exact same chat thread
    const threadDishes = VERIFIED_THREAD_DISHES[rule.canonicalName] ?? [];
    for (const td of threadDishes) {
      const hitMsg = parsed.messages
        .map((m, idx) => ({ m, s: sanitized[idx]! }))
        .find(({ m }) => td.matchText.test(m.text));
      if (hitMsg) {
        const sent = classifySentiment(hitMsg.m.text);
        const cur = dishMap.get(td.name) ?? {
          name: td.name,
          veg: td.veg,
          mentions: 0,
          sentiment: { pos: 0, neu: 0, neg: 0 },
        };
        cur.mentions++;
        cur.sentiment[sent]++;
        dishMap.set(td.name, cur);
      }
    }

    const lastMentioned = matchedMsgs
      .map((m) => m.date)
      .sort()
      .at(-1) ?? "";
    const totalSent = sentiment.pos + sentiment.neu + sentiment.neg;
    const groupFavourite = distinctMembers.size >= 3 && totalSent > 0 && sentiment.pos / totalSent >= 0.7;

    const dishes = Array.from(dishMap.values()).sort(
      (a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name),
    );
    reviews.sort((a, b) => b.date.localeCompare(a.date));

    const slug = slugify(rule.canonicalName);
    const resolution = await resolvePlaceLocation({
      canonicalName: rule.canonicalName,
      areaHint: rule.areaHint,
      userAgent,
      centerLat,
      centerLng,
      manualOverrides,
    });

    if (resolution.status === "ignored") continue;

    if (resolution.status === "resolved" && resolution.lat !== undefined && resolution.lng !== undefined) {
      const placeObj: Place = {
        id: slug,
        name: rule.canonicalName,
        area: resolution.area || rule.areaHint,
        category: rule.category,
        lat: resolution.lat,
        lng: resolution.lng,
        address: resolution.address || `${rule.areaHint || "Jamshedpur"}, Jharkhand`,
        mentions: effectiveMentions.length,
        memberCount: distinctMembers.size,
        sentiment,
        lastMentioned,
        groupFavourite,
        dishes,
        reviews,
        osm: resolution.osm,
        cuisine: resolution.cuisine,
        openingHours: resolution.openingHours,
        locationSource: resolution.locationSource ?? "nominatim",
        closed: resolution.closed,
      };
      resolvedList.push(placeObj);
      allChatPlaces.push({ ...placeObj, pinned: true });
      console.log(`  [PIN]   ${rule.canonicalName} (${resolution.locationSource}) -> ${resolution.lat.toFixed(4)}, ${resolution.lng.toFixed(4)}`);
    } else {
      // Keep full place metadata (proper reviews + dishes + sentiment) in chat-places.json WITHOUT inventing lat/lng
      allChatPlaces.push({
        id: slug,
        name: rule.canonicalName,
        area: rule.areaHint,
        category: rule.category,
        lat: Number.NaN,
        lng: Number.NaN,
        address: rule.areaHint ? `${rule.areaHint}, Jamshedpur (pin pending)` : "Jamshedpur (pin pending)",
        mentions: effectiveMentions.length,
        memberCount: distinctMembers.size,
        sentiment,
        lastMentioned,
        groupFavourite,
        dishes,
        reviews,
        locationSource: "manual",
        pinned: false,
      });
      reviewQueue.push(
        buildReviewQueueItem({
          id: slug,
          canonicalName: rule.canonicalName,
          rawNames: [rule.canonicalName],
          areaHint: rule.areaHint,
          category: rule.category,
          mentions: effectiveMentions.length,
          memberCount: distinctMembers.size,
          quotes: reviews.slice(0, 5).map((r) => ({
            text: r.text,
            date: r.date,
            memberAlias: r.memberAlias,
          })),
          candidates: resolution.candidates,
          reason: resolution.reason ?? "Unresolved on OSM",
        }),
      );
      console.log(`  [QUEUE] ${rule.canonicalName} (${resolution.reason}) [${reviews.length} reviews, ${dishes.length} dishes]`);
    }
  }

  resolvedList.sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name));
  allChatPlaces.sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name));
  reviewQueue.sort((a, b) => b.mentions - a.mentions || a.canonicalName.localeCompare(b.canonicalName));

  fs.mkdirSync(PROCESSED_DIR, { recursive: true });
  fs.writeFileSync(path.join(PROCESSED_DIR, "places.json"), JSON.stringify(resolvedList, null, 2), "utf-8");
  fs.writeFileSync(
    path.join(PROCESSED_DIR, "chat-places.json"),
    JSON.stringify(allChatPlaces, null, 2),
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
    messagesSentToLlm: 0,
    mentionsExtracted: totalJsrMentions,
    jsrMentions: totalJsrMentions,
    placesResolved: resolvedList.length,
    placesUnresolved: reviewQueue.length,
    placesIgnored: 0,
    llmProvider: "gemini",
    llmModel: "manual-extract (LLM skipped)",
    llmCallsMade: 0,
    llmCacheHits: 0,
    dateOrderDetected: "MM/DD",
  };
  fs.writeFileSync(path.join(PROCESSED_DIR, "stats.json"), JSON.stringify(stats, null, 2), "utf-8");

  console.log("\n=== Manual Extract Summary ===");
  console.log(`  Places resolved (on map): ${resolvedList.length}`);
  console.log(`  Places queued (review)  : ${reviewQueue.length}`);
  console.log(`  JSR mentions matched    : ${totalJsrMentions}`);
}

main().catch((err) => {
  console.error("Failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
