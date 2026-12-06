# PulseKeep — Integration Contract (READ FIRST, all workers)

Single unified Cloudflare Worker + Static Assets, same origin. Hono API + React 19 +
Vite + Tailwind v4. D1 `omnilert-whop-db` (uuid `cdc11009-4b6a-4a15-a89e-cd5f2215b016`,
already created in Cloudflare). No KV. No Cron Triggers. No secrets in code.

## File layout (do not rename these paths — the other workers depend on them)

```
apps/pulsekeep/
  package.json / wrangler.toml / vite.config.ts / tsconfig.json / index.html
  .env.example / .gitignore / README.md
  migrations/0001_initial.sql            (DONE — do not rewrite, extend via 0002_*.sql only)
  src/
    worker.ts                             (BACKEND: Hono app, route table, SPA fallback)
    server/
      env.ts      types.ts      db.ts     (BACKEND: Env type, shared types, D1 helpers)
      auth.ts     whop.ts       tiers.ts  (BACKEND: jose JWT, checkAccess, tier gates)
      webhooks.ts checkout.ts   alerts.ts (BACKEND: v1 verify+handlers, checkout config, Telegram)
      embed.ts                            (BACKEND: public wins + Cache API)
    client/
      main.tsx    App.tsx       styles.css (FRONTEND: router, shell)
      lib/api.ts  lib/demo.ts                (FRONTEND: fetch wrapper, demo fixture data)
      components/ (FRONTEND: TopNav, Stat, WinCard, Checklist, RiskRow, UpgradeModal, ...)
      pages/ Landing.tsx Demo.tsx Experience.tsx Dashboard.tsx Embed.tsx
    shared/
      presets.ts  tiers.ts                   (SHARED: onboarding presets + tier defs — single source)
  public/
    icon.svg  icon-512.png  favicon.svg   (ASSETS: bespoke Shield-derived mark, zero Whop IP)
  test/
    auth.test.ts  webhooks.test.ts  tiers.test.ts  isolation.test.ts  embed.test.ts
    fake-d1.ts  (BACKEND+TESTS: Vitest, node env, in-memory D1 fake — see below)
```

## Env (src/server/env.ts — BACKEND owns this file)
```ts
export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  WHOP_APP_ID: string;          // app_... ; empty in dev → auth endpoints return 503 "app not configured"
  WHOP_API_KEY?: string;
  WHOP_WEBHOOK_SECRET?: string; // ws_...
  TELEGRAM_BOT_TOKEN?: string;
  WHOP_API_VERSION_DATE: string; // "2026-12-04-3" (wrangler [vars])
  WHOP_JWKS_URL: string;         // https://api.whop.com/.well-known/jwks.json
  WHOP_API_BASE: string;         // https://api.whop.com/api/v1
};
```

## API contract (BACKEND implements, FRONTEND consumes — exact shapes)

Auth: every `/api/*` except `/api/public/*`, `/api/webhooks/*`, `/health` requires
header `x-whop-user-token`. Missing/invalid → 401 JSON `{error:"unauthorized"}`.
No `WHOP_APP_ID` configured → 503 `{error:"app_not_configured"}` (never 500, never crash).
Never trust client-supplied user ids: user id comes only from the verified JWT `sub`.

- `GET /health` → `{ok:true, service:"pulsekeep", version:"0.1.0"}` (no auth, no DB write).
- `GET /api/me` → `{user_id, company_id?, experience_id?}` after JWT verify (used by SPA to
  learn who the viewer is; company/experience come from query params the SPA passes).
