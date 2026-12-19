# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Start dev server at localhost:3000
npm run build    # Build for production (also type-checks)
npm run lint     # Run ESLint

# Rebuild daily_summary from raw metrics. Reuses getDailyStats(), so results match the
# dashboard exactly. Never deletes anything. Skips days that already have a summary
# unless --force is passed.
npm run backfill -- --from=2026-03-17 --to=2026-09-23 --dry-run
npm run backfill -- --from=2026-03-17 --to=2026-09-23

# Delete raw metrics for days that are already summarized. Dry run by default;
# --confirm actually deletes. Deliberately manual — never wire this to a schedule.
npm run prune-metrics -- --from=2026-03-17 --to=2026-09-23
npm run prune-metrics -- --from=2026-03-17 --to=2026-09-23 --confirm
```

Ad-hoc SQL against the linked project (uses the Management API, no DB password needed):

```bash
supabase db query --linked -o json "select count(*) from daily_summary"
```

No test suite exists. Use `/test-db` route in browser to verify Supabase connectivity and inspect recent raw records.

---

## Project Overview

**Fña Tracker** is a personal life dashboard. It aggregates screen time from multiple devices (PCs, phone, e-reader, smartband) and displays real-time stats in a dark-themed dashboard. The user lives in **Santiago, Chile** — all times must be handled in `America/Santiago` timezone (CLST, UTC-3 or UTC-4 depending on daylight saving). The entire UI is in **Spanish**.

The app is deployed on **Vercel** and connected to a **Supabase** backend.

---

## Architecture: The Two-Layer Data Strategy

This is the most critical architectural concept. There are **two completely separate data sources** depending on which view you're rendering:

### Layer 1 — Live Dashboard (`/`)
- Reads directly from the raw **`metrics`** table for today
- For **past dates** via `?date=`, `getDailyStats()` fetches raw metrics first. If raw metrics exist, processes them fully (chart + logs visible). If no raw metrics, falls back to `daily_summary` via `buildStatsFromSummary()` (aggregate totals only — chart and event log will be empty).
- `src/lib/data-processor.ts` processes all raw rows in-memory on each request
- The page has `export const dynamic = 'force-dynamic'` — no caching ever
- A client component `RealtimeRefresher` calls `router.refresh()` every **30 seconds** to poll for new data

### Layer 2 — History (`/history`)
- Reads exclusively from the pre-aggregated **`daily_summary`** table
- `src/lib/history-processor.ts` queries this table; all periods (weekly/monthly/yearly) use it
- **Raw `metrics` are retained by default.** `daily_summary` stores `activity_timeline` (24 hourly buckets) and `recent_events` (up to 100 events) so charts and logs work without them, but deletion is now opt-in (`deleteRaw: true`, or the `prune-metrics` script) rather than automatic — see the warning in the Edge Function section
- The `/history` page **triggers summarization on every load** by calling the Edge Function directly (`triggerSummarize()`), in batches of 5 days — ensures yesterday is always summarized before displaying history
- A Supabase Edge Function (`supabase/functions/summarize-daily/`) also runs nightly via `pg_cron` (see `supabase/migrations/20260924000001_setup_cron.sql`) to aggregate pending days into `daily_summary`, then rolls up into `weekly_summary`, `monthly_summary`, `yearly_summary`. The secret comes from Supabase Vault. Check health with `select * from cron.job_run_details order by start_time desc limit 5;`

### Data Flow

```
Devices
  └──→ metrics (raw) ──→ [live dashboard: today only]
             │                └──→ [getDailyStats for past dates: tries daily_summary first]
             │
             └──→ [summarize-daily Edge Fn: /history load + nightly pg_cron, batched]
                        │
                        ├──→ daily_summary  ──→ [ALL history views: weekly/monthly/yearly]
                        ├──→ weekly_summary ──→ [rolled up, but NOT queried by history-processor]
                        ├──→ monthly_summary  (same — rolled up but not currently read)
                        └──→ yearly_summary   (same — rolled up but not currently read)
                  (raw metrics KEPT by default; pruning is a separate manual step)
