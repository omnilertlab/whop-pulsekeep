// Retrieve an experience from the Whop API (Current API, v1) so the
// Experience view can resolve its owning company when D1 has no row and
// the iframe URL carries no company_id.
//
// Docs-verified (live OpenAPI spec, https://api.whop.com/api/v1/openapi.json,
// crawled 2026-12-06): GET /experiences/{id}, operationId retrieveExperience
// — "Retrieves the details of an existing experience." — security
// bearerAuth: [] (no scope required). The Experience schema's `company`
// object is required: "The company that owns this experience." with
// `id` (biz_...), `title`, `route`.
//
// Total function: any failure (no API key, non-OK status, network error,
// malformed payload) returns {ok: false, reason} — the caller keeps its
// 404 behaviour and never fails open or invents a company.
//
// LIVE-PROVEN 6 Dec 2026: GET /experiences/{id} 404s for product-gated
// (non-public) experiences and returns 200 for the SAME experience once
// it is Public (flip test + D1 row cached 10:21:50 UTC). The single-get
// is therefore NOT a reliable resolver for private hubs. The robust
// path (below) lists the app's installations and then the account-scoped
// experiences list, which resolves private hubs without depending on
// the legacy single-get.
//
// LIVE-PROVEN 6 Dec 2026 (second failure): GET /app_installations with
// the App key returns 403 — the endpoint requires one of
// developer:app_installation:read, company:basic:read or
// developer:basic:read (live OpenAPI spec), none of which is among the
// app's 7 granted permissions. So the installations fallback can only
// work with a Company key; with the App key it fails closed and the
// resolver falls back to the D1 row.
//
// FRESH-INSTALL FINDING (6 Dec 2026, live-proven): no webhook writes the
// D1 row on a fresh install — app_installation.created carries no
// experience_id and only member.created/updated do, firing only after a
// member joins. And NO server-side lookup can link a product-gated hub
// before that: GET /experiences/{id} 404s for gated hubs, GET /experiences
// (list) SUCCEEDS but returns an empty array for them (live-proven via the
// dashboard activation line, 6 Dec 2026), GET /app_installations 403s (the
// App key lacks the scopes), checkAccess returns only {has_access,
// access_level}, and the verified JWT carries only aud/exp/iat/iss/sub
// (live-proven via a keys-only diagnostic, 6 Dec 2026) — no company or
// experience claim. The Experience path accepts only [experienceId] and
// [restPath] (docs), so no company placeholder either. The dashboard sync
// (below) still caches every PUBLIC experience it can list, and the member
// webhooks remain the real resolver for gated hubs (any event carrying
// experience_id upserts the row — see webhooks.ts + webhooks.test.ts). An
// unmapped Experience therefore renders a guided setup card that says so
// plainly (Experience.tsx) instead of promising a Dashboard action that
// cannot link it.

import { WHOP_API_VERSION_DATE, type Env } from "./env";
import { upsertExperience } from "./db";
import type { FetchFn } from "./whop";

export interface RetrievedExperience {
  id: string;
  name: string | null;
  companyId: string;
  companyTitle: string | null;
  companyRoute: string | null;
}

/**
 * Lookup outcome. On failure `reason` is a safe human-readable message
 * (HTTP status only, never key material) so the route can surface WHY
 * resolution failed in its 404 body — the iframe client displays that
 * message, which is the only observability the live iframe gives us.
 * Added 6 Dec 2026 while diagnosing a persistent live 404.
 */
export type RetrieveResult =
  | { ok: true; experience: RetrievedExperience }
  | { ok: false; reason: string };

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Fetch one experience from Whop. Never throws and never invents a
 * company: every failure mode returns {ok: false, reason} so the caller
 * can report the cause instead of a bare 404.
 */