- `GET /api/experience/:experienceId` → requires `checkAccess(user, expId).has_access` else 403.
  Returns `{experience_id, company_id, company_title, goal, checklist:{[stepId]:iso}, track, wins_mine:[...],
  risk:[...]}` where `risk` is the viewer's OWN open `payment_failed`/`requires_action` rows only
  (member-scoped, with `recovery_url` — powers the private 1-click recovery banner; never
  another member's rows).
  Track = active onboarding_track for the company (or preset default if none).
- `POST /api/experience/:experienceId/goal` body `{goal}` → upsert member_progress.goal.
- `POST /api/experience/:experienceId/checklist` body `{step_id, done}` → upsert checklist_json;
  first completion sets activated_at + is_silent=0.
- `POST /api/experience/:experienceId/wins` body `{title, detail?, amount_cents?}` → creates
  verified_wins status=pending, tenure_days computed from membership (best-effort: from
  member_progress.created_at; Whop API lookup when key present). Free tier: max 10 published
  wins per company — 11th submit → 402 `{error:"tier_limit", upgrade:"pro"}` (graceful, never 403).
- `GET /api/dashboard/:companyId` → requires checkAccess admin on biz id else 403.
  Returns `{company, plan, limits, stats:{active_members, activated, silent, revenue_at_risk_cents,
  recovered_cents, wins_published, wins_pending}, risk:[...open risk_events...],
  wins_pending:[...], tracks:[...]}`.
- `POST /api/dashboard/:companyId/tracks` body `{preset}` → creates track from preset (Free: 1 track
  max → 402 tier_limit). `DELETE /api/dashboard/:companyId/tracks/:trackId` → deactivate.
- `POST /api/dashboard/:companyId/wins/:winId/approve|reject` → status change; approve also
  purges the public embed cache for the company slug (Cache API delete on the embed URL).
- `POST /api/dashboard/:companyId/risk/:riskId/dismiss` → status=dismissed.
- `GET /api/dashboard/:companyId/export.csv` → Scale only; else 402 tier_limit. CSV of open risk.
- `GET /api/dashboard/:companyId/alert-settings` → admin only; Pro/Scale only, else 402
  `{error:"tier_limit", upgrade:"pro"}`. Returns masked alert destinations
  `{discord_webhook_url: "••••••••"|null, telegram_configured, telegram_chat_id,
  risk_alerts_enabled}` — secrets are never returned in full.
- `POST /api/dashboard/:companyId/alert-settings` → admin only; Pro/Scale only. Body
  `{discord_webhook_url?, telegram_bot_token?, telegram_chat_id?, risk_alerts_enabled?}`.
  Bad destination → 400 `{error:"invalid_alert_settings"}`. Sending the masked placeholder
  keeps the stored secret. Stored in `alert_settings` (migration 0002).
- `POST /api/dashboard/:companyId/alert-settings/test` → admin only; Pro/Scale only. Sends a
  test ping to the configured Discord/Telegram destinations; returns `{discord, telegram}`.
  No destinations configured → 400 `{error:"alerts_not_configured"}`.
- `POST /api/dashboard/:companyId/branding` → admin only; Scale only, else 402 tier_limit.
  Body `{accent: "#rrggbb"|null, white_label: boolean}`. Bad accent → 400
  `{error:"invalid_accent"}`. Updates `companies.accent/white_label` and purges the embed cache.
- `POST /api/checkout` body `{plan:"pro"|"scale", company_id}` → admin only; creates Whop
  checkout configuration via WHOP_API_KEY (server-side, variant per tier, recurring, metadata
  `{company_id, plan}`); returns `{checkout_configuration_id, plan_id}` for
  `iframeSdk.inAppPurchase({planId, id})`. Without WHOP_API_KEY → 503 `{error:"billing_not_configured"}`.
- `POST /api/webhooks/whop` → see Webhooks section. No auth header; HMAC verify only.
- `GET /api/public/wins/:companySlug` → public, Cache API, `Cache-Control: public, max-age=60,
  s-maxage=600`, JSON `{company:{slug,title,white_label,accent}, wins:[{id, member_display, title,
  detail, amount_cents, currency, tenure_days, created_at}], badge: true|false}`.
  `badge` = true unless company white_label (Scale). `accent` = Scale brand colour or null.
  ZERO KV writes; ZERO D1 writes.
- `GET /embed/:companySlug` → SPA route rendering the public wall (client fetches the API above).
  `?layout=grid` (default, masonry wall) | `?layout=marquee` (horizontal ticker) |
  `?layout=badge` (compact pill with the real approved-wins count). Badge count comes from D1 —
  never invented. Free/Pro walls carry a clickable "Verified by PulseKeep" badge linking to the
  App Store listing; Scale white-label hides it and applies the brand accent.

## Webhooks v1 (BACKEND, src/server/webhooks.ts)
- Header names: `webhook-id`, `webhook-timestamp`, `webhook-signature` (`v1,<base64>`).
- Signed string: `${id}.${timestamp}.${raw_body}`; HMAC-SHA256 with the RAW `ws_...` secret
  (never strip prefix, never base64-encode it); constant-time compare (crypto.subtle timingSafe
  equivalent — compare equal-length buffers in constant time).
- Reject if `|now - timestamp| > 300s` → 401. Reject bad signature → 401. Missing secret env →
  503 (log, do not crash). Dedupe: insert into `webhook_receipts(webhook_id, ...)` first;
  duplicate → 200 immediately, no reprocessing. Respond 2xx < 5s; heavy work in `ctx.waitUntil`.
- Read `account_id` (NOT `company_id`) — pin `2026-12-04-3`. Ignore events whose
  `api_version !== "v1"`.
- Handlers (all idempotent, all company-scoped by `account_id`):
  - `app_installation.created` → upsert companies row (slug from account title, slugified;
    plan free). `app_installation.deleted` → set uninstalled_at.
  - `member.created/.updated` → upsert member_progress row (is_silent=1 until activation).
  - `membership.activated` → member_progress touch; `membership.trial_ending_soon` → risk row
    kind=trial_ending (only if plan != free? No — record for all, radar display gates by tier).
  - `membership.updated` → if `data.cancel_at_period_end === true` → risk row
    kind=cancel_at_period_end with amount from membership price if present.
  - `payment.succeeded` → if `data.metadata.plan` in pro/scale (checkout fulfillment) →
    upsert entitlements + companies.plan; else if matching open risk_event for same
    user+amount → mark recovered, resolved_at=now, recovered accounting.
  - `payment.failed` → risk row kind=payment_failed, decline_code/failure_message/recovery_url.
  - `payment.requires_action` → risk row kind=requires_action, recovery_url (REQUIRED capture).
  - `payment.created/.authorized/.pending/.canceled` → log receipt only (no risk row).
  - Unknown types → 200, receipt stored, ignored.
- After creating a risk row for a Pro/Scale company, fire Telegram alert via alerts.ts
  (best-effort, never blocks the 2xx; failures swallowed + logged).

## Auth (BACKEND, src/server/auth.ts)
- `verifyUserToken(token, env, jwksFetcher?)`: `jose.createRemoteJWKSet(new URL(env.WHOP_JWKS_URL))`
  with a module-level cache (refetch on kid miss — jose handles this; add a 12h cache via
  `createRemoteJWKSet` cooldown options). `jwtVerify(token, jwks, {issuer:"urn:whopcom:exp-proxy",
  audience: env.WHOP_APP_ID})`. Returns `{userId}` or throws `AuthError(code)`.
  Export a pure `verifyWithKeySet(token, keySet, appId)` for Vitest (injectable key set).
- `checkAccess(env, userId, resourceId)`: `GET ${WHOP_API_BASE}/users/${userId}/access/${resourceId}`
  with `Authorization: Bearer ${WHOP_API_KEY}`, header `Api-Version-Date: 2026-12-04-3`.
  Returns `{has_access, access_level}`. Without WHOP_API_KEY → throw `AccessCheckUnavailable`
  (routes return 503, not 403 — never fail closed as "no access" when the check itself is down).
  In Vitest, inject a stub fetcher.

## Tiers (SHARED src/shared/tiers.ts — single source of truth, both sides import it)
```ts
export const TIERS = {
  free:  {price:0,  members:50,  tracks:1,  wins:10,  radar:false, alerts:false, whiteLabel:false, csv:false, playbooks:false},
  pro:   {price:29, members:500, tracks:Infinity, wins:Infinity, radar:true, alerts:true, whiteLabel:false, csv:false, playbooks:false},
  scale: {price:69, members:Infinity, tracks:Infinity, wins:Infinity, radar:true, alerts:true, whiteLabel:true, csv:true, playbooks:true},
} as const;
export type Plan = keyof typeof TIERS;
export function canAddTrack(plan, trackCount): boolean
export function canPublishWin(plan, publishedCount): boolean
export function canTrackMember(plan, activeCount): boolean
```
Server enforces via src/server/tiers.ts re-exporting these + DB-count helpers. Frontend
imports the shared file for UpgradeModal copy only — never trusts client-side gating.

## Presets (SHARED src/shared/presets.ts — FRONTEND owns content, BACKEND imports for seeding)
```ts
export type PresetKey = "trading" | "ecommerce" | "coaching";
export const PRESETS: Record<PresetKey, {label, tagline, steps: {id,title,detail,day}[]}> // 7 steps each, days 1..7
```
Trading & Markets / E-Commerce & Agencies / Coaching & SaaS. Each step: concrete action +
linkable resource placeholder (`resource_url` optional, may be null — never a dead link).

## Design tokens (FRONTEND, src/client/styles.css — Tailwind v4 @theme)
Canvas #09090B, surface #111114, hairline rgba(255,255,255,0.08), ink #FAFAFA,
muted #A1A1AA, emerald #10B981 (verified wins + recovered revenue ONLY),
amber #F59E0B (silent/unactivated risk), rose #F43F5E (failed/3DS).
Font: Inter system stack; `font-variant-numeric: tabular-nums` on ALL money/counts/%.
No purple/cyan gradients. No placeholder cards. Responsive to 390px. Compact top nav,
no double sidebars. Dark-first; respect Whop iframe theme via `color-scheme: dark`.

## Demo isolation (FRONTEND lib/demo.ts + BACKEND: demo never touches D1)
`/demo` runs entirely client-side on fixture data (3 seeded companies, wins, risk rows).
The switcher toggles Member Experience / Seller Radar / Public Wins Wall. No fetch to
`/api/*` from demo pages except the public embed endpoint with slug `demo` served from
the same fixture data client-side (do NOT call the real API for slug "demo").

## Vitest (BACKEND owns tests, FRONTEND may add component tests if time allows)
- Runner: `vitest run`, node environment, `test/` dir. NO network, NO wrangler, NO real D1.
- `test/fake-d1.ts`: minimal in-memory D1Database-compatible fake implementing
  `prepare(sql).bind(...).run()/.all()/.first()` for the exact SQL the server issues
  (keep server SQL simple: INSERT OR REPLACE/IGNORE, SELECT ... WHERE, UPDATE ... WHERE).
- Coverage required (SPEC §9): JWT valid/invalid/expired (generate ES256 P-256 keys in-test
  with jose `generateKeyPair` + local JWKS via `createLocalJWKSet`); cross-company isolation
  (Company A admin cannot read/write Company B rows — test at the route-handler level with
  stubbed checkAccess); member hitting admin endpoints → 403; webhook signature pass/fail +
  replay (>300s) + duplicate webhook-id idempotency; payment.requires_action recovery_url
  capture; tier limits (free 50 members / 1 track / 10 wins → 402); 0 KV writes on embeds
  (assert the embed handler never touches KV — there is no KV binding; assert response
  headers + that the handler performs zero D1 writes by counting fake-D1 writes).
- All tests must pass: `npm test` exit 0.

## Hard rules for every worker
- Never hardcode a fake Whop app id / API key / webhook secret as real. `WHOP_APP_ID` comes
  from env only; missing → graceful 503.
- Never `fetch` Whop API from the browser. Never put `WHOP_API_KEY` in client code.
- Never add a Cron Trigger, KV namespace, or new D1 database. Never `npm install` a new
  dependency without noting it in BUILD_REPORT (keep the dep list minimal).
- TypeScript strict. `npm run typecheck` must pass. No `any` without a comment.
- Support: hi@omnilert.tech · https://omnilert.tech · https://github.com/omnilertlab.
