// Fresh-install Experience resolution (6 Dec 2026).
//
// The gap: no webhook writes the experience → company row on a fresh
// install — app_installation.created carries no experience_id (its payload
// is account + app + installation record only) and only member.created /
// member.updated carry one, firing only after a member joins. So a reviewer
// who opens /experiences/:id first got a raw 404. The fix: (1) loading the
// Seller Dashboard lists the company's experiences (GET /experiences,
// bearerAuth [] — no scope) and caches every mapping in D1 ("1-click
// activation"); (2) the Experience client renders a guided setup card
// instead of the raw error when the experience is unmapped.
//
// These tests simulate a brand-new, un-backfilled experience_id end to end:
// unmapped → 404 experience_not_found (the setup-card signal) → dashboard
// load caches the row → the same experience resolves.

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany } from "./fake-d1";
import { createApp, type AppDeps } from "../src/worker";
import { listAccountExperiences, syncAccountExperiences } from "../src/server/experiences";
import type { AccessResult } from "../src/server/whop";
import type { Env } from "../src/server/env";

const ADMIN: AccessResult = { has_access: true, access_level: "admin" };
const CUSTOMER: AccessResult = { has_access: true, access_level: "customer" };
const NO_ACCESS: AccessResult = { has_access: false, access_level: "no_access" };

function makeEnv(db: FakeD1, overrides: Partial<Env> = {}): Env {
  return {
    DB: db as unknown as D1Database,
    ASSETS: { fetch: async () => new Response("spa", { status: 200 }) } as unknown as Fetcher,
    WHOP_APP_ID: "app_test123",
    WHOP_API_KEY: "test_api_key",
    WHOP_WEBHOOK_SECRET: "ws_test_secret",
    WHOP_API_VERSION_DATE: "2026-12-04-3",
    WHOP_JWKS_URL: "https://api.whop.com/.well-known/jwks.json",
    WHOP_API_BASE: "https://api.whop.com/api/v1",
    ...overrides,
  };
}

function makeDeps(fetchFn?: typeof fetch): AppDeps {
  return {
    verifyUserToken: async (token: string) => {
      if (token === "token-admin-a") return { userId: "admin_A" };
      if (token === "token-member") return { userId: "member_1" };
      throw new Error("invalid token");
    },
    checkAccess: async (_env: Env, userId: string, resourceId: string) => {
      if (userId === "admin_A" && resourceId === "biz_A") return ADMIN;
      if (userId === "member_1" && resourceId === "exp_new") return CUSTOMER;
      return NO_ACCESS;
    },
    fetchFn,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Mock Whop API for a fresh install: the single-get 404s (product-gated),
 * installations 403s (App key lacks the scopes), but the account-scoped
 * experiences list returns the new experience.
 */
function makeFreshInstallFetch(): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/v1/experiences/exp_new") return json({ error: "not_found" }, 404);
    if (url.pathname === "/api/v1/app_installations") return json({ error: "forbidden" }, 403);
    if (url.pathname === "/api/v1/experiences" && url.searchParams.get("account_id") === "biz_A") {
      return json({
        data: [
          { id: "exp_new", company: { id: "biz_A", title: "Company A" }, name: "New Hub" },
          { id: "exp_other", company: { id: "biz_A", title: "Company A" }, name: "Other Hub" },
        ],
      });
    }
    return json({ error: "not_found" }, 404);
  }) as typeof fetch;
}