export async function retrieveExperience(
  env: Env,
  experienceId: string,
  fetcher: FetchFn = fetch,
): Promise<RetrieveResult> {
  if (!env.WHOP_API_KEY) return { ok: false, reason: "Whop API key is not configured." };
  if (!experienceId) return { ok: false, reason: "No experience id was provided." };
  const base = (env.WHOP_API_BASE || "https://api.whop.com/api/v1").replace(/\/$/, "");
  const url = `${base}/experiences/${encodeURIComponent(experienceId)}`;
  let res: Response;
  try {
    res = await fetcher(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${env.WHOP_API_KEY}`,
        "Api-Version-Date": env.WHOP_API_VERSION_DATE || WHOP_API_VERSION_DATE,
      },
    });
  } catch {
    return { ok: false, reason: "Whop API lookup failed (network error)." };
  }
  if (!res.ok) return { ok: false, reason: `Whop API lookup failed (HTTP ${res.status}).` };
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return { ok: false, reason: "Whop API returned an unexpected response." };
  }
  if (!isRecord(data)) return { ok: false, reason: "Whop API returned an unexpected response." };
  const id = asString(data.id) ?? experienceId;
  const name = asString(data.name);
  const company = data.company;
  // Spec shape: company is a required object {id, title, route}. Accept a
  // bare string id defensively (alternate serialization), nothing else.
  let companyId: string | null = null;
  let companyTitle: string | null = null;
  let companyRoute: string | null = null;
  if (typeof company === "string") {
    companyId = company.length > 0 ? company : null;
  } else if (isRecord(company)) {
    companyId = asString(company.id);
    companyTitle = asString(company.title);
    companyRoute = asString(company.route);
  }
  if (!companyId) return { ok: false, reason: "Whop API returned an unexpected response." };
  return { ok: true, experience: { id, name, companyId, companyTitle, companyRoute } };
}

export interface InstallationAccount {
  id: string;
  title: string | null;
}

export type InstallationsResult =
  | { ok: true; accounts: InstallationAccount[] }
  | { ok: false; reason: string };

/**
 * List the accounts that installed this app. An App API key lists every
 * installation by passing app_id (spec: "The developer of an app lists
 * every installation of it by passing app_id"). First page only
 * (first=100); installations beyond that are not consulted.
 */
export async function listAppInstallations(
  env: Env,
  fetcher: FetchFn = fetch,
): Promise<InstallationsResult> {
  if (!env.WHOP_API_KEY) return { ok: false, reason: "Whop API key is not configured." };
  if (!env.WHOP_APP_ID) return { ok: false, reason: "Whop app id is not configured." };
  const base = (env.WHOP_API_BASE || "https://api.whop.com/api/v1").replace(/\/$/, "");
  const url = `${base}/app_installations?app_id=${encodeURIComponent(env.WHOP_APP_ID)}&first=100`;
  let res: Response;
  try {
    res = await fetcher(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${env.WHOP_API_KEY}`,
        "Api-Version-Date": env.WHOP_API_VERSION_DATE || WHOP_API_VERSION_DATE,
      },
    });
  } catch {
    return { ok: false, reason: "Whop installations lookup failed (network error)." };
  }
  if (!res.ok) return { ok: false, reason: `Whop installations lookup failed (HTTP ${res.status}).` };
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return { ok: false, reason: "Whop API returned an unexpected response." };
  }
  if (!isRecord(data) || !Array.isArray(data.data)) {
    return { ok: false, reason: "Whop API returned an unexpected response." };
  }
  const accounts: InstallationAccount[] = [];
  for (const item of data.data) {
    if (!isRecord(item) || !isRecord(item.account)) continue;
    const id = asString(item.account.id);
    if (!id) continue;
    accounts.push({ id, title: asString(item.account.title) });
  }
  return { ok: true, accounts };
}

export interface ListedExperience {
  id: string;
  companyId: string | null;
  companyTitle: string | null;
  name: string | null;
}

export type ListExperiencesResult =
  | { ok: true; experiences: ListedExperience[] }
  | { ok: false; reason: string };

/**
 * List every experience of one account powered by this app.
 * GET /experiences?account_id={biz}&app_id={app} — listExperience,
 * bearerAuth [] (NO scope required, live OpenAPI spec), so it works with
 * the App key where GET /app_installations 403s. Whether the list returns
 * product-gated (non-public) experiences is NOT documented (the docs call
 * the items "PublicExperience") — the live dashboard-sync proof on
 * 6 Dec 2026 decides it; a list that omits them returns ok:true with
 * fewer items, never an error. First page only (first=100).
 */
