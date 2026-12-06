# PulseKeep

**Revenue Protection, Member Activation & Verified Social Proof for Whop sellers.**

PulseKeep is a native Whop app by [OmniLertLab](https://omnilert.tech) that helps creators keep the revenue they already earned: activate new members on day one, turn real member results into verified public proof, and rescue payments that would otherwise fail silently.

- **Member Activation** — a 30-second goal picker plus a 7-day Quick-Win Checklist linked to the creator's hub resources, aimed at cutting Day-1–14 refunds by turning buyers into activated members.
- **Verified Wins Wall + Public Embed** — members log milestones tied to real active Whop membership tenure ("Verified Member · Day 18"); creators approve in one click. Public wall at `/embed/:companySlug`, with a "Verified by PulseKeep" badge on the Free tier.
- **Revenue-at-Risk & 3DS Rescue Radar (Pro)** — live Whop webhooks (`payment.failed`, `payment.requires_action` with `recovery_url`, `membership.updated`) feed a Revenue-at-Risk dashboard, with in-app self-serve recovery for affected members and seller rescue playbooks plus Discord / Telegram / webhook alerts. Recoveries are counted only when a member acts after a PulseKeep touch — no estimated savings.

> **Status:** in active development. The production deployment is being stood up; live auth and billing return `503` until real Whop credentials are created in Phase 6 (by design — see below). No installs or revenue to report yet.

**Production:** https://pulsekeep.yazduniaca.workers.dev

## Architecture

Single unified Cloudflare Worker + Static Assets on the same origin (required — the `x-whop-user-token` rides same-origin requests only).

- **Backend:** Hono API on a Cloudflare Worker
- **Frontend:** React 19 + Vite + Tailwind CSS v4, served from the same Worker
- **Database:** Cloudflare D1 `omnilert-whop-db` — tables `companies`, `experiences`, `onboarding_tracks`, `member_progress`, `verified_wins`, `risk_events`, `webhook_receipts`, `entitlements`
- **Auth:** hand-rolled JWT verification with `jose` (ES256, JWKS from `https://api.whop.com/.well-known/jwks.json`); `verifyUserToken` is not present in the current `@whop/sdk`, so it is implemented directly. Never trust client-supplied user ids.
- **Webhooks:** Whop Standard Webhooks v1 only, pinned to API version date `2026-12-04-3`. HMAC-SHA256 over `{webhook-id}.{webhook-timestamp}.{raw_body}` with the raw `ws_…` secret, 5-minute replay window, idempotent dedupe on `webhook-id`.
- **Infra cost:** $0 target. Zero KV writes on public reads (public embed via Cloudflare Cache API). Zero Cloudflare Cron Triggers — event-driven webhooks plus lazy read-time evaluation only.

## Routes

| Route | Description |
|---|---|
| `/` | Product landing page |
| `/demo` | No-login interactive sandbox (isolated from production data) |
| `/experiences/[experienceId]` | Member view |
| `/dashboard/[companyId]` | Seller view |
| `/embed/:companySlug` | Public cached Wins Wall |
| `/api/public/wins/:companySlug` | Public wins API |
| `/api/webhooks/whop` | Whop v1 webhook ingestion |
| `/health` | Health check |

## Pricing

| Tier | Price | Limits |
|---|---|---|
| **Free** | $0/mo | Up to 50 tracked active members, 1 onboarding track, up to 10 published Verified Wins, public Wins Wall with "Verified by PulseKeep" badge |
| **Pro** | $29/mo | Up to 500 active members, unlimited tracks & wins, live Revenue-at-Risk & 3DS `recovery_url` Radar, automated seller risk alerts |
| **Scale** | $69/mo | Unlimited members, custom white-label Wins Wall (removes badge, custom accent), CSV revenue-risk export, multi-track retention playbooks |

## Local setup

```bash
cd apps/pulsekeep
npm install --legacy-peer-deps   # wrangler 4.x wants @cloudflare/workers-types v5; the project pins v4
npm test                          # vitest — 54/54 (JWT, webhooks, tier limits, cross-company isolation)
npm run typecheck                 # tsc strict, exit 0
npm run build                     # vite build → dist/
cp .env.example .dev.vars         # fill in only after Phase 6 creates real Whop credentials
npx wrangler dev --local --port 8787
```

Other useful commands: `npm run db:migrate:local` / `npm run db:migrate:remote` (D1 migrations), `npm run deploy` (`wrangler deploy`).

## Environment variables

Copy `.env.example` to `.dev.vars` for local dev. Production secrets are set via `wrangler secret put` — never committed.

| Variable | Description |
|---|---|
| `WHOP_APP_ID` | Whop app id (`app_…`) — required for the user-token audience check |
| `WHOP_API_KEY` | Server-only Whop API key (never in browser code) |
| `WHOP_WEBHOOK_SECRET` | v1 webhook signing secret (`ws_…`), raw with prefix |
| `TELEGRAM_BOT_TOKEN` | Telegram bot token for seller risk alerts (optional) |
| `WHOP_API_VERSION_DATE` | Pinned to `2026-12-04-3` |

**By design:** until Phase 6 creates a real Whop app id, API key, and webhook secret, authed routes return `503 app_not_configured` and webhook ingestion returns `503`. `/health`, `/`, `/demo`, and `/embed/demo` work without credentials.

## Project structure

```
src/
  worker.ts            # Worker entrypoint, routing
  server/              # env, types, db, auth, whop, tiers, webhooks, checkout, alerts, embed
  client/              # React app: pages (Landing, Demo, Experience, Dashboard, Embed), components, lib
  shared/              # tiers + onboarding presets (single source of truth)
migrations/0001_initial.sql
test/                  # vitest: auth, webhooks, tiers, isolation, embed
public/                # bespoke Shield-derived app icon + favicons (no Whop trademark)
CONTRACT.md            # integration contract (API shapes, auth, webhook semantics)
```

## Links

- OmniLertLab: https://omnilert.tech
- GitHub: https://github.com/omnilertlab
- Support: hi@omnilert.tech
