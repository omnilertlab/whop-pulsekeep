// Whop checkAccess: GET /api/v1/users/{id}/access/{resource_id}.
// Docs-verified: returns {has_access, access_level} where access_level is
// "customer" | "admin" | "no_access". Pin Api-Version-Date 2026-12-04-3.

import { WHOP_API_VERSION_DATE, type Env } from "./env";

export type AccessLevel = "customer" | "admin" | "no_access";

export interface AccessResult {
  has_access: boolean;
  access_level: AccessLevel;
}

/** The access check itself is unavailable (no API key, or Whop errored). */
export class AccessCheckUnavailable extends Error {
  constructor(message = "Whop access check unavailable") {
    super(message);
    this.name = "AccessCheckUnavailable";
  }
}

export type FetchFn = typeof fetch;

/**
 * Injectable fetcher for tests. Without WHOP_API_KEY we throw
 * AccessCheckUnavailable — routes must answer 503, never fail closed
 * as "no access" (403) when the check itself is down.
 */
export async function checkAccess(
  env: Env,
  userId: string,
  resourceId: string,
  fetcher: FetchFn = fetch,
): Promise<AccessResult> {
  if (!env.WHOP_API_KEY) throw new AccessCheckUnavailable("WHOP_API_KEY is not configured");
  const base = (env.WHOP_API_BASE || "https://api.whop.com/api/v1").replace(/\/$/, "");
  const url = `${base}/users/${encodeURIComponent(userId)}/access/${encodeURIComponent(resourceId)}`;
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
    throw new AccessCheckUnavailable("Whop API request failed");
  }
  if (!res.ok) throw new AccessCheckUnavailable(`Whop access check failed: HTTP ${res.status}`);
  const data = (await res.json()) as { has_access?: unknown; access_level?: unknown };
  return {
    has_access: data.has_access === true,
    access_level: (data.access_level as AccessLevel) ?? "no_access",
  };
}

/** Experience routes: any valid membership (has_access) is enough. */
export function isExperienceAllowed(result: AccessResult): boolean {
  return result.has_access;
}

/** Dashboard routes: only account team members (admin). */
export function isDashboardAdmin(result: AccessResult): boolean {
  return result.has_access && result.access_level === "admin";
}
