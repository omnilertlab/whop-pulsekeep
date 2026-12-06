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
// malformed payload) returns null — the caller keeps its 404 behaviour
// and never fails open or invents a company.

import { WHOP_API_VERSION_DATE, type Env } from "./env";
import type { FetchFn } from "./whop";

export interface RetrievedExperience {
  id: string;
  name: string | null;
  companyId: string;
  companyTitle: string | null;
  companyRoute: string | null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Fetch one experience from Whop. Returns null on any failure — the
 * caller treats that as "cannot resolve", never as a company.
 */
export async function retrieveExperience(
  env: Env,
  experienceId: string,
  fetcher: FetchFn = fetch,
): Promise<RetrievedExperience | null> {
  if (!env.WHOP_API_KEY) return null;
  if (!experienceId) return null;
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
    return null;
  }
  if (!res.ok) return null;
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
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
  if (!companyId) return null;
  return { id, name, companyId, companyTitle, companyRoute };
}
