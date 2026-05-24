# SafeCity — Real-time City Safety Control Room

SafeCity is a live, multi-user dashboard for reporting, ranking, and routing city-safety incidents in Hyderabad. Citizens report incidents from their phones, dispatchers see them appear on a live map within milliseconds, the closest responder is routed via geo search, and an n8n workflow fans the alerts out to Discord, email, and a Google Sheets log. The whole platform is built around **Valkey 9** as its primary data plane — every feature in the dashboard maps to one or more Valkey commands.

This README describes what the product does, how Valkey powers each feature, and how to run it.

---

## What's in the box

- **React + Vite + Tailwind** dashboard with a Leaflet live map, panic button, AI-free reporting form, audit drawer, and per-IP rate limiting.
- **Node.js + Express + WebSocket** backend that talks to Valkey via the `iovalkey` client.
- **Valkey 9 (`valkey-bundle:9-alpine`)** as the only stateful dependency.
- **n8n workflow** (`safecity-n8n-workflow.json`) that listens on a webhook, deduplicates updates through Valkey, and dispatches to Discord, SMTP and Google Sheets.
- **AWS ElastiCache for Valkey** wiring (`infrastructure/elasticache-config.js`) and a Docker Compose file for local development.

---

## Feature tour

### Live incident dashboard
A grid of panels sit above the map: stats bar (active incidents, suppressed alerts, stream events, users online, nearby cache status), a "Recent issues" feed and a "Nearby incidents" list. Clicking any incident smoothly zooms the map to its coordinates.

### Live map
- Heat overlay built from Valkey-backed severity scores.
- Per-incident divIcons coloured by category (accident, flood, power, road, crowd, other).
- A pulsing 🚨 marker for every active panic alert, with a popup showing the user, the responder dispatched, and the time since the alert.
- An in-map panic button that triggers the same flow as the floating button — both share state, cooldown, and audit history.

### Incident reporting
- Five preset categories plus an **Other** option that lets users type a free-text custom category. The custom value is slugified before being stored, so `tree fallen` becomes `tree-fallen` and groups with similar reports.
- The form posts to `POST /api/incidents`, which generates an embedding, stores the canonical record in Valkey, indexes it for vector search, adds it to the geo index and the severity sorted set, appends a stream entry, and publishes a real-time event.
- The "similar past incidents" panel returns the top three semantically similar reports via vector KNN search.

### Panic dispatch
- The user's device location (or the Hyderabad city centre as a fallback) is sent to `POST /api/panic`.
- The backend uses `GEOSEARCH responders:geo` to find the nearest 3 responders within 5 km, queues them by distance in a sorted set, appends a panic stream entry, publishes the alert on `alerts:panic`, and sets a per-user 30-second cooldown.
- The dashboard renders an animated panic marker, the audit drawer logs the event, and the cooldown chip ticks down in real time.

### Audit trail
- A right-side drawer that lists the most recent 25 stream entries pulled from `stream:incidents` and `stream:panic` via `XREVRANGE`.
- Each row is clickable and zooms the map to the related incident (when location data is present).

### Live presence and rate limiting
- Connected dashboard tabs are tracked in a Valkey set with sentinel TTLs so the count is self-healing.
- Reports are capped at 5/minute per IP, panic at 3/minute per IP, both via a sliding-window sorted set in Valkey.

### Geolocation
- The reporting form, the floating panic button, and the in-map panic button all consume one shared geolocation hook. It tracks browser permission state, watches position with `navigator.geolocation.watchPosition`, falls back to the Hyderabad city centre, and surfaces a "Use my location" CTA whenever permission isn't granted.

### LAN sharing
- The Vite dev server binds to all interfaces and proxies `/api`, `/health`, and `/ws` to the backend. Anyone on the same network can open `http://<your-lan-ip>:5173` and see the live dashboard.

---

## How Valkey is used

Every Valkey feature in SafeCity earns its place. Here's the map from feature to Valkey primitive.

