// Member goal-picker preset (track mismatch fix, 6 Dec 2026).
// Before the fix, POST /goal saved only the goal text and the member's picked
// preset was never sent, so GET /api/experience returned a hardcoded
// "coaching" default for any company with no active track — a member who
// picked Trading & Markets got a Coaching & SaaS checklist. Now the preset
// is stored on member_progress and drives the checklist when the seller has
// no active track; a seller-configured active track still wins.

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany } from "./fake-d1";
import { createApp, type AppDeps } from "../src/worker";
import type { AccessResult } from "../src/server/whop";
import type { Env } from "../src/server/env";

const CUSTOMER: AccessResult = { has_access: true, access_level: "customer" };

function makeEnv(db: FakeD1, overrides: Partial<Env> = {}): Env {
  return {
    DB: db as unknown as D1Database,
    ASSETS: { fetch: async () => new Response("spa", { status: 200 }) } as unknown as Fetcher,
    WHOP_APP_ID: "app_test123",
    WHOP_API_KEY: "test_api_key",
    WHOP_WEBHOOK_SECRET: "whsec_test",
    WHOP_API_VERSION_DATE: "2026-12-04-3",
    WHOP_JWKS_URL: "https://api.whop.com/.well-known/jwks.json",
    WHOP_API_BASE: "https://api.whop.com/api/v1",
    ...overrides,
  };
}

function makeDeps(): AppDeps {
  return {
    verifyUserToken: async (token: string) => {
      if (token === "token-member") return { userId: "member_1" };
      throw new Error("invalid token");
    },
    checkAccess: async () => CUSTOMER,
  };
}

async function seedExperience(db: FakeD1, companyId = "biz_A"): Promise<void> {
  await seedCompany(db, { id: companyId, slug: "company-a", title: "Company A" });
  const now = new Date().toISOString();
  await db
    .prepare("INSERT INTO experiences (id, company_id, title, created_at) VALUES (?, ?, ?, ?)")
    .bind("exp_A", companyId, "Hub", now)
    .run();
}

async function seedActiveTrack(db: FakeD1, preset: string): Promise<void> {
  const now = new Date().toISOString();
  const steps =
    preset === "coaching"
      ? [{ id: "c1", title: "Define the outcome", detail: "", day: 1 }]
      : [{ id: "t1", title: "Set your risk rule", detail: "", day: 1 }];
  await db
    .prepare(
      "INSERT INTO onboarding_tracks (id, company_id, preset, title, steps_json, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind("trk_1", "biz_A", preset, preset === "coaching" ? "Coaching & SaaS" : "Trading & Markets", JSON.stringify(steps), 1, now, now)
    .run();
}

describe("member goal-picker preset", () => {
  it("POST goal with a preset stores it and GET returns that track's steps", async () => {
    const db = new FakeD1();
    await seedExperience(db);
    const app = createApp(makeDeps());
    const env = makeEnv(db);
    const post = await app.request("http://localhost/api/experience/exp_A/goal", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ goal: "Make my first profitable setup", preset: "trading" }),
    }, env);
    expect(post.status).toBe(200);
    expect((await post.json()) as { preset: string }).toMatchObject({ preset: "trading" });

    const get = await app.request("http://localhost/api/experience/exp_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(get.status).toBe(200);
    const body = (await get.json()) as {
      track: { preset: string; title: string; steps_json: string } | null;
    };
    expect(body.track?.preset).toBe("trading");
    expect(body.track?.title).toBe("Trading & Markets");
    const steps = JSON.parse(body.track?.steps_json ?? "[]") as { id: string; title: string }[];
    expect(steps.map((s) => s.id)).toEqual(["t1", "t2", "t3", "t4", "t5", "t6", "t7"]);
    expect(steps[0]?.title).toBe("Set your risk rule");
  });

  it("no preset and no company track returns track null, never a forced coaching default", async () => {
    const db = new FakeD1();
    await seedExperience(db);
    const app = createApp(makeDeps());
    const env = makeEnv(db);
    const get = await app.request("http://localhost/api/experience/exp_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(get.status).toBe(200);
    const body = (await get.json()) as { track: unknown };
    expect(body.track).toBeNull();
  });

  it("a seller-configured active track wins over the member's preset", async () => {
    const db = new FakeD1();
    await seedExperience(db);
    await seedActiveTrack(db, "coaching");
    const app = createApp(makeDeps());
    const env = makeEnv(db);
    const post = await app.request("http://localhost/api/experience/exp_A/goal", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ goal: "Make my first profitable setup", preset: "trading" }),
    }, env);
    expect(post.status).toBe(200);
    const get = await app.request("http://localhost/api/experience/exp_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(get.status).toBe(200);
    const body = (await get.json()) as {
      track: { preset: string; title: string; steps_json: string } | null;
    };
    expect(body.track?.preset).toBe("coaching");
    expect(body.track?.title).toBe("Coaching & SaaS");
    const steps = JSON.parse(body.track?.steps_json ?? "[]") as { id: string }[];
    expect(steps.map((s) => s.id)).toEqual(["c1"]);
  });

  it("POST goal with an invalid preset returns 400", async () => {
    const db = new FakeD1();
    await seedExperience(db);
    const app = createApp(makeDeps());
    const env = makeEnv(db);
    const post = await app.request("http://localhost/api/experience/exp_A/goal", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ goal: "launch", preset: "not-a-track" }),
    }, env);
    expect(post.status).toBe(400);
    expect((await post.json()) as { error: string }).toMatchObject({ error: "invalid_preset" });
  });

  it("POST goal without a preset still works and leaves the track unset", async () => {
    const db = new FakeD1();
    await seedExperience(db);
    const app = createApp(makeDeps());
    const env = makeEnv(db);
    const post = await app.request("http://localhost/api/experience/exp_A/goal", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ goal: "launch" }),
    }, env);
    expect(post.status).toBe(200);
    const get = await app.request("http://localhost/api/experience/exp_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    const body = (await get.json()) as { track: unknown };
    expect(body.track).toBeNull();
  });
});
