// Fresh-install Experience resolution + Day-0 mode (6 Dec 2026).
//
// The gap: no webhook writes the experience → company row on a fresh
// install — app_installation.created carries no experience_id (its payload
// is account + app + installation record only) and only member.created /
// member.updated carry one, firing only after a member joins. So a reviewer
// who opens /experiences/:id first used to get a raw 404. The Day-0 fix
// (6 Dec 2026): once checkAccess passes, an unmapped experience runs in
// Experience-scoped Day-0 mode — the full goal picker, 7-day checklist and
// "Log a win" work immediately, persisted in the day0_* tables keyed by
// experience_id with no company yet. When the first member webhook later
// carries both experience_id and company_id, the rows are attached to that
// company (upsertExperience → attachDay0Rows) so nothing is lost.
//
// These tests simulate a brand-new, un-backfilled experience_id end to end:
// unmapped → 200 Day-0 → goal + checklist + win persisted by experience_id
// → member webhook arrives → rows attached to the company → the same
// experience now resolves company-scoped with the Day-0 work intact.

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany } from "./fake-d1";
import { createApp, type AppDeps } from "../src/worker";
import { attachDay0Rows } from "../src/server/db";
import { listAccountExperiences, syncAccountExperiences } from "../src/server/experiences";
import { processWebhookEvent } from "../src/server/webhooks";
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
      // The seller (admin of biz_A) also has admin access to the hub itself.
      if (userId === "admin_A" && resourceId === "exp_new") return ADMIN;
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

  it("a brand-new experience runs Day-0, then attaches on the first member webhook", async () => {
    const db = new FakeD1();
    // Install webhook wrote the company row only — no experiences row.
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const app = createApp(makeDeps(makeFreshInstallFetch()));
    const env = makeEnv(db);

    // 1. Fresh install: the Experience view runs Day-0 (200, not 404) —
    // no company yet, no goal, no track, no wins. Members never see a
    // dead end; admins get the is_admin flag for the Day-0 note.
    const before = await app.request("http://localhost/api/experience/exp_new", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(before.status).toBe(200);
    const beforeJson = (await before.json()) as {
      day0: boolean; company_id: string | null; company_title: string | null;
      is_admin: boolean; goal: string | null; track: unknown; wins_mine: unknown[]; risk: unknown[];
    };
    expect(beforeJson).toMatchObject({
      day0: true, company_id: null, company_title: null,
      is_admin: false, goal: null, track: null, wins_mine: [], risk: [],
    });
    expect(db.rows("experiences")).toHaveLength(0);
    expect(db.rows("day0_progress")).toHaveLength(1);
    expect(db.rows("day0_progress")[0]).toMatchObject({ experience_id: "exp_new", user_id: "member_1" });

    // The admin view of the same unmapped hub flags is_admin (the note).
    const adminView = await app.request("http://localhost/api/experience/exp_new", {
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(adminView.status).toBe(200);
    expect(((await adminView.json()) as { day0: boolean; is_admin: boolean }).is_admin).toBe(true);

    // 2. Day-0 interaction: goal picker (Trading preset) → checklist
    // Day 1 done → log a win. All persisted by experience_id, no company.
    const goal = await app.request("http://localhost/api/experience/exp_new/goal", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ goal: "Make my first profitable setup", preset: "trading" }),
    }, env);
    expect(goal.status).toBe(200);
    const step = await app.request("http://localhost/api/experience/exp_new/checklist", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ step_id: "t1", done: true }),
    }, env);
    expect(step.status).toBe(200);
    expect(((await step.json()) as { activated_at: string | null }).activated_at).not.toBeNull();
    const win = await app.request("http://localhost/api/experience/exp_new/wins", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ title: "First Day 1 win", detail: "Set my risk rule", amount_cents: 2900 }),
    }, env);
    expect(win.status).toBe(201);
    expect(db.rows("day0_wins")).toHaveLength(1);
    expect(db.rows("day0_wins")[0]).toMatchObject({ experience_id: "exp_new", status: "pending", amount_cents: 2900 });
    expect(db.rows("member_progress")).toHaveLength(0);
    expect(db.rows("verified_wins")).toHaveLength(0);

    // 3. The same experience still renders Day-0, now with the goal,
    // the Trading track (from the member's preset) and the pending win.
    const day0Again = await app.request("http://localhost/api/experience/exp_new", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(day0Again.status).toBe(200);
    const day0Json = (await day0Again.json()) as {
      day0: boolean; goal: string | null;
      checklist: Record<string, string>;
      track: { preset: string } | null;
      wins_mine: { title: string; status: string }[];
    };
    expect(day0Json).toMatchObject({ day0: true, goal: "Make my first profitable setup" });
    expect(day0Json.checklist).toHaveProperty("t1");
    expect(day0Json.track?.preset).toBe("trading");
    expect(day0Json.wins_mine).toHaveLength(1);
    expect(day0Json.wins_mine[0]).toMatchObject({ title: "First Day 1 win", status: "pending" });

    // 4. The first member webhook arrives carrying experience_id + company_id.
    await processWebhookEvent(
      env,
      {
        id: "msg_member_first",
        type: "member.created",
        api_version: "v1",
        account_id: "biz_A",
        data: { user_id: "member_1", experience_id: "exp_new" },
      },
      "msg_member_first",
    );
    expect(db.rows("experiences")).toHaveLength(1);
    expect(db.rows("experiences")[0]).toMatchObject({ id: "exp_new", company_id: "biz_A" });
    // Day-0 rows are attached to the company and gone from the day0 tables.
    // (Two progress rows attach: member_1's, and admin_A's from the admin
    // Day-0 view above — an admin opening the hub also gets a Day-0 row.)
    expect(db.rows("day0_progress")).toHaveLength(0);
    expect(db.rows("day0_wins")).toHaveLength(0);
    expect(db.rows("member_progress")).toHaveLength(2);
    const memberRow = db.rows("member_progress").find((r) => r.user_id === "member_1");
    expect(memberRow).toMatchObject({
      company_id: "biz_A", user_id: "member_1", experience_id: "exp_new",
      goal: "Make my first profitable setup", preset: "trading",
    });
    expect(JSON.parse(memberRow?.checklist_json as string)).toHaveProperty("t1");
    expect(db.rows("verified_wins")).toHaveLength(1);
    expect(db.rows("verified_wins")[0]).toMatchObject({
      company_id: "biz_A", title: "First Day 1 win", status: "pending", amount_cents: 2900,
    });

    // 5. The same experience now resolves company-scoped, with the Day-0
    // work intact — nothing the member did is lost.
    const after = await app.request("http://localhost/api/experience/exp_new", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(after.status).toBe(200);
    const afterJson = (await after.json()) as {
      day0: boolean; company_id: string; goal: string | null;
      checklist: Record<string, string>;
      wins_mine: { title: string }[];
    };
    expect(afterJson).toMatchObject({
      day0: false, company_id: "biz_A", goal: "Make my first profitable setup",
    });
    expect(afterJson.checklist).toHaveProperty("t1");
    expect(afterJson.wins_mine).toHaveLength(1);
    expect(afterJson.wins_mine[0]?.title).toBe("First Day 1 win");
  });

  it("a dashboard load also attaches Day-0 rows (sync writes the mapping)", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const app = createApp(makeDeps(makeFreshInstallFetch()));
    const env = makeEnv(db);
    // Member works in Day-0 first.
    await app.request("http://localhost/api/experience/exp_new/goal", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ goal: "Get my first sale from the new page", preset: "ecommerce" }),
    }, env);
    expect(db.rows("day0_progress")).toHaveLength(1);
    // The seller opens the Dashboard tab — the sync lists the company's
    // experiences and caches the mapping; the attach rides on upsertExperience.
    const dash = await app.request("http://localhost/api/dashboard/biz_A", {
      headers: { "x-whop-user-token": "token-admin-a" },
    }, env);
    expect(dash.status).toBe(200);
    const dashJson = (await dash.json()) as {
      activation: { synced: number; list_ok: boolean; listed_ids: string[] };
    };
    expect(dashJson.activation).toMatchObject({ synced: 2, list_ok: true });
    expect(dashJson.activation.listed_ids).toEqual(["exp_new", "exp_other"]);
    expect(db.rows("day0_progress")).toHaveLength(0);
    expect(db.rows("member_progress")).toHaveLength(1);
    expect(db.rows("member_progress")[0]).toMatchObject({
      company_id: "biz_A", goal: "Get my first sale from the new page", preset: "ecommerce",
    });
  });

  it("attachDay0Rows merges checklists when a company row already exists", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    // Company row already has step c1 done (e.g. the member used the
    // company view first); the Day-0 row has t1 done and a different goal.
    await db
      .prepare(
        "INSERT INTO member_progress (company_id, user_id, experience_id, goal, preset, checklist_json, activated_at, last_seen_at, is_silent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind("biz_A", "member_1", "exp_new", "Company goal", "coaching", JSON.stringify({ c1: "2026-12-06T00:00:00.000Z" }), "2026-12-06T00:00:00.000Z", "2026-12-06T00:00:00.000Z", 0, "2026-12-06T00:00:00.000Z")
      .run();
    await db
      .prepare(
        "INSERT INTO day0_progress (experience_id, user_id, goal, preset, checklist_json, activated_at, last_seen_at, is_silent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind("exp_new", "member_1", "Day-0 goal", "trading", JSON.stringify({ t1: "2026-12-06T01:00:00.000Z" }), "2026-12-06T01:00:00.000Z", "2026-12-06T01:00:00.000Z", 0, "2026-12-06T01:00:00.000Z")
      .run();
    const moved = await attachDay0Rows(db as unknown as D1Database, "exp_new", "biz_A");
    expect(moved).toMatchObject({ progressMoved: 1, winsMoved: 0 });
    expect(db.rows("day0_progress")).toHaveLength(0);
    expect(db.rows("member_progress")).toHaveLength(1);
    const row = db.rows("member_progress")[0] as Record<string, unknown>;
    // Company goal/preset win; checklists are unioned; earliest activation kept.
    expect(row.goal).toBe("Company goal");
    expect(row.preset).toBe("coaching");
    expect(JSON.parse(row.checklist_json as string)).toMatchObject({ c1: expect.any(String), t1: expect.any(String) });
    expect(row.activated_at).toBe("2026-12-06T00:00:00.000Z");
    expect(row.is_silent).toBe(0);
  });

  it("attachDay0Rows is a no-op when nothing is waiting", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const moved = await attachDay0Rows(db as unknown as D1Database, "exp_nothing", "biz_A");
    expect(moved).toMatchObject({ progressMoved: 0, winsMoved: 0 });
    expect(db.rows("member_progress")).toHaveLength(0);
    expect(db.rows("verified_wins")).toHaveLength(0);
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
});
