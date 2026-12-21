# FEXI Map — Jamshedpur Food Explore

A polished, Vercel-deployable Google-Maps-style web app that turns a WhatsApp food-group chat export into an interactive explore map for **Jamshedpur, India** — powered entirely by **free / zero-paid services** (no Google Maps, Places, or Routes packages or credit card required).

Built as a prototype for Swiggy's **Food for Thought 2.0** case competition.

---

## Features

- **Zero-cost map stack**: MapLibre GL (`react-map-gl/maplibre`) with OpenFreeMap Liberty tiles, clustering, category-colored pins scaled by `sqrt(mentions)`, selection halos, and street/name labels at zoom 13+.
- **Dish-first search & filters**: Searching `"biryani"` ranks places by that dish's mention count. Filter by category, area, veg options, Group Favourite, minimum mentions, Swiggy Food/Dineout availability (when connected), and **"Search this area"** viewport sync.
- **Place panel**: Ranked top dishes with FSSAI-style veg/non-veg markers, click-to-highlight dish quotes, sentiment bar, anonymised quoted reviews, OSM metadata (`cuisine`, `openingHours`, `locationSource` only when present), and **"Group favourite"** badge (`>= 3` distinct members AND `>= 70%` positive sentiment).
- **Directions (OpenRouteService)**: Drive (`driving-car`, labelled *"by car or two-wheeler (approx.)"*), Walk (`foot-walking`), and Cycle (`cycling-regular`) with GeoJSON route polyline, turn-by-turn steps, caching, same-origin check, and per-IP rate limiting. Always includes an outbound **Open in Google Maps** link (plus **2-wheeler** mode) and **View street level** panorama link.
- **Swiggy Adapter (`lib/swiggy/`)**: Unified interface supporting `mock` (neutral *"not connected (demo)"* state with MCP explainer modal — zero fabricated availability/URLs), `snapshot` (`data/processed/swiggy-snapshot.json`), and local `live` MCP mode (`scripts/swiggy-snapshot.ts`).
- **Shareable URLs**: `?place=ID&q=...&category=...&veg=1&fav=1` restores selection and filters on load.
- **Pick for me (P1)**: Picks a random recommended spot (biasing toward Group Favourites).
- **Dev-only Review Queue (`/admin/review`, P1)**: Resolves ambiguous pins via candidate selection, map click, Google Maps URL extraction (`@lat,lng`, `!3d!4d`, and server-side expansion of `maps.app.goo.gl`), or ignore/closed. Automatically disabled (`404`) when `NODE_ENV=production`.
- **Responsive UI**: Full-screen map + left sidebar on desktop; bottom sheet on mobile (360px–1440px).

---

## Tech Stack

- Next.js 15 (App Router), TypeScript (strict), Tailwind CSS v4, Node 20+, npm
- `maplibre-gl`, `react-map-gl` (`react-map-gl/maplibre`), `@google/genai`, `zod`, `tsx`, `vitest`, `lucide-react`
- Zero Google Maps / Places / Routes SDKs or API calls

---

## Quick Start (Free Setup — No Credit Card Required)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

> **Important:** Restart the dev server (`npm run dev`) after any change to `.env.local`. Never commit `.env.local` to Git.