```

---

## Routes & Pages

| Route | File | Type | Description |
|---|---|---|---|
| `/` | `src/app/page.tsx` | Server | Main dashboard. Accepts `?date=yyyy-MM-dd` for historical day view |
| `/history` | `src/app/history/page.tsx` | Server | History view. Accepts `?period=weekly\|monthly\|yearly&date=yyyy-MM-dd` |
| `/test-db` | `src/app/test-db/page.tsx` | Server | Debug page: shows env var status + last 5 raw metrics records |
| `/admin` | `src/app/admin/page.tsx` | Server | Assign networks to locations. Password-gated (`ADMIN_SECRET`, same as `/diet`) — the whole page, not just editing. Not linked from anywhere; reached by URL |
| `/juntas` | `src/app/juntas/page.tsx` | Server | **Public.** Friends mark when they are free and organise board game / pool meetups. See "Juntas" below |
| `/api/juntas/*` | `src/app/api/juntas/` | API | **Public.** Reads are open; each write checks the person's `x-juntas-token` (or the admin cookie for deletes) |
| `/login` | `src/app/login/page.tsx` | Server | Password form. Reachable without a session; honours `?next=` (internal paths only) |
| `/api/track/wearable` | `src/app/api/track/wearable/route.ts` | API | POST endpoint for Xiaomi Band data ingestion |
| `/api/summarize` | `src/app/api/summarize/route.ts` | API | POST endpoint that triggers the `summarize-daily` Edge Function. Called internally by the history page. |

All pages use `export const dynamic = 'force-dynamic'`.

**Everything is private except `/juntas`.** `src/middleware.ts` requires the `admin_token` cookie
(`ADMIN_SECRET`) on every page and every API route, GET included: pages redirect to
`/login`, APIs answer 401. The only exemptions are `/juntas`, `/api/juntas/*`, `/login`, `/api/auth/*`, static assets,
and the machine routes (`/api/track/*`, `/api/summarize`, `/api/mcp`), which authenticate
themselves with their own secret or bearer token. The per-page `isOwner` checks in `/admin`,
`/gastos` and `/diet` predate this and are now defence in depth.

---

## Component Architecture

The app follows a **Server Component + Client Island** pattern:

- **Server Components** fetch data from Supabase on the server and pass it as props
- **Client Components** handle interactivity (charts, filters, navigation, auto-refresh)

### Dashboard Components (`src/components/dashboard/`)

| Component | Type | Role |
|---|---|---|
| `DashboardContent` | Server | Fetches `getDailyStats()` + `getWeeklyStats()` in parallel; renders the full dashboard grid |
| `DashboardSkeleton` | Server | Staggered skeleton with CSS `fadeIn` animation delays (0ms, 150ms, 300ms, 450ms) |
| `KpiCard` | Server | Metric card; `isLongText` prop disables truncation for Books/Games subtext |
| `ActivityChart` | Client | Recharts `AreaChart` — PC (blue) vs Mobile (green) minutes per hour. Uses `mounted` state to avoid SSR hydration mismatch |
| `AppsList` | Client | Scrollable list with progress bars. PC mode has 3 tabs: All / Lenovo Yoga 7 Slim / PC Escritorio |
| `LocationCard` | Client | Recharts `PieChart` donut (Office/Home/Outside). Shows PC battery + WiFi and mobile WiFi status. Applies a ratio adjustment to align raw minutes with deduplicated screen time |
| `RecentActivity` | Client | Timeline log (max 20 events). Filterable by All / PC / Mobile |
| `WeeklyGrid` | Client | 7-day grid showing hours + primary device icon (Monitor/Smartphone/Scale) |
| `DateNavigator` | Client | Prev/next day buttons + "Hoy" button. Future dates are disabled |
| `SantiagoClock` | Client | Live clock in `America/Santiago` timezone, updates every second |
| `RealtimeRefresher` | Client | Invisible component; calls `router.refresh()` every 30s |
| `FadeIn` | Client | Wraps content in a fade+slide-up entrance animation (10ms delay then CSS transition) |

### History Components (`src/components/history/`)

| Component | Type | Role |
|---|---|---|
| `HistoryView` | Client | Full history UI: period selector, date navigator, area chart, aggregated top lists, item grid |
| `HistoryButton` | Client | "Ver Historial" button in dashboard header using `useTransition` for pending state |

---

## Data Processing (`src/lib/data-processor.ts`)

Exports three functions:
- `getDailyStats(dateStr?)` — core stats for one day
- `getWeeklyStats()` — 7-day grid data (past days from `daily_summary`, today from live)
- `getReadingStreak(todayHasReading)` — counts consecutive days with reading from `daily_summary`; called in `DashboardContent` to show "Racha: N días seguidos" badge on the reading KPI

`getDailyStats(dateStr?)` logic:

1. For **past dates**: queries `daily_summary` first → if found, returns via `buildStatsFromSummary()` (reconstructs `DashboardStats` from the summary row; note: per-device app breakdown and recent events are unavailable in this path)
2. For **today** (or no summary found): converts `dateStr` to Santiago-local day boundaries, queries `metrics` table in a **single fetch** for all device IDs, then filters in-memory
3. Processes each device type separately, then merges for unified stats

### PC Processing
- Handles two metric formats:
  - `usage_summary_1min` — has a `metadata.breakdown` object `{appName: seconds}` for that minute
  - Other types — single `process_name` + `value` (minutes) per row; sequential rows are grouped into app sessions
- Maps `device_id = 'windows-pc'` → display name `'Lenovo Yoga 7 Slim'`
- Tracks `lastPcStatus` from `metadata.battery_level`, `metadata.wifi_ssid`, `metadata.is_charging`

### Mobile Processing
- Duration calculated as difference between consecutive events' `screen_time_today` field (preferred) or timestamp difference as fallback
- Last event of the day uses `isToday ? elapsed since last ping : 30s default`
- Groups events into per-minute buckets (`mobileLogBuffer`) for the activity log

### Reading (Moon+ Reader)
- Separate `device_id = 'moon-reader'` records contain `metadata.book_title` and `value` (percentage)
- Cross-referenced with mobile Moon+ app events within a ±20-minute window to calculate actual reading time per book
- Fallback: if no book found in current day's reading data, queries the last `moon-reader` record before today
- `cleanBookTitle()` normalizes filenames (strips extensions, replaces `-_` with spaces). Special case: any title containing `"shadow-slave"` or `"shadow slave"` → `"Shadow Slave"`

### Deduplication (`screenTimeMinutes`)
- Both PC and mobile events push `{start, end}` intervals into `allIntervals[]`
- After processing, intervals are sorted and merged (overlapping intervals combined)
- `exactDedupMs` = sum of merged intervals = true deduplicated screen time
- `simultaneousMinutes` = (totalPcMs + totalMobileMs) − exactDedupMs

### Location Detection

Assignments live in the **`network_locations`** table and are edited at `/admin` — they
are no longer hardcoded. Read through `getNetworkMap()` / `resolveNetwork()` in
`src/lib/network-locations.ts`, with a mirrored copy in the Edge Function (Deno cannot
import from `src/lib`).

Two identifier kinds, because devices report differently:

| kind | Who sends it | Why |
|---|---|---|
| `ssid` | Zenbook, phone | `metadata.wifi_ssid` |
| `gateway_mac` | MacBook | macOS 14.4+ hides the SSID from unprivileged processes |

**Gateway MAC wins over SSID.** The Mac sends both — a MAC it read directly and an SSID
its local `NETWORK_MAP` translated — and the MAC is the raw fact. That makes the Mac's
`.env.local` mapping redundant: assignments can be managed entirely from `/admin`.

There are only **four** categories (`office`, `home`, `outside`, `university`) because
`daily_summary` has one column each; a fifth needs a migration plus rollup and chart
changes. `label` is free text, so two networks can both be `home` under different names.

An unassigned network resolves to `outside`. One device rule survives in code: the
retired `PC Escritorio` had no wifi adapter, so an unmatched network there means `home`.

> **Changing an assignment does not rewrite history.** `daily_summary` stores minutes per
> category, not the network that produced them, so past days keep their split. It affects
> days still holding raw metrics, and everything computed from then on. Raw metrics are
> intact since February, so a recalculation is possible if ever wanted.

### Game Detection
Hardcoded in `data-processor.ts`:
- `process_name === 'League of Legends'` → game
- `process_name === 'Endfield'` → display as `'Arknights: Endfield'`

### Filtered Apps (never shown in stats)
```
'Lanzador del sistema', 'Pantalla Apagada', 'Reloj', 'Clock', 'Barra lateral inteligente'
```

### `minuteSlots` — Hourly Activity Timeline
Each minute of the day gets a "level": PC Escritorio=3, Laptop=2, Mobile=1. This powers the hourly activity chart (PC minutes per hour vs mobile minutes per hour).

---

## History Processing (`src/lib/history-processor.ts`)

`getHistoryData(period, dateStr?)` queries only `daily_summary` for all periods:
- `weekly` / `monthly` → queries `daily_summary` for the date range of that week/month
- `yearly` → calls `getYearlyFromDailySummary()`, which queries **all of `daily_summary` for the year** and groups rows by week (Monday) in-memory. **Does NOT use `weekly_summary`.**

Returns a `HistoryPayload` with individual `items[]` and `totals` (aggregated across the period). The `topApps`, `topGames`, `topBooks` in totals merge the JSONB summary columns from all rows (top 10 apps, top 5 games/books).

Navigation uses `requestDate` (anchor date) passed through `?date=` query param. Period switching clears the date param.

---

## Database Schema (Supabase)

### Raw Data
```sql
metrics
  id, created_at (UTC), device_id, metric_type, value, metadata (JSONB)
```

### Summary Tables (Screen Time)
```sql
daily_summary
  date (UNIQUE), pc_total_minutes, mobile_total_minutes, reading_minutes, gaming_minutes,
  screentime_minutes (deduplicated), simultaneous_minutes,
  office_minutes, home_minutes, outside_minutes,
  pc_app_summary (JSONB), mobile_app_summary (JSONB), games_summary (JSONB), books_summary (JSONB),
  location_breakdown (JSONB)

weekly_summary   → week_start_date (Monday), total_* columns, app/game/book JSONB summaries
monthly_summary  → month_start_date
yearly_summary   → year (INT)
```

### Health Tables (not yet integrated into dashboard UI)
```sql
health_daily_metrics  → date (UNIQUE), steps, calories, heart_rate_timeline (JSONB), stress_timeline (JSONB)
health_workouts       → activity_type, start/end_time, heart_rate_series (JSONB), route_path (JSONB)
health_sleep_sessions → date, duration_minutes, sleep phases (minutes_deep/light/rem/awake), sleep_stages_timeline (JSONB)
```
Health tables use RLS: anon INSERT allowed (for MacroDroid), SELECT requires authenticated role.

---

## Device IDs

| `device_id` | Display Name | Data Source | Status |
|---|---|---|---|
| `Zenbook` | Zenbook | `scripts/track-activity.mjs` (Windows, native Node) | **active** |
| `oppo-5-lite` | Oppo 5 Lite / Teléfono | Android app (MacroDroid/Tasker) | active |
| `moon-reader` | Cloud (reading) | Moon+ Reader sync | active |
| `windows-pc` | Lenovo Yoga 7 Slim | Legacy id, older metric format | retired |
| `Lenovo Yoga 7 Slim` | Lenovo Yoga 7 Slim | Same laptop, newer format | retired (sold, May 2026) |
| `PC Escritorio` | PC Escritorio | Desktop PC screen activity | retired (sold, May 2026) |
| `xiaomi-band` | Xiaomi Band | Via `/api/track/wearable` POST | no data recorded |

Retired ids stay in `PC_DEVICE_IDS` so historical days still resolve. **No PC data exists
between 2026-05-20 and the day the Zenbook starts reporting** — both machines were sold,
so those days are mobile-only in the data, not broken.

Adding a machine means editing `PC_DEVICE_IDS` in `src/lib/data-processor.ts` **and** the
mirrored list in the Edge Function. Everything downstream (tabs in `AppsList`, per-device
breakdowns) is derived from whichever devices actually reported, so nothing else changes.

### PC tracker

`scripts/track-activity.mjs` runs Node natively on Windows (no WSL) and writes one
`usage_summary_1min` row per active minute:

```
metadata: { breakdown: {processName: seconds}, wifi_ssid, battery_level, is_charging, timestamp }
```

A single long-lived `powershell.exe` does per-second sampling and prints one JSON line per
minute — spawning it 60 times a minute would recompile the Win32 interop every time.
Set `DEVICE_ID` to override the device name; it defaults to `Zenbook`.

**A second counts when the session is active, which means either recent input (<3 min) or
audio playing.** Input alone was the original rule and it silently dropped films and long
videos: `GetLastInputInfo` only sees keyboard and mouse, so a two-hour movie registered
its first three minutes and nothing else.

The Mac's rule — count while the display is on — does not transfer, because this machine's
power plan never sleeps the display (`VIDEOIDLE = 0` on both AC and battery), so it would
count all night. Audio is the available substitute: `IAudioMeterInformation.GetPeakValue`
on the default output device keeps reporting peaks while anything plays. Measured silence
reads 0 and real playback 0.0003–0.05, so `AUDIO_PEAK_THRESHOLD` sits at 0.0001.

Audio alone would run forever if music is left playing, and there is no display-off signal
to stop it, so `AUDIO_MAX_IDLE_MS` caps that branch at 4 hours — longer than any film,
short enough to bound an unattended machine. The meter is rebuilt (at most every 30s) when
it returns -1, which happens when the default output device changes.

> Consequence: the Zenbook and the MacBook measure differently. The Mac counts whenever
> the display is on, the Zenbook needs input or audio. Silent reading on the Mac counts;
> on the Zenbook it stops after 3 minutes.

On macOS (`device_id = 'MacBook'`) the sampler is `scripts/mac-sampler.swift`, run as a
LaunchAgent by `scripts/install-mac-tracker.sh`. It has **no idle cutoff**: a second
counts whenever the display is on and the session unlocked, so a video watched without
touching anything is counted in full. Walking away without locking overcounts until the
display sleeps (10 min on the MacBook, which locks immediately on display sleep).
`scripts/start-tracker.vbs` launches it hidden at login via `shell:startup`.

---

## Edge Function: `summarize-daily`

Located at `supabase/functions/summarize-daily/index.ts`. This is a **Deno** runtime function (not Node.js). It:

1. Authenticates via `X-Secret` header **or** `Authorization: Bearer <SUMMARIZER_SECRET>` (both accepted)
2. Processes every pending day using a self-contained copy of the data processing logic (intentionally duplicated — cannot import from Next.js `src/lib/`)
3. Upserts into `daily_summary`
4. Deletes the raw `metrics` for that day **only when the request body sets `deleteRaw: true`** — this is permanent
5. Rolls up `daily_summary` into `weekly_summary`, `monthly_summary`, `yearly_summary`

Request body (all optional): `{ "maxDays": 15, "deleteRaw": false }`. It processes at most
`maxDays` pending days per invocation and returns `{ processed, remaining, done }`, so a
backlog is drained by calling it until `done` is `true`. Each day commits independently,
so re-invoking resumes exactly where the previous call stopped.

Required Supabase env vars for the function: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUMMARIZER_SECRET`.

**Deploying** requires pointing at the import map explicitly, or the bundler fails on
`date-fns-tz` with "Relative import path not prefixed with /":

```bash
supabase functions deploy summarize-daily --import-map supabase/functions/deno.json
```

> **Warning:** If you modify data processing logic in `src/lib/data-processor.ts`, you must mirror those changes in the Edge Function or historical data will be calculated differently.

> **Warning:** Adding a field to the `daily_summary` upsert without a matching migration
> breaks summarization completely and silently. This is exactly what happened on
> 2026-03-17: the function started writing `university_minutes`, the column did not
> exist, every upsert threw, and 191 days went unsummarized before anyone noticed.

---

## Wearable API (`/api/track/wearable`)

Simple POST endpoint for the Xiaomi Band. Validates `secret === 'fna-tracker-upload-key'` (hardcoded). Accepts `{type, value, data, secret}` and inserts into `metrics` with `device_id = 'xiaomi-band'`.

---

## Diet system & MCP server

Tables: `food_items` (53 rows, per-100g macros plus a reference serving), `diet_log`
(one row per food eaten), `meal_combos` + `combo_items` (saved meals), `diet_goals`
(single row, id=1), `health_weight_log`. The `/diet` page and `/api/diet/*` routes drive
the UI; `recipes`/`recipe_ingredients` were dropped in `20260925000000` — never used.

Three fields exist specifically to keep the data honest:

- **`diet_log.status`** — `planned` vs `confirmed`. Logging an intended day and then
  eating something else is the mistake this whole system exists to catch, so totals and
  `progress` count only confirmed rows.
- **`food_items.source`** — `label` / `web` / `estimated`, with `verified_at`. NULL means
  unknown, which is what the pre-existing items are.
- **`diet_goals.tdee_calories`** plus height, birth year, sex and activity factor, so
  `recalculate_tdee` can redo Mifflin-St Jeor as weight drops instead of leaving a figure
  that was only true the day it was computed. The factor is **1.2 (sedentary) on purpose**
  since 2026-10-02: logged workouts are added on top, and 1.3 would count them twice.

`meal_combos.servings` divides a batch-cooked recipe: logging one portion of a 4-serving
meal prep scales every ingredient by ¼.

### `/api/mcp`

Streamable HTTP MCP server (`mcp-handler` v2), so Claude Desktop, Claude Code and — if
`static_headers` is enabled on the account — mobile can all log meals by chat. Fourteen
tools: `search_foods`, `log_food`, `list_combos`, `log_combo`, `create_food`,
`day_summary`, `confirm_day`, `delete_entry`, `progress`, `log_weight`,
`recalculate_tdee`, `log_workout`, `list_workouts`, `delete_workout`.

All logic lives in `src/lib/diet-service.ts`; the route is a thin wrapper, so replacing
bearer auth with OAuth touches one function. **Tools never accept macro values for an
existing food** — they take an id and the server derives everything from `*_per_100g`,
so a model cannot invent nutrition data.

Auth is a fixed bearer token in `MCP_TOKEN`, checked inside the route. `middleware.ts`
gates every other `POST /api/*` on an admin cookie that no MCP client can present, so
`/api/mcp` is listed in `PUBLIC_WRITE_PATHS` — exempt from the cookie check, not from
authentication.

Test locally with the inspector, or by hand:

```bash
curl -s -X POST http://localhost:3000/api/mcp \
  -H "Authorization: Bearer $MCP_TOKEN" -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### Workouts (`src/lib/workout-service.ts`)

`log_workout` / `list_workouts` / `delete_workout` write to the existing `health_workouts`
with `source = 'manual'` (Health Connect rows default to `'health_connect'`), so the
dashboard shows them with no UI changes. Migration `20261002000000`.

- **Corrected MET, not BMI.** `gross = MET × BMR/24 × h`, using the Mifflin-St Jeor BMR from
  `getBodyProfile()` instead of the standard 3.5 ml/kg/min resting assumption, which
  overstates rest for a heavier body (~10 % less than naive `MET × kg`). BMI is returned as
  context only: it does not determine energy expenditure.
- **Only net kcal feed the deficit:** `net = (MET − 1) × BMR/24 × h`. The resting part is
  already inside the TDEE. `calories_burned` stores gross, like a watch would.
- **Calories are frozen at write time** (`calories_burned` + `net_calories`), using the
  weight in force on the workout's date (`getWeightAsOf`), never today's. Recomputing on
  read meant every weigh-in rewrote the exercise and deficit of every past day.
  `/api/track/health` freezes Health Connect rows on ingest too (`freezeWorkoutCalories`);
  the rows that existed before were backfilled in migration `20261002010000`.
- **Distance beats intensity.** With a distance, speed bands from the Compendium pick the MET
  and the response says when that contradicts the declared intensity (550 m in 30 min is
  "slow freestyle", 5.8, not the 8.3 "medium" would give).
- `activity = 'other'` requires an explicit MET and is flagged `metadata.met_source = 'client'`.
- `start_time` is NOT NULL and UNIQUE (Health Connect upserts on it): without an hour the
  workout goes at 12:00 Santiago, shifted by seconds on collision, `metadata.time_estimated`.
- Deleting is limited to manual rows **by RLS policy**, not only in code.

> **Security note:** every diet table has an `anon_all` RLS policy granting full read and
> write to the anon key, which ships in the browser bundle. The Next.js middleware is the
> only real gate, and it does not protect direct PostgREST access. Tightening this means
> moving the API routes to `service_role`.

---

## Gastos: bancos, y la excepcion de RLS

Tablas: `bank_accounts`, `bank_transactions`, `bank_balance_snapshots`, `bank_sync_runs`
(migracion `20260926120000`). La vista es `/gastos`, gated completa por la cookie de
`ADMIN_SECRET` igual que `/admin`.

> **Estas cuatro tablas NO tienen politica `anon_all`, y es a proposito.** Sus GRANTs estan
> revocados para `anon` y `authenticated`, y la RLS esta activa **sin politicas**. Junto con
> `juntas_*` es la unica excepcion a la convencion del resto del proyecto, porque la anon key viaja dentro del bundle
> del navegador y con `anon_all` cualquiera que abra devtools leeria cada transaccion.
>
> El candado primario es el `REVOKE`, no la RLS. Con RLS sola, PostgREST devolveria `200 []`
> --- indistinguible de "la tabla esta vacia", imposible de verificar, y a una politica
> accidental de distancia de filtrarse. Con el `REVOKE` devuelve `42501 permission denied`.
>
> **La trampa:** si copias el patron de `/api/diet/*` e importas `@/lib/supabase` (la anon
> key) para consultar una tabla bancaria, no obtienes un error sino `[]` --- datos vacios en
> silencio. Todo acceso pasa por `src/lib/bank-service.ts`. Solo ese modulo y
> `src/lib/juntas-service.ts` importan `src/lib/supabase-admin.ts` (service_role, con `import 'server-only'` para que un componente
> cliente que lo importe rompa el build en vez de filtrar la llave).

### El colector corre local, nunca en la nube

`collector/` es un paquete aparte, con su propio `package.json`, lockfile y `node_modules`.
Esta en `.vercelignore` y en el `exclude` de `tsconfig.json`: `puppeteer-core` no debe entrar
al build de Vercel, y sin ese `exclude` el `npm run build` type-checkearia el colector y
fallaria.

```bash
npm run sync-banks -- --bank=bchile|santander|edwards       # dry run: no envia nada
npm run sync-banks -- --bank=bchile --confirm
npm run sync-banks -- --bank=bchile --complete --confirm   # habilita reconciliacion
npm run sync-banks -- --bank=bchile --debug                # log del scraper, redactado
```

El resumen del dry run avisa cuantos movimientos traen monto 0. Casi nunca es real: es la
senal de que el banco renombro un campo de su API y el parser lo leyo como ausente. `--debug`
imprime las claves reales de la respuesta y un objeto de muestra para ubicar el campo nuevo.

Pide RUT y clave por stdin en cada ejecucion y **no las guarda en ninguna parte**. No es
incomodidad gratuita: la clave dinamica ya obliga a que haya un humano presente, asi que
guardarla no habilitaria nada desatendido, solo crearia un objetivo de robo. El proceso lee de
`.env.local` **solo** `BANK_INGEST_TOKEN`, `FNA_BASE_URL` y `CHROME_PATH`, nunca el archivo
completo, para que `SUPABASE_SERVICE_ROLE_KEY` no exista en el entorno de un proceso que
ejecuta codigo de scraping de terceros.

Scraping en la nube no es una opcion pendiente, es imposible en Supabase: las Edge Functions
son un sandbox Deno sin binario de Chrome ni forma de lanzar procesos. `pg_cron` + `pg_net`
solo hacen HTTP. Si algun dia se quiere desatendido, el camino es empaquetar este mismo
colector a Cloud Run `southamerica-west1` (la unica region que da IP chilena) y aceptar que la
clave viva en un secret manager. El contrato entre las dos mitades es la forma del payload de
`src/lib/bank-types.ts`, asi que eso no toca la app.

`collector/vendor/` es una copia revisada de
[kaihv/open-banking-chile](https://github.com/kaihv/open-banking-chile) al commit
`085faafd`, con la auditoria de seguridad y la lista de lo eliminado en
`collector/vendor/UPSTREAM.md`. **No convertirlo en una dependencia de npm:** el paquete
publicado no corresponde a ese arbol y arrastra `googleapis`.

### Idempotencia: lo que hay que entender antes de tocar `bank-service.ts`

Los bancos no dan id estable, y un movimiento **muta**: pasa de `credit_card_unbilled` a
`credit_card_billed` y su saldo corriente cambia cuando el banco re-renderiza el historial.

- `dedup_key` = sha256 del subconjunto **estable**: cuenta, fecha, monto, descripcion
  normalizada, tarjeta, cuotas, titular. **Fuera** quedan `source`, `balance` y `totalAmount`,
  porque mutan. `owner` va **dentro**: distingue dos cargos identicos de dos tarjetahabientes
  el mismo dia.
- `occurrence` es la n-esima aparicion de una tupla identica en el mismo (cuenta, dia). Dos
  cafes iguales el mismo dia son dos filas legitimas.
- La normalizacion de la descripcion es minima a proposito. Normalizar de mas fusiona
  transacciones distintas, que es irrecuperable; un falso split se ve y se corrige.
- **Dos modos.** Lo no facturado se reemplaza completo en cada corrida (no tiene valor
  historico y el banco lo entrega como listado integro). Lo asentado va por upsert por clave.
  Eso resuelve el paso no facturado -> facturado sin ninguna heuristica de emparejamiento.
- **`window.complete` es el campo mas importante del payload.** La ruta se niega a marcar algo
  como desaparecido cuando es `false`. Una ventana parcial mas un camino de borrado es como se
  destruye historia real. El colector lo deja en `false` por default: `--complete` es opt-in.
- **Nunca se borra una fila bancaria**, solo se marca `missing_since`. Es el unico dato del
  proyecto que no se puede regenerar: los bancos exponen 60-90 dias y re-scrapear cuesta un
  desafio de seguridad.
- Las fechas se parsean en la **ruta**, no en el colector, y **una fecha invalida rechaza el
  lote completo**: una fecha mal leida envenena el `dedup_key` de forma permanente.
- El insert y el update van por caminos separados porque el `upsert` de supabase-js se traduce
  a `DO UPDATE SET <todas las columnas del payload>`, sin forma de excluir ninguna. Con un solo
  upsert, `first_seen_run` se sobreescribiria en cada corrida.

### Lo que nunca se registra

La clave (el objeto de opciones del scraper la contiene, asi que nada de `console.log(options)`
--- el colector tiene `redact()`), el RUT (identificador nacional **y** credencial de login), el
numero completo de tarjeta (las CHECK de `mask` y `card` hacen fallar el insert si el scraper
regresiona y lo emite), y los screenshots del scraper, que traen saldos y el nombre del
titular como pixeles. `bank_sync_runs.error` pasa por `sanitizeError()`.

### Santander: la tarjeta, no la cuenta

La cuenta corriente no se usa; las transacciones reales estan en la **tarjeta de credito**. Con
`--manual` y navegando a la vista de facturacion, el banco responde y ahora se lee todo:

- `consultaUltimosMovimientos` → movimientos por facturar
- `estadoCuentaNacional` → movimientos facturados
- `ResumenEECCNacional` → **el estado de cuenta**: `CupoPesos`, `CupoUtilizado`,
  `CupoDisponible`, `DeudaFacturada`, `DeudaNoFacturada`, `PagoMinimo`, `FechaVencimiento`.
  Upstream ni registraba este endpoint, asi que todos esos campos quedaban vacios aunque el
  banco los estuviera enviando. Su campo `Cuenta` ademas da la identidad estable de la tarjeta,
  que se reduce a mascara antes de llegar al payload.
- `estadoDeCuenta` → devuelve `imgNbs64`, una imagen del estado de cuenta. No sirve para datos.

**El cupo viene en 0 por la API.** `ResumenEECCNacional` declara `CupoPesos`, `CupoUtilizado` y
`CupoDisponible` y devuelve los tres en cero, probablemente porque el request va con
`NumeroTarjeta1` nulo. El cupo disponible se toma de la pantalla **solo cuando la API no dio
nada**, y el log deja la verificacion: movimientos $439.854 + disponible $60.146 = linea de
$500.000, redonda. Si esa suma dejara de dar una linea de credito plausible, el numero raspado
no era el cupo.

**Las fechas del resumen llegan en ISO** (`FechaVencimiento`, `FechaFacturaActual`), igual que
las de los movimientos de tarjeta, asi que pasan por `toDdMmYyyyOrNull()` en el colector. Sin
eso la ruta las descartaba en silencio y `stmt_due_date` / `next_due_date` quedaban en null
aunque el banco las estuviera mandando.

### El saldo raspado depende de la pantalla que este a la vista

`extractBalance` lee el **primer numero que calza con su patron en `document.body.innerText`**,
o sea de la pantalla visible. Corria despues de la navegacion a la tarjeta, asi que leia el
cupo disponible de la TARJETA y se lo atribuia a una cuenta corriente: la cuenta vista aparecia
con $60.146 cuando en realidad tiene **$0**. Lo noto el usuario, no el codigo.

Ahora el saldo de cuentas se raspa **antes** de irse a la tarjeta. La leccion general: un
numero raspado de la pantalla no lleva consigo a que cuenta pertenece, asi que el momento en
que se lee es parte del dato. Cualquier navegacion nueva que se agregue antes del paso 8 vuelve
a romper esto.

### Navegar por URL, no por clics

Santander corre automatico: `npm run sync-banks -- --bank=santander --confirm`. Llega solo a la
tarjeta yendo **directo a la ruta**, no haciendo clic en el menu:

```
/UI.Web.HB/Private_new/frame/#/private/Saldos_TC/main/bill     (por facturar)
/UI.Web.HB/Private_new/frame/#/private/Saldos_TC/main/billed   (facturados)
```

Hay que visitar **las dos**, porque cada vista dispara su propio endpoint: ir solo a `billed`
trae 22 de 23 movimientos y el que falta es justamente el unico por facturar.

En un scraper lo primero que envejece son los selectores de navegacion, no los endpoints, y
Santander lo demostro al extremo: sus cuatro endpoints de tarjeta respondian perfecto mientras
el clic en "Mis Tarjetas de Credito" ni siquiera cerraba el cajon de navegacion —caia en un
`span` decorativo—. Una ruta con hash de una app de micro-frontends es un contrato mucho mas
estable que la etiqueta de un boton.

**Los nombres de ruta no se adivinan: se leen del bundle.** `remoteEntrySaldos_TC.js` y sus 55
chunks son estaticos y publicos —no hace falta sesion— asi que un `curl` y un grep de `path:"`
dan la tabla de rutas entera: `detail`, `bill`, `billed`, `sin-productos`. Es como se supo que
era `bill` y no `unbilled`, que fue la primera suposicion y devolvio cero capturas. Adivinar
cuesta un login por intento contra un banco que cuenta los intentos fallidos; leer el bundle
cuesta cero.

### Modo manual: para cuando la ruta envejezca

```bash
npm run sync-banks -- --bank=santander --manual --debug
```

El scraper inicia sesion y **te entrega el navegador**: navegas a mano, presionas Enter, y el
interceptor captura la misma respuesta del banco. Implica ventana visible. Ya no hace falta en
la operacion normal, pero **registra la URL a la que llegaste**, que es exactamente como se
obtuvo la ruta de arriba: es la via para reconstruirla cuando el portal cambie.

Es ademas la forma practica de capturar el cuerpo del POST de transacciones. Las formas ya
estan en el debug log, y muestran que son muy dependientes de la sesion (`RutCliente`,
`InfoDispositivo`, `USUARIO-ALT`, `TERMINAL-ALT`), asi que reproducirlos a ciegas no es
realista — otra razon por la que navegar por URL le gana a reconstruir requests.

### El log del scraper queda en disco

`--debug` guarda en `collector/debug/<banco>-<fecha>.log` (ignorado por git, escrito 0600, ya
pasado por `redact()`) ademas de imprimir. El log es la unica forma de saber por que fallo un
selector y cada corrida cuesta un login: perderlo por cerrar la terminal significa gastar otro
login para recuperar lo mismo.

### Estado por banco

| banco | login | cuenta | saldo | tarjeta |
|---|---|---|---|---|
| `bchile` | ok, **sin clave dinamica** | ok (35 mov, fechas correctas) | **$0 real**, no un fallo | sin tarjeta en esta cuenta |
| `edwards` | ok | ok (20 mov) pero **desactivado** | ok ($50.000) | pestanas no encontradas |
| `santander` | ok, credenciales guardadas | cuenta vista **$0**, sin movimientos (no la usa) | $0, real | **ok automatico**: 23 mov, deuda $439.039, cupo disp. $60.146, vence 09-10 |

**Edwards esta vendorizado pero NO registrado en `SCRAPERS`.** Es una marca de Banco de Chile y,
en esta cuenta, el mismo producto: `bchile` reporta "Found 1 products" y Edwards muestra una sola
cuenta. Como para el esquema son bancos distintos, sus `external_key` difieren, asi que correr los
dos crearia DOS cuentas con los mismos movimientos duplicados y nada los deduplicaria. `bchile`
domina de todos modos: 35 movimientos desde el 13-08 contra 20 desde el 01-09, y entrega la
mascara real que Edwards no da. En la UI, `edwards` se muestra como "Banco de Chile".

**Correccion:** llegue a escribir que los $50.000 que leyo Edwards probaban que el 0 de `bchile`
era falso. No era asi. Con el fallback puesto, el endpoint de saldos responde
`saldos: 1 cuenta(s), tipos=CUENTA_VISTA` y `Balance CLP: $0`: el saldo es **genuinamente cero**,
y cuadra con que cargos y abonos se cancelen exacto. Los $50.000 de Edwards salian de raspar la
pantalla, no del API. El fallback seguia haciendo falta —upstream busca `CUENTA_CORRIENTE` y esta
es `CUENTA_VISTA`, asi que nunca encontraba nada— pero la conclusion sobre el valor estaba mal.

Tres cosas que upstream hace mal en los tres bancos y que estan parcheadas en la copia (ver
`collector/vendor/UPSTREAM.md`): no entrega `label` de cuenta, junta los movimientos de tarjeta
en el arreglo de la cuenta, y Santander entrega el **numero de cuenta completo** en vez de una
mascara — `maskAccountLabel()` en el colector lo reduce a los ultimos cuatro digitos antes de
que llegue al payload.

Santander adjunta el saldo solo si hay una sola cuenta: `extractBalance` lee un numero de la
pantalla, el de la cuenta seleccionada, y con varias no se puede atribuir.

### MercadoPago

```bash
npm run sync-mp                 # dry run, ultimos 30 dias
npm run sync-mp -- --days=90
npm run sync-mp -- --confirm
```

Sin navegador, sin clave dinamica, sin credenciales bancarias: solo HTTPS contra
api.mercadopago.com con `MP_ACCESS_TOKEN`. **Es el unico de los tres que podria correr
desatendido en la nube**, porque no necesita Chrome ni un humano aprobando nada.

Funciona en dos pasos, y esa es la parte que no es obvia: el reporte de liquidaciones da el
libro mayor (fecha, monto, tipo, `SOURCE_ID`) pero su columna `DESCRIPTION` llega **vacia en
todas las filas**, asi que el comercio sale de `GET /v1/payments/{SOURCE_ID}`. Se cachea por id
y un fallo ahi no tumba la corrida: el movimiento queda con una descripcion generica
`TIPO · METODO`. Primera corrida real: 86 movimientos, 86 con nombre de comercio.

`display_timezone: 'GMT-03'` en la config hace que `TRANSACTION_DATE` ya venga en hora de
Santiago, asi que la fecha se toma con un substring. Pasarla por `Date` la correria de dia.

### El saldo NO sale por el API

`/users/{id}/mercadopago_account/balance` responde **403 forbidden** — existe, por eso no es
404, pero MercadoPago se lo niega a una aplicacion de Checkout API. El reporte de liquidaciones,
que seria la via alternativa, tampoco: `GET /v1/account/bank_report/config` da 404
`config_not_found_for_user` y POST/PUT dan **405 Method Not Allowed**, asi que no hay forma de
crearlo. Probado tambien sin exito: `/v1/account/balance`, `/users/{id}/accounts`,
`/v1/asset_management/accounts`. Lo unico que responde es `/users/me` (datos de perfil, sin
saldo) y `/v1/payments/search`.

El saldo general y las cuentas de ahorro solo viven en el panel web — y **tampoco salen de ahi
por API**. Con la sesion iniciada y navegando por saldo y reservas, la pagina hizo **cinco**
llamadas en cinco minutos: el documento HTML, `v3/security.js`, `melidata/tracks`,
`notifications/center/api/badge` y `sessions/v2/planter`. Ninguna trae saldo. MercadoPago lo
**renderiza del lado del servidor**, dentro del HTML.

**Conclusion: no se raspa; se ancla.** El saldo se anota a mano en `/gastos` y el sistema lo
mantiene: `saldo(t) = ultimo ancla + suma de movimientos posteriores`. Al volver a anclar, la
diferencia entre lo calculado y lo escrito **mide si el feed de movimientos esta completo** —un
scraper devuelve un numero y ninguna forma de saber si es correcto; esto devuelve un numero y su
margen de error. Columna `bank_balance_snapshots.source`: `scraped` | `manual` | `derived`
(migracion `20260928000000`). Sirve igual para las reservas, que probablemente ni aparecen en el
reporte de liquidaciones, y ahi el ancla no es el plan B sino el unico plan honesto.

Razon adicional para no raspar el DOM: una de las etiquetas junto a las cifras dice
**"Disponible desde la app"**, asi que la web podria estar mostrando una parte y reservando el
resto para el movil. Un numero que no se puede verificar es peor que no tenerlo.

**Y no se persigue el scraping.** Sacar ese numero obliga a parsear HTML de una sesion
autenticada, que es el scraping mas fragil que existe, y a repetir cada vez el login con codigo
al celular porque no se puede automatizar. Es mucho costo de mantencion por una cifra que se ve
en la app. Los 86 movimientos con nombre de comercio, que es lo que hace util un registro de
gastos, si funcionan.

Dos cosas del intento que vale conservar:

- **Nunca lanzar puppeteer contra MercadoPago.** `puppeteer.launch()` pone `--enable-automation`
  y deja `navigator.webdriver` en true; MercadoPago lo detecta y bloquea el login, gastando
  intentos de una cuenta real. Los bancos no lo hacen porque el `browser.ts` vendorizado oculta
  esas senales.
- **`--attach` es la tecnica correcta** para cualquier sitio que detecte bots: la persona abre su
  propio Chrome con `--remote-debugging-port=9222 --user-data-dir=<perfil aparte>`, entra como
  cualquier dia, y el script solo se conecta a observar. Ojo: sobre una pestana preexistente los
  eventos de puppeteer (`page.on('request')`) **no disparan** — hay que abrir una sesion CDP
  propia con `Network.enable`. Comprobado: con los eventos de puppeteer, cero capturas; con CDP,
  todo.

### Sonda de exploracion

```bash
npm run probe-mp              # ultimos 30 dias
npm run probe-mp -- --days=90
```

No escribe en la base. Responde una sola pregunta: **el reporte oficial "Todas las
transacciones" contiene tus gastos, o solo cobros?**

La API de MercadoPago esta hecha para vendedores conciliando cobros — las columnas del reporte
son PAYMENT_METHOD, FEE_AMOUNT, SETTLEMENT_NET_AMOUNT, INSTALLMENTS, ORDER_ID, SHIPPING_ID — y
la documentacion no promete que las transferencias recibidas, recargas, pagos de servicios o
compras en Mercado Libre aparezcan. Para una cuenta personal el reporte puede venir vacio.
Construir el colector antes de saberlo seria construir sobre una suposicion.

Flujo documentado, por si hay que retomarlo: `GET /v1/account/settlement_report/config`,
`POST /v1/account/settlement_report` con `{begin_date, end_date}` (202, asincrono),
`GET .../list` para encontrar el `file_name`, `GET .../{file_name}` para el CSV.

Necesita `MP_ACCESS_TOKEN` de **produccion** (empieza con `APP_USR-`). Una cuenta personal
chilena puede activarlo declarando un rubro genérico; no pide RUT de empresa. La sonda rechaza
los tokens `TEST-` porque no devuelven datos reales.

La sonda imprime solo agregados: cuantas filas, que tipos de transaccion, rango de fechas y
totales por signo. Nunca una transaccion individual. Si los montos negativos suman 0, ese
reporte no trae gastos y hay que decidir entre escribir un scraper de MercadoPago (no existe
upstream; el issue #27 de kaihv/open-banking-chile lo pide y sigue abierto) o dejarlo fuera.

Ventaja si resulta: MercadoPago no necesita navegador ni clave dinamica, asi que es el unico de
los tres que podria correr desatendido en la nube sin guardar una clave bancaria.

### Resultado de la sonda (2026-09-27): sirve, en dos pasos

86 filas en 30 dias, tipos SETTLEMENT (61), CASHBACK (20), PAYOUTS (5), con **$988.043 en
montos negativos** — o sea el reporte SI trae plata saliendo, que era la duda.

Detalles que costaron varias iteraciones y conviene no volver a descubrir:

- `POST /config` exige `columns` y `frequency`; sin config, `POST /settlement_report` responde
  404 y el error no lo explica. Declarar `frequency` NO activa la generacion automatica.
- Columnas validas comprobadas una por una: `TRANSACTION_DATE`, `SOURCE_ID`,
  `EXTERNAL_REFERENCE`, `TRANSACTION_TYPE`, `TRANSACTION_AMOUNT`, `TRANSACTION_CURRENCY`,
  `SETTLEMENT_NET_AMOUNT`, `DESCRIPTION`, `PAYMENT_METHOD`, `PAYMENT_METHOD_TYPE`,
  `SETTLEMENT_DATE`, `ORDER_ID`, `SITE`, `METADATA`, `USER_ID`, `FEE_AMOUNT`, `REAL_AMOUNT`,
  `MONEY_RELEASE_DATE`. Rechazadas: `REASON`, `STATUS`, `PAYER_ID`, `COLLECTOR_ID`,
  `OPERATION_TYPE`, `DATE`. Un `key` invalido da 400 con `cause: []`, sin decir cual.
- `GET /list` acumula reportes de corridas anteriores y `file_name` llega **vacio** mientras
  `status` es `pending`. Hay que elegir por `date_created` posterior al pedido, no el ultimo del
  arreglo, o se descarga uno viejo con otras columnas. Tarda entre 6 s y mas de 1 min.
- **`DESCRIPTION` viene vacia en todas las filas.** La columna existe y MercadoPago no la llena,
  asi que el reporte solo no alcanza para gastos: una fila es "SETTLEMENT -12990" sin comercio.

El reporte es el libro mayor; el detalle sale de `GET /v1/payments/{SOURCE_ID}`, que devuelve 64
campos con `description`, `operation_type` y `payment_type_id` con texto. Son ~3 filas por dia,
asi que una llamada por fila es perfectamente viable.

### Frecuencia: lo que bloquea una cuenta son los INTENTOS FALLIDOS

Banco de Chile bloquea la Clave Internet **al tercer intento fallido**, y Santander usa el mismo
estandar de 3. Es un contador de contrasenas equivocadas, **no de frecuencia**: mandando siempre
la clave correcta, ningun numero de corridas se acerca a ese umbral.

La primera version de este colector esperaba 30 minutos entre corridas cualesquiera, citando el
README de upstream, que lo afirma en prosa — sin fuente, con un "puede", y sin una sola linea de
codigo que lo implemente. Hacia esperar por un riesgo inexistente y no cubria el real.

Queda **una sola guarda**, en `collector/.last-run.json` (ignorado por git): dos logins fallidos
seguidos frenan ese banco, cortando en 2 para dejar el tercer intento —el que bloquea— fuera del
alcance de un selector roto. Un login exitoso reinicia el contador, y un fallo previo al banco
(Chrome ausente, por ejemplo) no cuenta.

**No hay minimo de tiempo entre corridas.** No serviria: Santander corre Akamai Bot Manager
(`_bm/` es ruta reservada de Akamai), BioCatch (`Biocatch/getScore`, los `wup-*`) y Dynatrace, y
esas defensas puntuan la sesion por huella y comportamiento, no por cada cuanto corres. Esperar
no cambia nada frente a ellas y estorba al depurar. Lo que si ayuda ahi es `--manual`.

### Credenciales: `collector/.env.banks`

```
BANK_RUT=12345678-9
BCHILE_PASS=...
SANTANDER_PASS=...
```

Archivo propio, ignorado por git, con plantilla en `.env.banks.example`. Vive **aparte de
`.env.local`** a proposito: ese tiene la `SUPABASE_SERVICE_ROLE_KEY`, y un proceso que ejecuta
codigo de scraping de terceros no deberia tener ambas cosas a mano. Cada archivo se lee con su
propia lista blanca.

Lo que falte se sigue pidiendo por stdin. Guardar la clave es una decision del usuario:
teclearla cada vez es mas seguro, pero hace inviable automatizar y los errores de tipeo cuentan
como intento fallido contra el limite del banco.

### Ejecutar en Windows desde WSL

El colector necesita Chrome nativo, asi que corre como proceso **Windows**. Desde WSL eso se
maneja con interop, sin pedirle a nadie que abra PowerShell:

```bash
/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile \
  -Command "cd C:\Users\conch\fna-tracker; npm run sync-banks -- --bank=bchile"
```

`git -C /mnt/c/Users/conch/fna-tracker pull` tambien funciona. Lo unico que sigue necesitando a
una persona es el `git push` desde WSL, la aprobacion de clave dinamica cuando el banco la pida,
y la navegacion de `--manual`. El `.env.banks` debe existir del **lado Windows**, porque es ahi
donde corre el proceso.

Nunca agregar un cron para esto. **El colector jamas debe ejecutar una accion de escritura en el
banco** --- sin transferencias, sin pagos, solo lectura.

---

## Juntas: la unica pagina publica

Tablas `juntas_personas`, `juntas_disponibilidad`, `juntas_eventos`, `juntas_asistencia`
(migracion `20261219000000`), con el mismo candado que `bank_*`: solo `src/lib/juntas-service.ts`.

- **Identidad sin login:** crear un nombre devuelve un token una sola vez. Vive en el
  `localStorage` de la persona y en la base solo queda su sha256.
- **No uses `RealtimeRefresher` ni `@/lib/supabase` aca.** Meterian la anon key en el bundle de
  una pagina publica, y con `anon_all` esa llave lee `metrics` y `diet_*`. El refresco es un
  `GET /api/juntas` cada 30 segundos (`useJuntas.ts`).
- **Modo admin:** con la cookie `admin_token` (entrar por `/login?next=/juntas`) la misma pagina deja
  borrar personas y juntas, y quitar un bloque o una respuesta suelta. Cada ruta lo valida con
  `exigirAdmin()` o `esAdmin()`, porque el middleware deja pasar todo `/api/juntas`.
- El calendario (`RANGO`) y los helpers de fecha viven en `src/lib/juntas-types.ts`.
- `npm run test-juntas` recorre la API contra `npm run dev` y borra lo que crea.

---

## Environment Variables

```
NEXT_PUBLIC_SUPABASE_URL       # Supabase project URL
NEXT_PUBLIC_SUPABASE_ANON_KEY  # Supabase anon key (safe for browser)
MCP_TOKEN                      # Bearer token for the /api/mcp server (Claude Desktop / mobile)
SUMMARIZER_SECRET              # Secret for authenticating calls to summarize-daily Edge Function
                               # Used by: /history page, /api/summarize route, and the Edge Function itself
BANK_INGEST_TOKEN              # Bearer token del colector bancario (/api/track/bank). Distinto de
                               # MCP_TOKEN y ADMIN_SECRET a proposito.
SUPABASE_SERVICE_ROLE_KEY      # Requerida por /gastos y /juntas: bank_* y juntas_* solo son legibles con
                               # service_role. Server-only, nunca NEXT_PUBLIC. Debe estar en Vercel.
```

`NEXT_PUBLIC_*` vars are used in both client and server code via `createClient()`. The Edge Function additionally uses `SUPABASE_SERVICE_ROLE_KEY` (server-only, set in Supabase dashboard).

---

## Key Patterns & Gotchas

- **PostgREST caps every response at 1000 rows** and `.limit(10000)` does *not* raise that
  ceiling — it is a server setting (`db-max-rows`) and applies to `service_role` too, and
  to `DELETE` as well as `SELECT`. Never read a day of `metrics` with a single query:
  use the paginated `fetchAllMetrics()` in `src/lib/data-processor.ts` (mirrored in the
  Edge Function). Always include a tie-breaker `.order('id')` alongside `.order('created_at')`,
  or rows sharing a timestamp get skipped or duplicated across page boundaries.
- **`cn()` utility** (`src/lib/utils.ts`): combines `clsx` + `tailwind-merge`. Use this for conditional Tailwind classes.
- **Recharts on SSR**: `ActivityChart` uses a `mounted` state guard before rendering to avoid hydration mismatch. This pattern should be followed for any new Recharts components.
- **No shared imports between Next.js and Deno**: The Edge Function is fully self-contained. Processing logic changes must be applied in both places.
- **`Suspense` key prop**: Both pages pass a key to `<Suspense>` so the skeleton re-triggers on navigation (e.g., `key={targetDate}`).
- **`date-fns-tz` for timezone handling**: Always use `toZonedTime()` to convert UTC dates to Santiago local time before using `startOfDay()`/`endOfDay()`. Never use raw `new Date()` comparisons for day boundaries.
- **`usage_summary_1min` vs single-row format**: The PC script changed format at some point. `data-processor.ts` handles both in the same loop — check `row.metric_type === 'usage_summary_1min'` branch.
- **LocationCard ratio adjustment**: The donut chart minutes are raw (summed from PC + mobile, may double-count simultaneous usage). They are multiplied by `screenTimeTotal / rawTotal` ratio to visually match the KPI card's deduplicated screen time.
- **React Compiler** is enabled (`reactCompiler: true` in `next.config.ts`). Avoid patterns that break it (mutable refs during render, etc.).
- **Fonts**: Geist Sans + Geist Mono loaded via `next/font`. CSS variables `--font-geist-sans` and `--font-geist-mono`.
- **PWA-ready**: `layout.tsx` includes manifest, themeColor, and Apple web app metadata. Icon is `/sand-clock.svg`.
