// Cross-company isolation tests (SPEC §9) at the route-handler level with
// stubbed checkAccess: Company A admin can never read/write Company B rows,
// members hitting admin endpoints get 403, and a down access check is 503
// (never a fail-closed 403).

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany, seedMember, seedWin } from "./fake-d1";
import { createApp, type AppDeps } from "../src/worker";
import { AccessCheckUnavailable, type AccessResult } from "../src/server/whop";
import type { Env } from "../src/server/env";

type AccessMap = Record<string, AccessResult>;

const ADMIN_A: AccessResult = { has_access: true, access_level: "admin" };
const ADMIN_B: AccessResult = { has_access: true, access_level: "admin" };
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

/**
 * Stubbed auth: token value selects the user.
 * - "token-admin-a" → admin of Company A; "token-admin-b" → admin of B;
 * - "token-member" → a customer member; anything else → 401.
 * Stubbed checkAccess: keyed on `${userId}:${resourceId}`.
 */
function makeDeps(accessMap: AccessMap, opts: { accessDown?: boolean } = {}): AppDeps {
  return {
    verifyUserToken: async (token: string) => {
      if (token === "token-admin-a") return { userId: "admin_A" };
      if (token === "token-admin-b") return { userId: "admin_B" };
      if (token === "token-member") return { userId: "member_1" };
      throw new Error("invalid token");
    },
    checkAccess: async (_env: Env, userId: string, resourceId: string) => {
      if (opts.accessDown) throw new AccessCheckUnavailable("down");
      return accessMap[`${userId}:${resourceId}`] ?? NO_ACCESS;
    },
    // The dashboard GET now syncs the company's experiences from Whop on
    // load (fresh-install activation). These tests never need the live API,
    // so answer the list with zero experiences instead of hitting the network.
    fetchFn: (async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
  };
}

async function seedTwoCompanies(db: FakeD1): Promise<void> {
  await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A", plan: "free" });
  await seedCompany(db, { id: "biz_B", slug: "company-b", title: "Company B", plan: "pro" });
  await seedMember(db, { company_id: "biz_A", user_id: "member_1" });
  await seedWin(db, { id: "win_A1", company_id: "biz_A", user_id: "member_1", status: "pending" });
  await seedWin(db, { id: "win_B1", company_id: "biz_B", user_id: "member_2", status: "pending" });
  const now = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO risk_events (id, company_id, user_id, kind, amount_cents, currency, recovery_url, decline_code, failure_message, status, source_event_id, created_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind("risk_B1", "biz_B", "member_2", "payment_failed", 2900, "usd", null, "card_declined", null, "open", "msg_1", now, null)
    .run();
}

const BASE_ACCESS: AccessMap = {
  "admin_A:biz_A": ADMIN_A,
  "admin_B:biz_B": ADMIN_B,
  "member_1:biz_A": CUSTOMER,
  "member_1:exp_A": CUSTOMER,
  "admin_A:exp_A": CUSTOMER,
};

describe("cross-company isolation", () => {
  it("Company A admin reads their own dashboard but not Company B's", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);

    const own = await app.request("http://localhost/api/dashboard/biz_A", {
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(own.status).toBe(200);
    const ownBody = (await own.json()) as { company: { id: string }; wins_pending: unknown[] };
    expect(ownBody.company.id).toBe("biz_A");
    expect(ownBody.wins_pending).toHaveLength(1);

    const other = await app.request("http://localhost/api/dashboard/biz_B", {
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(other.status).toBe(403);
  });

  it("Company A admin cannot approve Company B's win", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);

    // Admin A has no access to biz_B at all → 403 before any row is touched.
    const res = await app.request("http://localhost/api/dashboard/biz_B/wins/win_B1/approve", {
      method: "POST",
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(res.status).toBe(403);
    expect(db.rows("verified_wins").find((w) => w.id === "win_B1")?.status).toBe("pending");
  });

  it("Company A admin cannot dismiss Company B's risk or create tracks there", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);

    const dismiss = await app.request("http://localhost/api/dashboard/biz_B/risk/risk_B1/dismiss", {
      method: "POST",
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(dismiss.status).toBe(403);
    expect(db.rows("risk_events")[0]?.status).toBe("open");

    const track = await app.request("http://localhost/api/dashboard/biz_B/tracks", {
      method: "POST",
      headers: { "x-whop-user-token": "token-admin-a", "Content-Type": "application/json" },
      body: JSON.stringify({ preset: "trading" }),
    }, env);
    expect(track.status).toBe(403);
    expect(db.rows("onboarding_tracks")).toHaveLength(0);
  });

  it("member hitting admin endpoints gets 403", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);

    const dash = await app.request("http://localhost/api/dashboard/biz_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(dash.status).toBe(403);

    const approve = await app.request("http://localhost/api/dashboard/biz_A/wins/win_A1/approve", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(approve.status).toBe(403);
    expect(db.rows("verified_wins").find((w) => w.id === "win_A1")?.status).toBe("pending");

    const csv = await app.request("http://localhost/api/dashboard/biz_A/export.csv", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(csv.status).toBe(403);
  });

  it("member with experience access can load their experience; without access 403", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    // Experience exp_A belongs to biz_A; member_1 has customer access to it.
    const now = new Date().toISOString();
    await db
      .prepare("INSERT INTO experiences (id, company_id, title, created_at) VALUES (?, ?, ?, ?)")
      .bind("exp_A", "biz_A", "Trading Hub", now)
      .run();
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);

    const ok = await app.request("http://localhost/api/experience/exp_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { company_id: string; goal: unknown };
    expect(body.company_id).toBe("biz_A");

    // Same member, no access to Company B's experience.
    await db
      .prepare("INSERT INTO experiences (id, company_id, title, created_at) VALUES (?, ?, ?, ?)")
      .bind("exp_B", "biz_B", "Other Hub", now)
      .run();
    const denied = await app.request("http://localhost/api/experience/exp_B", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(denied.status).toBe(403);
  });

  it("experience response carries only the member's own open payment-recovery rows", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const now = new Date().toISOString();
    await db
      .prepare("INSERT INTO experiences (id, company_id, title, created_at) VALUES (?, ?, ?, ?)")
      .bind("exp_A", "biz_A", "Trading Hub", now)
      .run();
    const insertRisk =
      "INSERT INTO risk_events (id, company_id, user_id, kind, amount_cents, currency, recovery_url, decline_code, failure_message, status, source_event_id, created_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
    // Own open 3DS row — must appear, with recovery_url intact.
    await db.prepare(insertRisk).bind("risk_A1", "biz_A", "member_1", "requires_action", 2900, "usd", "https://whop.com/recover/abc", null, null, "open", "msg_a1", now, null).run();
    // Another member's row in the same company — must NOT leak.
    await db.prepare(insertRisk).bind("risk_A2", "biz_A", "member_2", "payment_failed", 2900, "usd", null, "card_declined", null, "open", "msg_a2", now, null).run();
    // Own row in another company — must NOT leak.
    await db.prepare(insertRisk).bind("risk_B2", "biz_B", "member_1", "payment_failed", 2900, "usd", null, "card_declined", null, "open", "msg_b2", now, null).run();
    // Own resolved row — must NOT appear.
    await db.prepare(insertRisk).bind("risk_A3", "biz_A", "member_1", "payment_failed", 2900, "usd", null, "card_declined", null, "recovered", "msg_a3", now, now).run();
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);
    const res = await app.request("http://localhost/api/experience/exp_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { risk: { id: string; recovery_url: string | null }[] };
    expect(body.risk).toHaveLength(1);
    expect(body.risk[0].id).toBe("risk_A1");
    expect(body.risk[0].recovery_url).toBe("https://whop.com/recover/abc");
  });

  it("a down access check is 503, never a fail-closed 403", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const app = createApp(makeDeps(BASE_ACCESS, { accessDown: true }));
    const env = makeEnv(db);
    const res = await app.request("http://localhost/api/dashboard/biz_A", {
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toBe("access_check_unavailable");
  });

  it("missing WHOP_APP_ID → 503 app_not_configured; missing token → 401", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const app = createApp(makeDeps(BASE_ACCESS));
    const envNoApp = makeEnv(db, { WHOP_APP_ID: "" });
    const noApp = await app.request("http://localhost/api/me", {
      headers: { "x-whop-user-token": "token-admin-a" },
    }, envNoApp);
    expect(noApp.status).toBe(503);
    expect(((await noApp.json()) as { error: string }).error).toBe("app_not_configured");

    const env = makeEnv(db);
    const noToken = await app.request("http://localhost/api/me", {}, env);
    expect(noToken.status).toBe(401);
    const badToken = await app.request("http://localhost/api/me", {
      headers: { "x-whop-user-token": "token-garbage" },
    }, env);
    expect(badToken.status).toBe(401);
  });

  it("free-tier win limit is a graceful 402 (not 403) on the 11th submit", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    for (let i = 0; i < 10; i++) {
      await seedWin(db, { id: `win_pub_${i}`, company_id: "biz_A", status: "approved" });
    }
    const now = new Date().toISOString();
    await db
      .prepare("INSERT INTO experiences (id, company_id, title, created_at) VALUES (?, ?, ?, ?)")
      .bind("exp_A", "biz_A", "Trading Hub", now)
      .run();
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);
    const res = await app.request("http://localhost/api/experience/exp_A/wins", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ title: "One too many" }),
    }, env);
    expect(res.status).toBe(402);
    expect(((await res.json()) as { error: string; upgrade: string }).upgrade).toBe("pro");
  });

  it("free-tier second track is a graceful 402", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const now = new Date().toISOString();
    await db
      .prepare(
        "INSERT INTO onboarding_tracks (id, company_id, preset, title, steps_json, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind("trk_1", "biz_A", "trading", "Trading & Markets", "[]", 1, now, now)
      .run();
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);
    const res = await app.request("http://localhost/api/dashboard/biz_A/tracks", {
      method: "POST",
      headers: { "x-whop-user-token": "token-admin-a", "Content-Type": "application/json" },
      body: JSON.stringify({ preset: "coaching" }),
    }, env);
    expect(res.status).toBe(402);
  });

  it("CSV export is Scale-only: pro company gets 402", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);
    const res = await app.request("http://localhost/api/dashboard/biz_B/export.csv", {
      headers: { "x-whop-user-token": "token-admin-b" },
    }, env);
    expect(res.status).toBe(402);
  });

  it("checkout without WHOP_API_KEY is 503 billing_not_configured", async () => {
    const db = new FakeD1();
    await seedTwoCompanies(db);
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db, { WHOP_API_KEY: undefined });
    const res = await app.request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "x-whop-user-token": "token-admin-a", "Content-Type": "application/json" },
      body: JSON.stringify({ plan: "pro", company_id: "biz_A" }),
    }, env);
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toBe("billing_not_configured");
  });

  it("/health needs no auth and no DB", async () => {
    const db = new FakeD1();
    const app = createApp(makeDeps(BASE_ACCESS));
    const env = makeEnv(db);
    const res = await app.request("http://localhost/health", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, service: "pulsekeep", version: "0.1.0" });
    expect(db.readCount).toBe(0);
    expect(db.writeCount).toBe(0);
  });
});