| Variable | Scope | Default | How to get it |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_MAP_STYLE_URL` | Web app (public) | `https://tiles.openfreemap.org/styles/liberty` | Free, no key required (OpenFreeMap) |
| `CITY_CENTER_LAT` / `CITY_CENTER_LNG` | Web app & ingest | `22.8046` / `86.2029` | Jamshedpur center |
| `ORS_API_KEY` | Web app (server-only) | *(required for in-app routes)* | Free key from [account.heigit.org](https://account.heigit.org) |
| `ORS_BASE_URL` | Web app (server-only) | `https://api.heigit.org/openrouteservice` | Current HeiGIT host (replaces deprecated `api.openrouteservice.org`) |
| `ANONYMIZE_MEMBERS` | Web app & ingest | `true` | Shows `Member 1`, `Member 2`, … in reviews |
| `SWIGGY_MODE` | Web app (server-only) | `mock` | `mock` \| `snapshot` \| `live` |
| `LLM_PROVIDER` | Ingest only | `gemini` | `gemini` \| `ollama` |
| `GEMINI_API_KEY` | Ingest only | *(required if `gemini`)* | Free key from [Google AI Studio](https://aistudio.google.com) |
| `GEMINI_MODEL` | Ingest only | *(required if `gemini`)* | Pick a current Flash-class model marked **"Free of charge"** at [ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing) (e.g. `gemini-3.5-flash-lite` or `gemini-3.8-flash`) |
| `OLLAMA_BASE_URL` | Ingest only | `http://localhost:11434` | Local Ollama server |
| `OLLAMA_MODEL` | Ingest only | *(required if `ollama`)* | e.g. `llama3.1:8b` or `qwen2.5:7b` |
| `NOMINATIM_USER_AGENT` | Ingest only | *(required for ingest)* | App name + contact email, e.g. `FEXI-Map/0.1 (you@example.com)` |

### 3. Run the data pipeline (`npm run ingest`)
1. Save your WhatsApp export `.txt` to `data/raw/whatsapp-chat.txt` (gitignored).
2. Run:
   ```bash
   npm run ingest
   ```
3. Outputs are written to:
   - `data/processed/places.json` — resolved Jamshedpur pins with dishes & anonymised reviews
   - `data/processed/review-queue.json` — places that need manual confirmation
   - `data/processed/stats.json` — pipeline counts & cache statistics

The pipeline is **resumable and cached** in `data/cache/`. Re-running adds no duplicates and makes zero extra LLM or geocoding calls for already-cached windows/queries.

### 4. Review unresolved pins (dev only)
Start the dev server and open [http://localhost:3000/admin/review](http://localhost:3000/admin/review):
```bash
npm run dev
```
For each queued item you can:
- **(a)** Pick a Nominatim/Photon candidate
- **(b)** Click directly on the map
- **(c)** Paste a Google Maps link (`maps.app.goo.gl` short links are expanded server-side; extracts `!3d!4d` or `@lat,lng`)
- **(d)** Mark the place as **ignored** or **closed**

Overrides are saved to `data/manual-locations.json`. Re-run `npm run ingest` to merge them into `data/processed/places.json`.

### 5. Optional: Local Ollama mode (100% offline LLM)
If you do not want chat messages sent to Gemini's free tier:
```env
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:7b
```

### 6. Swiggy Matching Step (local only, live MCP)
Per Swiggy's Builders Club docs ([mcp.swiggy.com/builders/docs](https://mcp.swiggy.com/builders/docs/)):
- **Food MCP**: `https://mcp.swiggy.com/food` (`search_restaurants`, `search_menu`, `get_restaurant_menu`)
- **Dineout MCP**: `https://mcp.swiggy.com/dineout` (`search_restaurants_dineout`, `get_restaurant_details`)

`scripts/swiggy-match.ts` uses the official `@modelcontextprotocol/sdk` over Streamable HTTP (one persistent session per server, sequential connections, concurrency 1, random 1–2s delay, 5xx exponential backoff, `Retry-After` on 429 / JSON-RPC `-32000`, 5-failure stop, cached in `data/cache/swiggy/`). It refuses to run in production or on Vercel.

```bash
# 1. Test whether guest coordinate calls work without login
npm run swiggy:match -- --guest-test

# 2. If login is required, complete the one-time OAuth 2.1 + PKCE browser sign-in
#    (tokens are stored locally in data/private/swiggy-tokens.json, gitignored, never logged)
npm run swiggy:match -- --login

# 3. Print estimated call count (dry run — zero live calls)
npm run swiggy:match

# 4. Run the match + dish correlation pass (add --discover for "On Swiggy, not yet mentioned" list)
npm run swiggy:match -- --confirm
npm run swiggy:match -- --confirm --discover
```

Outputs:
- `data/processed/swiggy-snapshot.json` — matched Food/Dineout metadata, dish prices (`as of` date), `notOnSwiggy` outcomes, and per-city coverage stats
- `data/processed/swiggy-review.json` — ambiguous mid-score matches with top 3 candidates for review
- `data/processed/swiggy-discovery.json` — optional `--discover` list (never placed on the map as pins unless geocoded through the normal resolve step)

Then set `SWIGGY_MODE=snapshot` in `.env.local` and restart the dev server.

> **Privacy & Compliance:** The matcher sends **only** place names, dish/cuisine terms, and coordinates to Swiggy — never chat text, member names, or aliases. Under Swiggy's Data & Compliance guidance, **review Swiggy's terms and brand guidelines before deploying a snapshot publicly**. Use `"Powered by Swiggy"` / `"Powered by Dineout"` attribution and never construct or invent Swiggy URLs.

---

## Deploying to Vercel

1. Push the repository (keeping it **private**) to GitHub.
2. Import the repo into Vercel.
3. Configure **only runtime** environment variables in Vercel Project Settings:
   - `NEXT_PUBLIC_MAP_STYLE_URL` (`https://tiles.openfreemap.org/styles/liberty`)
   - `ORS_API_KEY` *(optional; if omitted, the app still works and directions show the Google Maps link only)*
   - `ORS_BASE_URL` (`https://api.heigit.org/openrouteservice`)
   - `ANONYMIZE_MEMBERS` (`true`)
   - `SWIGGY_MODE` (`mock` or `snapshot` if `data/processed/swiggy-snapshot.json` is committed)
   - `CITY_CENTER_LAT` (`22.8046`)
   - `CITY_CENTER_LNG` (`86.2029`)
4. **Do NOT** set `GEMINI_API_KEY` or `NOMINATIM_USER_AGENT` on Vercel — the deployed web app never requires them.
5. Make sure `data/processed/places.json` (generated locally by `npm run ingest`) is committed before deploying.

---

## Privacy & Security

- **Keep the repository private** and verify `.gitignore` excludes `.env`, `.env.local`, `.env.*.local`, `data/raw/`, `data/private/`, and `data/cache/`.
- **Gemini free-tier privacy notice**: Free-tier Gemini prompts may be used by Google to improve its products. Before any message leaves your machine during `npm run ingest`, every sender is replaced with a stable alias (`M1`, `M2`, …) and phone numbers + URLs are stripped. The alias map lives solely in `data/private/aliases.json` (gitignored). Use `LLM_PROVIDER=ollama` if you prefer zero cloud LLM calls.
- **No secrets in client bundles**: Run `npm run build && npm run check:bundle` to verify no server secret names (`ORS_API_KEY`, `GEMINI_API_KEY`, `NOMINATIM_USER_AGENT`, `SWIGGY_MCP_TOKEN`) or Google Maps package references exist under `.next/static`.

---

## Attribution

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL)
- Vector tiles © [OpenFreeMap](https://openfreemap.org)
- Geocoding via [Nominatim](https://nominatim.org) (<= 1 req/sec, cached) and [Photon](https://photon.komoot.io)
- Routing via [openrouteservice / HeiGIT](https://heigit.org)

The attribution control remains visibly rendered on the map at all times.

---

## Scripts

- `npm run dev` — Start development server
- `npm run ingest` — Parse, redact, extract, verify dishes, geocode, and aggregate `data/raw/whatsapp-chat.txt`
- `npm run test` — Run Vitest unit tests (Android/iOS parser, redaction, search ranking, Google Maps URL parsing)
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm run build` — Production build
- `npm run check:bundle` — Scan `.next/static` for leaked secrets or Google Maps package references
- `npm run test:llm` — Send one tiny JSON check to the configured LLM provider
- `npm run swiggy:match` — Estimate/run local Swiggy Food & Dineout MCP matching (`--guest-test`, `--login`, `--confirm`, `--discover`)
- `npm run swiggy:snapshot` — Legacy live Swiggy MCP snapshot helper

---

## Assumptions

1. **No fabricated data**: Zero placeholder restaurants, dishes, quotes, prices, ratings, coordinates, or Swiggy URLs exist in the codebase. Until `npm run ingest` completes with valid API keys, the map shows an empty state explaining how to run the pipeline.
2. **Gemini free-tier model selection**: Checked `ai.google.dev/gemini-api/docs/pricing`; Flash-class models (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`) are listed on the free tier. `GEMINI_MODEL` is **never hardcoded** — you set it in `.env.local` so you can switch models immediately if Google updates its free-tier list.
3. **Date auto-detection**: Follows Indian `DD/MM` default. If any first number > 12, selects `DD/MM`; otherwise if any second number > 12 (as in iOS US-locale exports like `[7/15/26, ...]`), selects `MM/DD`.
4. **Multi-city chat filtering**: The attached XLRI group chat includes recommendations for Mumbai, Bangalore, Pune, Goa, Hyderabad, Kolkata, Delhi, Banaras, etc. The extraction prompt explicitly sets `isJamshedpur=true` only for Jamshedpur (JSR) discussions and campus hangouts.
5. **Removed Google Place fields**: Per Section 6 replacement instructions, `googleRating`, `googleRatingCount`, and `googleMapsUri` are omitted from `Place` and the UI. Optional `swiggyRating` (from real Swiggy snapshot/live data only) and OSM metadata (`osm`, `cuisine`, `openingHours`, `locationSource`) are used instead.
6. **Review Queue persistence**: Saving an override on `/admin/review` writes to `data/manual-locations.json` and removes the item from `data/processed/review-queue.json`. Re-run `npm run ingest` to merge the newly pinned place (with full LLM-verified dishes and aggregated sentiment) into `data/processed/places.json`.
7. **Swiggy Live MCP transport**: Uses the documented Streamable HTTP endpoints (`https://mcp.swiggy.com/food`, `https://mcp.swiggy.com/dineout`) and verified tool names with a bearer token supplied via `SWIGGY_MCP_TOKEN`. Because interactive OAuth login requires a user session, live snapshots are captured locally via `npm run swiggy:snapshot`.
8. **Environment validation**: Validated per context (public config, runtime server env, ORS route route-handler, ingest script) so Vercel deployments succeed without `GEMINI_API_KEY`, `NOMINATIM_USER_AGENT`, or even `ORS_API_KEY`.
9. **Local OpenFreeMap font glyphs**: Verified OpenFreeMap Liberty serves `"Noto Sans Regular"` and `"Noto Sans Bold"` via its glyph endpoint.
