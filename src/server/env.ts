// PulseKeep server env — see CONTRACT.md. All Whop secrets come from env only;
// a missing WHOP_APP_ID must degrade to a graceful 503, never a crash.

export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  WHOP_APP_ID: string; // app_... ; empty in dev → auth endpoints return 503 "app_not_configured"
  WHOP_API_KEY?: string;
  WHOP_WEBHOOK_SECRET?: string; // ws_...
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string; // [WHOP] alerts channel; default -1005765585746 (see alerts.ts)
  WHOP_API_VERSION_DATE: string; // "2026-12-04-3" (wrangler [vars])
  WHOP_JWKS_URL: string; // https://api.whop.com/.well-known/jwks.json
  WHOP_API_BASE: string; // https://api.whop.com/api/v1
  /** TEMPORARY diagnostic (6 Dec 2026): "1" records the verified token's
   * claim KEYS (never values) into D1 on Experience loads, to learn whether
   * the JWT carries company/experience metadata. Remove after reading. */
  PULSEKEEP_DEBUG_TOKEN_CLAIMS?: string;
};

/** API version date pin for every Whop API call (v1 only). */
export const WHOP_API_VERSION_DATE = "2026-12-04-3";

/** Public support contact — the only support email used anywhere in the app. */
export const SUPPORT_EMAIL = "hi@omnilert.tech";