describe("fresh-install experience resolution", () => {
  it("listAccountExperiences returns every experience of the account", async () => {
    const db = new FakeD1();
    const env = makeEnv(db);
    const res = await listAccountExperiences(env, "biz_A", makeFreshInstallFetch());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.experiences.map((e) => e.id)).toEqual(["exp_new", "exp_other"]);
    expect(res.experiences[0]).toMatchObject({ companyId: "biz_A", name: "New Hub" });
  });

  it("listAccountExperiences reports a 403 instead of throwing", async () => {
    const db = new FakeD1();
    const env = makeEnv(db);
    const forbidden = (async () => json({ error: "forbidden" }, 403)) as typeof fetch;
    const res = await listAccountExperiences(env, "biz_A", forbidden);
    expect(res).toMatchObject({ ok: false, reason: "Whop experiences lookup failed (HTTP 403)." });
  });

  it("listAccountExperiences without an API key reports not configured", async () => {
    const db = new FakeD1();
    const env = makeEnv(db, { WHOP_API_KEY: "" });
    const res = await listAccountExperiences(env, "biz_A", makeFreshInstallFetch());
    expect(res).toMatchObject({ ok: false });
  });

  it("syncAccountExperiences caches the rows and returns the outcome", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const env = makeEnv(db);
    const res = await syncAccountExperiences(env, "biz_A", makeFreshInstallFetch());
    expect(res).toMatchObject({ synced: 2, listOk: true, reason: null });
    expect(res.listedIds).toEqual(["exp_new", "exp_other"]);
    expect(db.rows("experiences")).toHaveLength(2);
    expect(db.rows("experiences")).toContainEqual(
      expect.objectContaining({ id: "exp_new", company_id: "biz_A", title: "New Hub" }),
    );
  });

  it("syncAccountExperiences never throws when the list fails", async () => {
    const db = new FakeD1();
    const env = makeEnv(db);
    const throwing = (async () => {
      throw new Error("boom");
    }) as typeof fetch;
    await expect(syncAccountExperiences(env, "biz_A", throwing)).resolves.toMatchObject({
      synced: 0,
      listOk: false,
    });
    expect(db.rows("experiences")).toHaveLength(0);
  });

  it("a brand-new experience 404s, then resolves after one dashboard load", async () => {
    const db = new FakeD1();
    // Install webhook wrote the company row only — no experiences row.
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const app = createApp(makeDeps(makeFreshInstallFetch()));
    const env = makeEnv(db);

    // 1. Fresh install: the Experience view cannot resolve — the server
    // returns 404 experience_not_found (the client renders the guided
    // setup card for exactly this code, never the raw resolver error).
    const before = await app.request("http://localhost/api/experience/exp_new", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(before.status).toBe(404);
    expect((await before.json()) as { error: string }).toMatchObject({ error: "experience_not_found" });
    expect(db.rows("experiences")).toHaveLength(0);

    // 2. The seller opens the Dashboard tab — 1-click activation: the
    // dashboard lists the company's experiences and caches the mapping.
    // The response carries the activation outcome for the seller.
    const dash = await app.request("http://localhost/api/dashboard/biz_A", {
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(dash.status).toBe(200);
    const dashJson = (await dash.json()) as {
      activation: { synced: number; list_ok: boolean; reason: string | null; listed_ids: string[] };
    };
    expect(dashJson.activation).toMatchObject({ synced: 2, list_ok: true, reason: null });
    expect(dashJson.activation.listed_ids).toEqual(["exp_new", "exp_other"]);
    expect(db.rows("experiences")).toHaveLength(2);

    // 3. The same experience now resolves from D1 — no Whop API call needed.
    const after = await app.request("http://localhost/api/experience/exp_new", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(after.status).toBe(200);
    expect(((await after.json()) as { company_id: string }).company_id).toBe("biz_A");
  });

  it("a failed dashboard sync never blocks the dashboard load", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const forbidden = (async () => json({ error: "forbidden" }, 403)) as typeof fetch;
    const app = createApp(makeDeps(forbidden));
    const env = makeEnv(db);
    const dash = await app.request("http://localhost/api/dashboard/biz_A", {
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(dash.status).toBe(200);
    const dashJson = (await dash.json()) as {
      activation: { synced: number; list_ok: boolean; reason: string | null; listed_ids: string[] };
    };
    expect(dashJson.activation).toMatchObject({ synced: 0, list_ok: false });
    expect(dashJson.activation.reason).toContain("403");
    expect(db.rows("experiences")).toHaveLength(0);
  });

  it("the token-claims diagnostic records only claim KEYS, and only when flagged", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const depsWithPayload: AppDeps = {
      verifyUserToken: async () => ({
        userId: "member_1",
        payload: { sub: "member_1", aud: "app_test123", iss: "urn:whopcom:exp-proxy", company_id: "biz_A" },
      }),
      checkAccess: async () => CUSTOMER,
      fetchFn: makeFreshInstallFetch(),
    };
    const app = createApp(depsWithPayload);

    // Flag off: no debug row is written.
    const off = await app.request("http://localhost/api/experience/exp_new", {
      headers: { "x-whop-user-token": "token-member" },
    }, makeEnv(db));
    expect(off.status).toBe(404);
    expect(db.rows("webhook_receipts")).toHaveLength(0);

    // Flag on: the debug row carries the sorted claim keys — never values.
    const on = await app.request("http://localhost/api/experience/exp_new", {
      headers: { "x-whop-user-token": "token-member" },
    }, makeEnv(db, { PULSEKEEP_DEBUG_TOKEN_CLAIMS: "1" }));
    expect(on.status).toBe(404);
    const debug = db.rows("webhook_receipts");
    expect(debug).toHaveLength(1);
    expect(debug[0]).toMatchObject({ webhook_id: "debug-jwt-claims", event_type: "jwt_claim_keys" });
    expect(JSON.parse(debug[0].account_id as string)).toEqual(["aud", "company_id", "iss", "sub"]);
    expect(debug[0].account_id).not.toContain("biz_A");
  });
});
