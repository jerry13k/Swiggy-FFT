# FEXI Map — Multi-City Food Explorer from WhatsApp Chats

[![Live Demo](https://img.shields.io/badge/Live%20App-fexi--map.vercel.app-E85D04?style=for-the-badge&logo=vercel&logoColor=white)](https://fexi-map.vercel.app)
[![Next.js 15](https://img.shields.io/badge/Next.js-15%20App%20Router-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![MapLibre GL](https://img.shields.io/badge/MapLibre%20GL-OpenFreeMap-396CB2?style=for-the-badge)](https://openfreemap.org)
[![Swiggy MCP](https://img.shields.io/badge/Swiggy-Food%20%26%20Dineout%20MCP-FC8019?style=for-the-badge)](https://mcp.swiggy.com/builders/docs/)

**FEXI Map** turns a real WhatsApp food-group chat export (English + Hinglish, typos, nicknames, multi-city threads) into a Google-Maps-style interactive explore app powered by **zero paid services** — no Google Maps, Places, or Routes SDKs or credit card required.

Built as a prototype for **Swiggy's Food for Thought 2.0** case competition.

> **Live production app:** **[https://fexi-map.vercel.app](https://fexi-map.vercel.app)**

---

## Live Dataset Highlights

Extracted from a **3,434-message** multi-city food group export (`DD/MM`, `2025-07-02` → `2026-12-19`):

| Metric | Live Value |
| --- | --- |
| Messages parsed | **3,434** *(471 system, 108 media/deleted, 4 duplicates dropped)* |
| Place mentions extracted | **2,935** *(868 in Jamshedpur, 2,067 across 38 other cities)* |
| Pinned places on map | **452** across **39 Indian cities** *(407 exact OSM nodes + 45 verified Jamshedpur overrides)* |
| Ranked dishes | **550** *(with veg / non-veg / unknown markers & click-to-highlight quotes)* |
| Clean anonymised quotes | **1,135** *(negative, lukewarm, exclusion & question messages filtered out)* |
| Group Favourites | **63** *(≥ 3 distinct members AND ≥ 70% positive sentiment)* |
| Swiggy-checked spots | **112** across **14 cities** → **83 matched** (**69 Food**, **41 Dineout**, **14 live priced dishes**) |

---

## Screenshots

### Multi-City Desktop Explorer (`39` cities · `452` verified spots)
![FEXI Map desktop multi-city explorer](docs/screenshots/desktop-multicity.png)

### Place Detail Panel — Swiggy Live Snapshot, Offers, Menu Prices & Dishes
![Guild 45 place detail panel in Jamshedpur with Swiggy Food and Dineout details](docs/screenshots/jamshedpur-place-detail.png)

### Per-City Swiggy Coverage Breakdown
![Swiggy coverage panel showing matched Food and Dineout share by city](docs/screenshots/swiggy-coverage.png)

### City-Scoped View — Kolkata (`37` spots clustered around Park Street, Esplanade & Bidhannagar)
![FEXI Map zoomed into Kolkata](docs/screenshots/kolkata-city-view.png)

### Mobile Responsive View (`390×844` with bottom sheet & safe-area layout)
<p align="center">
  <img src="docs/screenshots/mobile-view.png" alt="FEXI Map mobile view showing Guild 45 bottom sheet" width="320" />
</p>

---

## Architecture

```mermaid
flowchart LR
    A["WhatsApp Export (.txt)\ndata/raw/ (gitignored)"] --> B["lib/parse.ts\nAndroid & iOS, 12h/24h,\nDD/MM or MM/DD"]
    B --> C["lib/privacy.ts\nAliases (M1, M2...)\nStrip phones & URLs"]
    C --> D["lib/extract.ts\nGemini Free Tier / Ollama\n60-msg windows + cache"]
    D --> E["Dish Verification Pass\n3+ mention places"]
    E --> F["lib/resolve.ts\nPhoton + Nominatim\n45+ Indian city bboxes"]
    F --> G["lib/aggregate.ts\nRanked dishes & clean quotes\nGroup Favourite badge"]
    G --> H["data/processed/\nplaces.json, stats.json,\nreview-queue.json"]
    H --> I["scripts/swiggy-match*.ts\nSwiggy Food & Dineout MCP\nOAuth 2.1 + PKCE (local)"]
    I --> J["data/processed/\nswiggy-snapshot.json"]
    H --> K["Next.js 15 App\n(Vercel Production)"]
    J --> K
    K --> L["MapLibre GL + OpenFreeMap\n+ HeiGIT OpenRouteService"]
```

---

## Features

- **Multi-City Exploration**: Switch smoothly between **All cities (452)**, **Bengaluru (72)**, **Jamshedpur (56)**, **Mumbai (55)**, **Delhi (40)**, **Kolkata (37)**, **Pune (35)**, **Goa (25)**, **Hyderabad (25)**, **Varanasi (20)**, **Chennai (11)**, and 29 more cities with automatic map `fitBounds` and `?city=` URL sync.
- **Zero-Cost Map Stack**: MapLibre GL (`react-map-gl/maplibre`) with OpenFreeMap Liberty tiles, GeoJSON clustering (`clusterRadius: 50`, `clusterMaxZoom: 14`), category-colored pins scaled by `sqrt(mentions)`, selection halo, top-layer active marker, and labels at zoom 13+.
- **Stacked-Pin Chooser Popover**: Clicking a map pin shared by multiple venues (e.g., mall food courts or adjacent street spots) opens a compact chooser so every venue is directly reachable.
- **Dish-First Search & Filters**: Searching `"biryani"` or `"pasta"` ranks places primarily by that dish's mention count. Filter by city, category, area, veg options, Group Favourite, minimum mentions, **On Swiggy delivery**, **Bookable on Dineout**, **Not on Swiggy**, and **This area** (viewport sync).
- **Rich Place Detail Panel**: Ranked top dishes with FSSAI-style veg/non-veg markers, click-to-highlight quotes, sentiment breakdown bar, anonymised quoted reviews, OSM metadata (`cuisine`, `openingHours`, `locationSource` strictly when present), and **"Group favourite"** badge.
- **Swiggy Food & Dineout Integration (`lib/swiggy/`)**:
  - Unified adapter supporting `mock`, `snapshot` (active in production), and local `live` MCP mode.
  - Displays Swiggy rating, cost for two, cuisines, availability (`OPEN` / `CLOSED`) with exact **IST date + time** snapshot timestamp, Dineout offers/deals, and matched menu items with live prices (`as of` date).
  - Clickable **`Search on Swiggy`** / **`Find on Dineout`** search links (`https://www.swiggy.com/search?query=...`) whenever Swiggy's discovery API omits a direct deep-link URL.
  - **Swiggy Coverage Panel**: Per-city progress bars showing % matched on Food & Dineout plus top-mentioned spots not on Swiggy.
- **Directions (OpenRouteService + Google Maps Fallback)**: Drive (`driving-car`, labelled *"by car or two-wheeler (approx.)"*), Walk (`foot-walking`), and Cycle (`cycling-regular`) with GeoJSON route polyline, turn-by-turn steps, caching, same-origin check, and per-IP rate limiting. Always includes outbound **Open in Google Maps** (plus 2-wheeler mode) and **View street level** panorama link.
- **Shareable URLs**: `?place=ID&city=...&q=...&category=...&veg=1&fav=1` restores selection and filters on load.
- **Pick for me**: Randomly selects a spot from the current filtered list (weighted toward Group Favourites).
- **Mobile-First Bottom Sheet**: Dynamic `dvh` snap heights (`collapsed`, `half`, `expanded`), safe-area insets (`viewportFit: "cover"`), auto-expand on search/filter/coverage taps, `16px` mobile search input (prevents iOS Safari auto-zoom), and bottom-sheet-aware `flyTo`/`fitBounds` padding so selected pins stay visible in the top half of the screen.
- **Dev-Only Review Queue (`/admin/review`)**: Resolves ambiguous pins via candidate selection, map click, Google Maps URL parsing (`@lat,lng`, `!3d!4d`, and server-side expansion of `maps.app.goo.gl`), or ignore/closed. Automatically disabled (`404`) when `NODE_ENV=production`.

---

## Swiggy Coverage Snapshot (`2026-12-22`)

| City | Checked | Food | Dineout | Either | Not on Swiggy | Coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Jamshedpur** | 56 | 33 | 24 | 40 | 10 | **71%** |
| **Kolkata** | 11 | 10 | 7 | 10 | 0 | **91%** |
| **Bengaluru** | 9 | 5 | 2 | 6 | 0 | **67%** |
| **Mumbai** | 8 | 5 | 2 | 7 | 0 | **88%** |
| **Goa** | 7 | 5 | 2 | 6 | 0 | **86%** |
| **Delhi** | 6 | 2 | 4 | 5 | 0 | **83%** |
| **Varanasi** | 4 | 2 | 0 | 2 | 0 | **50%** |
| **Pune** | 3 | 2 | 0 | 2 | 0 | **67%** |
| **Hyderabad** | 2 | 2 | 0 | 2 | 0 | **100%** |
| **Chandigarh** | 2 | 1 | 0 | 1 | 0 | **50%** |
| **Jaipur** | 1 | 1 | 0 | 1 | 0 | **100%** |
| **Udaipur** | 1 | 1 | 0 | 1 | 0 | **100%** |
| **Chennai** | 1 | 0 | 0 | 0 | 0 | *0%* |
| **Ahmedabad** | 1 | 0 | 0 | 0 | 0 | *0%* |

> **Per-city breakdown:** Top-mentioned Jamshedpur venues include 14 matched menu items with live prices (e.g., Guild 45: *Nashville Tabasco Chicken Neapolitan Pizza* ₹845, *Banjara Chicken Tikka* ₹525; Chai Break: *Arrabiata Pasta* ₹370; Moti Mahal: *Chicken Tikka Biryani* ₹475; All That Bakes: *Tiramisu* ₹359; Aaoka: *Loaded Nachos* ₹379).

---

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, Node 20+
- **Maps & Routing:** `maplibre-gl`, `react-map-gl` (`react-map-gl/maplibre`), OpenFreeMap Liberty tiles, HeiGIT OpenRouteService (`POST /v2/directions/{profile}/geojson`)
- **AI & Geocoding:** `@google/genai` (Gemini free tier) or local Ollama, OSM Photon + Nominatim (`<= 1 req/s`, cached)
- **Swiggy Integration:** `@modelcontextprotocol/sdk` (Streamable HTTP + OAuth 2.1 + PKCE)
- **Validation & Testing:** `zod`, `tsx`, `vitest`, `lucide-react`
- **Zero Google Maps / Places / Routes packages or API calls**

---

## Quick Start (Free Setup — No Credit Card Required)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
```bash
cp .env.example .env.local
```

> **Important:** Restart `npm run dev` after any change to `.env.local`. Never commit `.env.local` to Git.

| Variable | Scope | Default | Purpose / How to get it |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_MAP_STYLE_URL` | Web app (public) | `https://tiles.openfreemap.org/styles/liberty` | Free OpenFreeMap style URL (no key required) |
| `CITY_CENTER_LAT` / `CITY_CENTER_LNG` | Web app & ingest | `22.8046` / `86.2029` | Default map center (Jamshedpur) |
| `ORS_API_KEY` | Web app (server-only) | *(optional)* | Free key from [account.heigit.org](https://account.heigit.org). If omitted, directions gracefully fall back to the Google Maps link |
| `ORS_BASE_URL` | Web app (server-only) | `https://api.heigit.org/openrouteservice` | Current HeiGIT host (replaces deprecated `api.openrouteservice.org`) |
| `ANONYMIZE_MEMBERS` | Web app & ingest | `true` | Displays `Member 1`, `Member 2`, … in reviews |
| `SWIGGY_MODE` | Web app (server-only) | `mock` | `mock` \| `snapshot` \| `live` |
| `DATE_ORDER` | Ingest only | `auto` | `auto` \| `DD/MM` \| `MM/DD` |
| `LLM_PROVIDER` | Ingest only | `gemini` | `gemini` \| `ollama` |
| `GEMINI_API_KEY` | Ingest only | *(required if `gemini`)* | Free key from [Google AI Studio](https://aistudio.google.com) |
| `GEMINI_MODEL` | Ingest only | *(required if `gemini`)* | Choose a current Flash-class model marked **"Free of charge"** at [ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing) (tested with `gemini-3.5-flash-lite`) |
| `OLLAMA_BASE_URL` | Ingest only | `http://localhost:11434` | Local Ollama server |
| `OLLAMA_MODEL` | Ingest only | *(required if `ollama`)* | e.g., `qwen2.5:7b` or `qwen2.5:3b` |
| `NOMINATIM_USER_AGENT` | Ingest only | *(required for ingest)* | Descriptive app name + contact email, e.g. `FEXI-Map/0.1 (you@example.com)` |

### 3. Run the multi-city data pipeline (`npm run ingest`)
1. Save your WhatsApp `.txt` export to `data/raw/whatsapp-chat.txt` (gitignored).
2. Test your configured LLM with a single tiny probe:
   ```bash
   npm run test:llm
   ```
3. Run ingestion (cached & resumable in `data/cache/`):
   ```bash
   npm run ingest
   ```
   Or re-run **offline purely from cache** (zero LLM or geocoding network calls):
   ```powershell
   $env:OFFLINE_CACHE_ONLY="1"; npm run ingest
   ```
4. Outputs written to `data/processed/`:
   - `places.json` & `chat-places.json` — resolved multi-city pins, dishes, and clean anonymised quotes
   - `review-queue.json` — unresolved candidates for manual review
   - `stats.json` — parsed/extracted/resolved counts, city breakdown & cache statistics

### 4. Optional: Local Ollama mode (100% offline LLM)
```env
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:7b
```

### 5. Review unresolved pins (dev only)
```bash
npm run dev
```
Visit [http://localhost:3000/admin/review](http://localhost:3000/admin/review) (automatically `404` in production). Save overrides to `data/manual-locations.json`, then re-run `npm run ingest`.

### 6. Live Swiggy MCP Matching (local only)
Uses the official `@modelcontextprotocol/sdk` over Streamable HTTP against Swiggy Builders Club endpoints ([mcp.swiggy.com/builders/docs](https://mcp.swiggy.com/builders/docs/)):
- **Food MCP:** `https://mcp.swiggy.com/food` (`get_addresses`, `search_restaurants`, `search_menu`, `get_restaurant_menu`)
- **Dineout MCP:** `https://mcp.swiggy.com/dineout` (`search_restaurants_dineout`, `get_restaurant_details`)

Rate-limit & hygiene rules built into [lib/swiggy/mcp.ts](lib/swiggy/mcp.ts): one persistent session per server, sequential connections, concurrency 1, random `1–2s` delay, exponential backoff with jitter on 5xx, honours `Retry-After` on 429 / JSON-RPC `-32000`, 5-failure circuit breaker, disk cache in `data/cache/swiggy/`.

```bash
# 1. Check whether guest coordinate calls work without login
npm run swiggy:match -- --guest-test

# 2. One-time OAuth 2.1 + PKCE browser sign-in (tokens stored in data/private/swiggy-tokens.json, gitignored)
npm run swiggy:match -- --login

# 3. Dry-run call count estimate
npm run swiggy:match

# 4. Run full match + dish prices (or refresh Food daytime availability while reusing Dineout cache)
npm run swiggy:match -- --confirm
npm run swiggy:match -- --include-queue --refresh-food --confirm

# 5. Match newly added Jamshedpur + top 3+-mention multi-city spots without losing existing snapshot entries
npx tsx scripts/swiggy-match-additions.ts
```

> **Can every visitor log into Swiggy directly on the live site?**
> Swiggy officially supports per-user OAuth via [Delegated Auth](https://mcp.swiggy.com/builders/docs/start/enterprise/delegated-auth.md), but HTTPS callback URLs use an **exact-match allowlist** (checked live: `https://fexi-map.vercel.app/api/swiggy/callback` returned `whitelisted: false`). To enable visitor sign-in on production, email **`builders@swiggy.in`** to allowlist the callback URL. Until then, production safely uses `SWIGGY_MODE=snapshot` so no personal OAuth token ever touches Vercel.

> **Terms & Privacy:** Only place names, dish/cuisine terms, and coordinates are ever sent to Swiggy MCP — never chat text, member names, or aliases. Review Swiggy's Data & Compliance terms before sharing a public snapshot URL widely.

---

## Deploying to Vercel

Live URL: **[https://fexi-map.vercel.app](https://fexi-map.vercel.app)**

1. Push your repo (keep it **private**) to GitHub.
2. Import into Vercel (`nextjs` framework preset). [next.config.ts](next.config.ts) sets `outputFileTracingIncludes: { "/*": ["./data/processed/**/*"] }` so the JSON dataset ships cleanly in serverless builds.
3. Configure **only runtime** environment variables:
   - `NEXT_PUBLIC_MAP_STYLE_URL` = `https://tiles.openfreemap.org/styles/liberty`
   - `SWIGGY_MODE` = `snapshot` *(or `mock` for neutral demo mode)*
   - `ANONYMIZE_MEMBERS` = `true`
   - `ORS_BASE_URL` = `https://api.heigit.org/openrouteservice`
   - `CITY_CENTER_LAT` = `22.8046`
   - `CITY_CENTER_LNG` = `86.2029`
   - `ORS_API_KEY` *(optional — add directly in Vercel Dashboard if you want in-app routing)*
4. **Do NOT** add `GEMINI_API_KEY`, `NOMINATIM_USER_AGENT`, or Swiggy OAuth tokens to Vercel.
5. Set Vercel Authentication (SSO Protection) to **Preview deployments only** if you want the production URL publicly shareable.

---

## Project Structure

```text
app/
  page.tsx                    # Server entry loading multi-city places + Swiggy snapshot
  layout.tsx                  # Plus Jakarta Sans, metadata, viewportFit: cover
  api/places/route.ts         # Public places API
  api/route/route.ts          # HeiGIT OpenRouteService proxy (zod, rate limit, cache)
  admin/review/page.tsx       # Dev-only pin review queue (404 in production)
components/
  FexiExplorer.tsx            # City switcher, dish search, filters, coverage panel, mobile sheet
  MapView.tsx                 # MapLibre clusters, selected marker, stacked-pin chooser, route line
  PlaceDetailPanel.tsx        # Swiggy block, IST timestamp, dishes, quotes, actions
  DirectionsPanel.tsx         # Drive/Walk/Cycle routing + Google Maps outbound links
lib/
  cities.ts                   # 45+ Indian city bounding boxes, centers & aliases
  parse.ts                    # Android/iOS WhatsApp parser + DD/MM / MM/DD detection
  privacy.ts                  # Sender aliasing (M1..Mn) + phone/URL redaction
  extract.ts                  # Windowed LLM extraction + dish verification pass
  resolve.ts                  # Manual override + Photon + Nominatim (city-scoped)
  aggregate.ts                # Sentiment, Group Favourite badge, clean review filtering
  search.ts                   # Multi-city filtering & dish-first ranking
  swiggy/                     # mock, snapshot, live MCP client, OAuth PKCE, scoring
scripts/
  ingest.ts                   # Full data pipeline (supports OFFLINE_CACHE_ONLY=1)
  swiggy-match.ts             # Local Swiggy Food & Dineout matcher (--refresh-food)
  swiggy-match-additions.ts   # Incremental matcher for new multi-city additions
  check-bundle.ts             # Verifies zero secrets/Google Maps refs in .next/static
tests/                        # Vitest suite (19 tests: parser, search/links, Swiggy scoring)
docs/screenshots/             # Live production screenshots used in this README
```

---

## Privacy & Security

- **Repository privacy:** Keep the GitHub repo **private**. `.gitignore` excludes `.env`, `.env.local`, `.env.*.local`, `data/raw/`, `data/private/`, and `data/cache/`.
- **Gemini free-tier privacy notice:** Free-tier prompts may be used by Google to improve products. Before any text leaves your machine during `npm run ingest`, senders are replaced with aliases (`M1`, `M2`, …) and phone numbers + URLs are stripped. The mapping lives solely in `data/private/aliases.json` (gitignored).
- **Bundle audit:** Run `npm run build && npm run check:bundle` to verify no secret names (`ORS_API_KEY`, `GEMINI_API_KEY`, `NOMINATIM_USER_AGENT`, `SWIGGY_MCP_TOKEN`) or Google Maps package references appear in `.next/static`.
- **Production isolation:** `/admin/review`, `/api/review`, and `/api/review/expand` all return `404` when `NODE_ENV=production`.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start local development server |
| `npm run ingest` | Parse, alias, extract, verify dishes, geocode & aggregate `data/raw/whatsapp-chat.txt` |
| `npm run test` | Run Vitest unit tests (`3` files, `19/19` passing) |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`) |
| `npm run build` | Production build |
| `npm run check:bundle` | Scan `.next/static` for leaked secrets or Google Maps SDK references |
| `npm run test:llm` | Send a tiny JSON probe to the configured LLM provider |
| `npm run swiggy:match` | Estimate/run local Swiggy Food & Dineout MCP matching |
| `npx tsx scripts/swiggy-match-additions.ts` | Match new Jamshedpur & top `3+`-mention multi-city places |

---

## Attribution

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL)
- Vector tiles © [OpenFreeMap](https://openfreemap.org)
- Geocoding via [Photon](https://photon.komoot.io) and [Nominatim](https://nominatim.org) (≤ 1 req/sec, cached)
- Routing via [openrouteservice / HeiGIT](https://heigit.org)
- Food & Dineout data: text-only `"Powered by Swiggy"` / `"Powered by Dineout"` attribution

The attribution control remains visibly rendered on the map on both desktop and mobile.

---

## Assumptions & Known Limitations

1. **No fabricated data:** Zero placeholder places, dishes, quotes, prices, ratings, coordinates, or direct Swiggy restaurant URLs exist in the codebase.
2. **Search fallback links:** Because Swiggy MCP discovery tools return `imageUrl` only (no restaurant deep-link URLs), `Search on Swiggy` and `Find on Dineout` buttons open honest Swiggy search queries (`https://www.swiggy.com/search?query=...`) rather than invented restaurant URLs.
3. **Gemini model selection:** `GEMINI_MODEL` is never hardcoded; set a current free-tier Flash-class model in `.env.local` (tested with `gemini-3.5-flash-lite`; `thinkingLevel: "low"`, no deprecated `temperature`/`top_p`/`top_k`/`thinkingBudget`).
4. **Nominatim `jsonv2` schema:** Nominatim `format=jsonv2` returns `category` (not `class`), handled in [lib/resolve.ts](lib/resolve.ts) (`item.category ?? item.class`).
5. **Review quality filter:** Per user preference, negative reviews (`sentiment === "neg"`), lukewarm terms (`okayish`, `mid`, `meh`), exclusions (`except ...`), and pure questions (`?`) are omitted from displayed quotes.
6. **Jamshedpur street-level overrides:** Several Jamshedpur venues lacked OSM food POIs, so verified street/building addresses were geocoded into `data/manual-locations.json`; venues on the same road or mall share a pin and use the stacked-pin chooser popover.
7. **Snapshot vs live Swiggy mode:** Production runs `SWIGGY_MODE=snapshot` with exact IST capture timestamps (e.g., `Snapshot: 22 Dec, 1:30 pm IST`). Swiggy MCP enforces `concurrency 1` and ~`90–96` rapid calls per session, so remaining Dineout checks can be topped up incrementally via `scripts/swiggy-match-additions.ts`.
8. **Known minor visual polish items:** On 390px mobile, the expanded top-left attribution control can briefly touch the top-right zoom `+` button; `<title>` and `aria-label` still mention Jamshedpur when browsing other cities; opening `Swiggy coverage` persists across city-chip clicks.