### 1. Geospatial indexing — `GEOADD` / `GEOSEARCH`
- **Keys:** `incidents:geo`, `responders:geo`.
- **Why:** "Nearby incidents within 5 km" and "find the closest responder" are both single round-trip queries. The geo type is internally a sorted set whose score is a 52-bit geohash, so range queries are O(log N).
- **Path:** `backend/src/valkey/geo.js`.

### 2. Vector search — `FT.CREATE` / `FT.SEARCH KNN`
- **Index:** `idx:incidents` over hash keys with prefix `incident:`. Schema includes `description TEXT`, `category TAG`, numeric SORTABLE fields, and a 1536-dim `vector_blob` HNSW index with cosine distance.
- **Why:** Finding semantically similar past incidents lets the reporting form warn citizens that an incident may already be on file. We can answer top-K nearest-neighbour queries in milliseconds without an external vector database.
- **Path:** `backend/src/valkey/search.js`.

### 3. Pub/Sub — `PUBLISH` / `SUBSCRIBE`
- **Channels:** `alerts:global`, `alerts:zone:<geohash5>`, `alerts:panic`.
- **Why:** Real-time fan-out to every connected dashboard tab. A separate Valkey connection bridges pub/sub messages into the WebSocket layer (pub/sub puts a connection into a special mode where it can't run other commands, so it gets its own client).
- **Path:** `backend/src/services/pubsub.js`.

### 4. Streams — `XADD` / `XREADGROUP` / `XLEN` / `XREVRANGE`
- **Streams:** `stream:incidents`, `stream:panic`.
- **Consumer group:** `workers`.
- **Why:** Streams give us a replayable audit trail that pub/sub doesn't have. The worker loop blocks on `XREADGROUP ... BLOCK 5000`, processes entries, and acknowledges with `XACK`. The audit drawer queries `XREVRANGE` for the most recent 25 events. The "stream events" stat is `XLEN`.
- **Path:** `backend/src/valkey/streams.js`.

### 5. Sorted sets — severity leaderboard
- **Key:** `incidents:severity` with score = `severity / max(ageMinutes, 0.1)`.
- **Why:** A recency-weighted score means the leaderboard naturally decays toward newer incidents without needing a cron job. `ZREVRANGE incidents:severity 0 N WITHSCORES` powers the heatmap and the dashboard's critical feed.
- **Path:** `backend/src/valkey/sorted-sets.js`.

### 6. Sorted sets — sliding-window rate limiting
- **Keys:** `rate:incidents:<ip>`, `rate:panic:<ip>`.
- **Why:** True sliding-window limiter via timestamps as scores. Every request runs a 4-command pipeline: `ZREMRANGEBYSCORE` (drop expired hits), `ZADD` (record this hit), `ZCARD` (count), `EXPIRE` (so the bucket doesn't leak forever). One round trip.
- **Path:** `backend/src/middleware/rateLimiter.js`.

### 7. Bloom filter — duplicate alert suppression
- **Key:** `notified:users` (`BF.RESERVE 0.001 100000`).
- **Why:** Answers "have we already pushed this user about this cluster?" with a fixed ~12 KB of memory and 0.1% false-positive rate, regardless of how many recipients we track. The "alerts suppressed" stat tracks the dedup count.
- **Path:** `backend/src/valkey/bloom.js`.

### 8. Hash field expiration — per-user panic cooldown
- **Key:** `user:<userId>` with field `panicCooldown`.
- **Why:** `HEXPIRE user:<userId> 30 FIELDS 1 panicCooldown` — Valkey 9's per-field TTL — lets the cooldown live in the same hash as `lastAlert` and `sessionToken` without forcing the whole hash to expire together. Subsequent panic attempts read the field with `HGET` and return 429 if it's set.
- **Path:** `backend/src/services/user-state.js`.

### 9. Whole-key TTLs — incident auto-expiry and nearby cache
- **Keys:** `incident:<id>` (24h), `cache:nearby:<lat>:<lng>` (10s).
- **Why:** Incidents auto-evict 24 hours after creation without a cron. The nearby cache means dozens of dashboard tabs hitting `/api/incidents/nearby` simultaneously coalesce into one Valkey GEOSEARCH every 10 seconds. The dashboard's "nearby cache" stat shows whether the last hit was `⚡ Cached` or `🔄 Fresh`.

### 10. Sets + TTL sentinels — WebSocket presence
- **Keys:** `presence:active` (set), `presence:active:<sessionToken>` (sentinel keys with 60s TTL).
- **Why:** Every connected tab heartbeats by refreshing the sentinel TTL. A periodic sweep removes stale tokens from the set. The "users live" stat is `SCARD presence:active`. If the server crashes the sentinels die naturally and the count zeroes out.
- **Path:** `backend/src/services/presence.js`.

### 11. Hashes — canonical incident record
- **Key:** `incident:<id>` storing `id`, `description`, `category`, `lat`, `lng`, `timestamp`, `severity`, `vector` (JSON), `vector_blob` (Float32 binary), `source`.
- **Why:** One denormalised hash means a single `HGETALL` returns a complete incident. The same hash powers the geo index, vector index, severity leaderboard, and audit panel.

### 12. Pipelining
- Used by the rate limiter and responder queue dispatcher to batch related commands into one TCP write.

---

## Architecture

```
                 ┌──────────────────────────────────────┐
                 │                Valkey                │
                 │                                      │
                 │  incidents:geo   incidents:severity  │
                 │  responders:geo  notified:users      │
                 │  stream:*        idx:incidents       │
                 │  rate:*          presence:active     │
                 │  user:<id>       cache:nearby:*      │
                 └──────────────────────────────────────┘
                       ▲              ▲              ▲
   commands+pipelines  │              │ pub/sub      │ stream consumer
                       │              │              │
        ┌──────────────────────────────────────────────────────┐
        │                   Express + WebSocket                │
        │  POST /api/incidents      POST /api/panic            │
        │  GET  /api/incidents/*    GET  /api/stats            │
        │  GET  /api/heatmap        GET  /api/events           │
        │  WS   /ws (pub/sub bridge)                           │
        └──────────────────────────────────────────────────────┘
                       ▲                       ▲
                  HTTP │                       │ WS
                       │                       │
        ┌──────────────────────────────────────────────────────┐
        │              React + Vite + Tailwind                 │
        │  Map · Stats · Recent · Nearby · Audit · Panic       │
        └──────────────────────────────────────────────────────┘
                       │
                       │ webhook
                       ▼
                 ┌──────────────────────────────────────┐
                 │            n8n workflow               │
                 │  Valkey dedupe + counters + LPUSH    │
                 │  Discord · SMTP · Google Sheets      │
                 └──────────────────────────────────────┘
```

---

## Repository layout

```
.
├── backend/                         Node.js + Express + WebSocket API
│   └── src/
│       ├── index.js                 Express bootstrap, CORS, health, routes mount
│       ├── routes/                  /api/incidents, /api/panic, /api/responders, /api/stats
│       ├── services/                Domain services (incidents, panic, presence, demo, ...)
│       ├── middleware/rateLimiter.js Sliding window via Valkey sorted sets
│       └── valkey/                  Low-level Valkey wrappers per feature
│           ├── client.js            iovalkey connection + pub/sub clone
│           ├── geo.js               GEOADD / GEOSEARCH
│           ├── search.js            FT.CREATE / FT.SEARCH KNN
│           ├── streams.js           XADD / XREADGROUP / XREVRANGE
│           ├── sorted-sets.js       ZADD severity leaderboard
│           └── bloom.js             BF.RESERVE / BF.ADD / BF.EXISTS
├── frontend/                        React + Vite + Tailwind + Leaflet dashboard
│   ├── vite.config.js               Dev proxy that fans /api and /ws to the backend
│   └── src/
│       ├── App.jsx                  Top-level state, layout, WebSocket plumbing
│       ├── components/              Map, ReportPanel, FloatingPanicButton, EventLog, ...
│       ├── hooks/                   useValkey (HTTP), useWebSocket, useGeolocation
│       └── utils/severity.js        Shared severity color scheme
├── infrastructure/
│   ├── elasticache-config.js        AWS ElastiCache for Valkey reference config
│   └── setup.sh                     AWS CLI helper
├── docker-compose.yml               valkey-bundle:9-alpine + backend + frontend
├── safecity-n8n-workflow.json       n8n workflow (Valkey dedupe + per-type dispatch)
├── .env.example                     Required env vars
└── README.md                        This file
```

---

## Running locally

You can run everything either with Docker Compose or natively.

### Option A — Docker Compose

```bash
docker compose up --build
```

This brings up:
- `safecity-valkey` exposing port 6379 with AOF persistence.
- `safecity-backend` on port 3000 connected to `redis://valkey:6379`.
- `safecity-frontend` on port 5173 talking to the backend via the Vite proxy.

Open `http://localhost:5173`.

### Option B — Native

In one terminal:
```bash
docker run --rm -p 6379:6379 valkey/valkey:8.1
```

In another:
```bash
cd backend
npm install
npm run dev
```

In a third:
```bash
cd frontend
npm install
npm run dev
```

Then open `http://localhost:5173`.

### Sharing across your LAN

The Vite dev server already binds to all interfaces and proxies backend traffic. Open Windows Firewall and allow inbound TCP 5173, then teammates on the same network can browse to `http://<your-lan-ip>:5173`. Vite prints the exact URL when it starts.

> Browsers refuse `navigator.geolocation` on plain HTTP for non-localhost origins, so teammates will see the "Permission denied" fallback unless you serve over HTTPS. The dashboard still works — it just defaults to the Hyderabad city centre as the location origin.

---

## Environment variables

See `.env.example`. The relevant ones for local development:

| Variable | Purpose |
| --- | --- |
| `VALKEY_URL` | Connection string. `redis://...` for plain TCP, `rediss://...` for TLS. |
| `OPENAI_API_KEY` | Optional. If set, incident embeddings come from `text-embedding-3-small`. Otherwise a deterministic hash-based fallback is used. |
| `PORT` | Backend port (defaults to 3000). |
| `FRONTEND_URL` | Optional override for the CORS allowlist. |
| `AWS_REGION` | Used by the ElastiCache scripts. |
| `VITE_API_URL` | Optional override for the frontend's API base. Without it the frontend uses `window.location.origin` and goes through the Vite proxy. |

---

## n8n workflow

Import `safecity-n8n-workflow.json` into your n8n instance, point its Redis credential at your Valkey host, and replace the Discord webhook, SMTP credential, and Google Sheets ID placeholders. The workflow:

1. Receives any update at `POST /webhook/safecity-update`.
2. Normalises the payload and reads `n8n:dedupe:<type>:<id>` from Valkey.
3. If the dedupe key exists, returns 200 immediately.
4. Otherwise writes the dedupe key with a 5-minute TTL, increments per-type and total counters, and `LPUSH`es the event onto `n8n:recent:events`.
5. Routes the update by `type` to Discord (panic), SMTP (severity), or Google Sheets (incident report). Anything unrecognised lands in a "cached only" branch.

The workflow is deliberately AI-free — it's a deterministic dispatcher driven entirely by Valkey caching.

---

## Google Sheets columns

If you wire up the Google Sheets dispatcher, create a sheet named **Incidents** with these column headers in row 1:

```
Timestamp | Type | Description | Latitude | Longitude | Severity | User | Similar Incidents Found | Status
```

---

## Tech stack

- **Database / cache:** Valkey 9 (`valkey-bundle:9-alpine`) with the search and bloom modules.
- **Client:** `iovalkey` (Valkey-native fork of ioredis).
- **Backend:** Node.js, Express 4, `ws` 8.
- **Frontend:** React 18, Vite 5, Tailwind 3, Leaflet 1.9 with `leaflet.heat`.
- **Workflow:** n8n core (Redis, IF, Switch, Code, HTTP Request, Email, Google Sheets, RespondToWebhook nodes).
- **Infrastructure:** Docker Compose for local; AWS ElastiCache for Valkey for production.

---

## License

MIT. Use, modify, and ship freely.