export async function listAccountExperiences(
  env: Env,
  accountId: string,
  fetcher: FetchFn = fetch,
): Promise<ListExperiencesResult> {
  if (!env.WHOP_API_KEY) return { ok: false, reason: "Whop API key is not configured." };
  if (!env.WHOP_APP_ID) return { ok: false, reason: "Whop app id is not configured." };
  if (!accountId) return { ok: true, experiences: [] };
  const base = (env.WHOP_API_BASE || "https://api.whop.com/api/v1").replace(/\/$/, "");
  const url =
    `${base}/experiences?account_id=${encodeURIComponent(accountId)}` +
    `&app_id=${encodeURIComponent(env.WHOP_APP_ID)}&first=100`;
  let res: Response;
  try {
    res = await fetcher(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${env.WHOP_API_KEY}`,
        "Api-Version-Date": env.WHOP_API_VERSION_DATE || WHOP_API_VERSION_DATE,
      },
    });
  } catch {
    return { ok: false, reason: "Whop experiences lookup failed (network error)." };
  }
  if (!res.ok) return { ok: false, reason: `Whop experiences lookup failed (HTTP ${res.status}).` };
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return { ok: false, reason: "Whop API returned an unexpected response." };
  }
  if (!isRecord(data) || !Array.isArray(data.data)) {
    return { ok: false, reason: "Whop API returned an unexpected response." };
  }
  const experiences: ListedExperience[] = [];
  for (const item of data.data) {
    if (!isRecord(item)) continue;
    const id = asString(item.id);
    if (!id) continue;
    const company = isRecord(item.company) ? item.company : null;
    experiences.push({
      id,
      companyId: company ? asString(company.id) : null,
      companyTitle: company ? asString(company.title) : null,
      name: asString(item.name),
    });
  }
  return { ok: true, experiences };
}

export interface SyncExperiencesResult {
  /** Rows written to D1. */
  synced: number;
  /** Whether the Whop list call itself succeeded. */
  listOk: boolean;
  /** Safe failure reason (HTTP status only, never key material), else null. */
  reason: string | null;
  /** Experience ids the list returned (for the dashboard activation line). */
  listedIds: string[];
}

/**
 * Cache every experience → company mapping for one account in D1.
 * The Seller Dashboard calls this on load (it knows its companyId from the
 * URL). Live-proven 6 Dec 2026: the list returns PUBLIC experiences only —
 * a product-gated hub never appears, so this cannot heal a gated fresh
 * install (the member webhooks are the real resolver there). It still
 * links public hubs, and the outcome is returned so the dashboard can
 * show whether the list worked. Best-effort by design: any failure
 * returns listOk:false / synced:0 and never throws, so a failed list never
 * blocks the dashboard.
 */
export async function syncAccountExperiences(
  env: Env,
  accountId: string,
  fetcher: FetchFn = fetch,
): Promise<SyncExperiencesResult> {
  try {
    const listed = await listAccountExperiences(env, accountId, fetcher);
    if (!listed.ok) return { synced: 0, listOk: false, reason: listed.reason, listedIds: [] };
    let synced = 0;
    for (const exp of listed.experiences) {
      await upsertExperience(env.DB, {
        id: exp.id,
        company_id: exp.companyId ?? accountId,
        title: exp.name,
      });
      synced += 1;
    }
    return {
      synced,
      listOk: true,
      reason: null,
      listedIds: listed.experiences.map((e) => e.id),
    };
  } catch {
    return { synced: 0, listOk: false, reason: "Whop experiences lookup failed (network error).", listedIds: [] };
  }
}

export interface FoundExperience {
  companyId: string;
  companyTitle: string | null;
  name: string | null;
}

export type FindExperienceResult =
  | { ok: true; found: FoundExperience | null }
  | { ok: false; reason: string };

/**
 * Find one experience inside one account's app-powered list.
 * GET /experiences?account_id={biz}&app_id={app} — the list is
 * account-scoped, so a match confirms the owning company even when the
 * experience is product-gated (non-public) and the legacy single-get
 * 404s. First page only (first=100). A found item's own company object
 * is authoritative; the account filter is the search scope.
 */
export async function findExperienceInAccount(
  env: Env,
  accountId: string,
  experienceId: string,
  fetcher: FetchFn = fetch,
): Promise<FindExperienceResult> {
  if (!accountId || !experienceId) return { ok: true, found: null };
  const listed = await listAccountExperiences(env, accountId, fetcher);
  if (!listed.ok) return { ok: false, reason: listed.reason };
  for (const item of listed.experiences) {
    if (item.id !== experienceId) continue;
    const companyId = item.companyId;
    if (!companyId) continue;
    return {
      ok: true,
      found: {
        companyId,
        companyTitle: item.companyTitle,
        name: item.name,
      },
    };
  }
  return { ok: true, found: null };
}
