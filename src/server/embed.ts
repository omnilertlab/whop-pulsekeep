// Public Verified Wins Wall — read-only by design.
// ZERO D1 writes, ZERO KV: only SELECTs, served through the Cloudflare
// Cache API by the worker route (Cache-Control: public, max-age=60, s-maxage=600).

import { getCompanyBySlug, listApprovedWins } from "./db";
import type { Env } from "./env";

export const PUBLIC_WINS_CACHE_CONTROL = "public, max-age=60, s-maxage=600";

export interface PublicWin {
  id: string;
  member_display: string;
  title: string;
  detail: string | null;
  amount_cents: number | null;
  currency: string;
  tenure_days: number;
  created_at: string;
}

export interface PublicWinsBody {
  company: { slug: string; title: string; white_label: boolean; accent: string | null };
  wins: PublicWin[];
  badge: boolean;
}

/**
 * Pure handler: reads approved wins for a company slug.
 * Returns null when the company does not exist (worker maps to 404).
 * Performs no writes of any kind.
 */
export async function getPublicWins(env: Env, companySlug: string): Promise<PublicWinsBody | null> {
  // The demo wall is served client-side from fixture data; the real API
  // never serves slug "demo".
  if (companySlug === "demo") return null;
  const company = await getCompanyBySlug(env.DB, companySlug);
  if (!company) return null;
  const wins = await listApprovedWins(env.DB, company.id);
  const whiteLabel = company.white_label === 1;
  return {
    // [revenue] accent is the Scale seller's brand colour (null = emerald default).
    company: { slug: company.slug, title: company.title, white_label: whiteLabel, accent: company.accent ?? null },
    wins: wins.map((w) => ({
      id: w.id,
      member_display: w.member_display,
      title: w.title,
      detail: w.detail,
      amount_cents: w.amount_cents,
      currency: w.currency,
      tenure_days: w.tenure_days,
      created_at: w.created_at,
    })),
    badge: !whiteLabel,
  };
}

/** Full HTTP response for GET /api/public/wins/:companySlug. */
export async function handlePublicWins(env: Env, companySlug: string): Promise<Response> {
  const body = await getPublicWins(env, companySlug);
  if (!body) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  return Response.json(body, {
    headers: { "Cache-Control": PUBLIC_WINS_CACHE_CONTROL },
  });
}
