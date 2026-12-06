// Tier tests (SPEC §9): free 50 members / 1 track / 10 wins → 402 graceful;
// Pro $29 / Scale $69 pricing (Yuto-approved; supersedes $39/$99 draft).

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany, seedMember, seedWin } from "./fake-d1";
import {
  TIERS,
  canAddTrack,
  canPublishWin,
  canTrackMember,
} from "../src/shared/tiers";
import { canCreateTrack, canSubmitWin, canTrackNewMember } from "../src/server/tiers";
import { createCheckoutConfiguration, planPriceCents } from "../src/server/checkout";
import type { Env } from "../src/server/env";

describe("shared tier defs (single source of truth)", () => {
  it("prices are Free $0 / Pro $29 / Scale $69", () => {
    expect(TIERS.free.price).toBe(0);
    expect(TIERS.pro.price).toBe(29);
    expect(TIERS.scale.price).toBe(69);
  });

  it("free allows 50 members, 1 track, 10 wins", () => {
    expect(canTrackMember("free", 49)).toBe(true);
    expect(canTrackMember("free", 50)).toBe(false);
    expect(canAddTrack("free", 0)).toBe(true);
    expect(canAddTrack("free", 1)).toBe(false);
    expect(canPublishWin("free", 9)).toBe(true);
    expect(canPublishWin("free", 10)).toBe(false);
  });

  it("pro allows 500 members and unlimited tracks/wins", () => {
    expect(canTrackMember("pro", 499)).toBe(true);
    expect(canTrackMember("pro", 500)).toBe(false);
    expect(canAddTrack("pro", 100)).toBe(true);
    expect(canPublishWin("pro", 10_000)).toBe(true);
  });

  it("scale is unlimited everywhere", () => {
    expect(canTrackMember("scale", 100_000)).toBe(true);
    expect(canAddTrack("scale", 100_000)).toBe(true);
    expect(canPublishWin("scale", 100_000)).toBe(true);
  });
});

describe("server DB-count enforcement", () => {
  it("free company with 10 approved wins cannot submit another", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", plan: "free" });
    for (let i = 0; i < 10; i++) {
      await seedWin(db, { id: `win_${i}`, company_id: "biz_A", status: "approved" });
    }
    expect(await canSubmitWin(db as unknown as D1Database, "biz_A")).toBe(false);
  });

  it("free company with 9 approved wins can still submit (pending wins do not count as published)", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", plan: "free" });
    for (let i = 0; i < 9; i++) {
      await seedWin(db, { id: `win_${i}`, company_id: "biz_A", status: "approved" });
    }
    await seedWin(db, { id: "win_pending", company_id: "biz_A", status: "pending" });
    expect(await canSubmitWin(db as unknown as D1Database, "biz_A")).toBe(true);
  });

  it("free company with 1 active track cannot create another", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", plan: "free" });
    const now = new Date().toISOString();
    await db
      .prepare(
        "INSERT INTO onboarding_tracks (id, company_id, preset, title, steps_json, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind("trk_1", "biz_A", "trading", "Trading & Markets", "[]", 1, now, now)
      .run();
    expect(await canCreateTrack(db as unknown as D1Database, "biz_A")).toBe(false);
  });

  it("free company with 50 tracked members cannot track another", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", plan: "free" });
    for (let i = 0; i < 50; i++) {
      await seedMember(db, { company_id: "biz_A", user_id: `user_${i}` });
    }
    expect(await canTrackNewMember(db as unknown as D1Database, "biz_A")).toBe(false);
    expect(await canTrackNewMember(db as unknown as D1Database, "biz_MISSING")).toBe(true);
  });

  it("pro company with 10 wins and 1 track is still under its limits", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_P", plan: "pro" });
    for (let i = 0; i < 10; i++) {
      await seedWin(db, { id: `win_${i}`, company_id: "biz_P", status: "approved" });
    }
    expect(await canSubmitWin(db as unknown as D1Database, "biz_P")).toBe(true);
    expect(await canCreateTrack(db as unknown as D1Database, "biz_P")).toBe(true);
  });
});

describe("checkout pricing", () => {
  it("plan prices in cents are $29 Pro / $69 Scale", () => {
    expect(planPriceCents("pro")).toBe(2900);
    expect(planPriceCents("scale")).toBe(6900);
    expect(planPriceCents("free")).toBe(0);
  });

  it("creates a recurring checkout configuration with the right price + metadata", async () => {
    const db = new FakeD1();
    const env: Env = {
      DB: db as unknown as D1Database,
      ASSETS: { fetch: async () => new Response("spa") } as unknown as Fetcher,
      WHOP_APP_ID: "app_test123",
      WHOP_API_KEY: "test_api_key",
      WHOP_API_VERSION_DATE: "2026-12-04-3",
      WHOP_JWKS_URL: "https://api.whop.com/.well-known/jwks.json",
      WHOP_API_BASE: "https://api.whop.com/api/v1",
    };
    let capturedUrl = "";
    let capturedBody: Record<string, unknown> = {};
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return Response.json({ id: "chc_1", plan: { id: "plan_1" } });
    }) as typeof fetch;

    const result = await createCheckoutConfiguration(env, { plan: "pro", companyId: "biz_A" }, fetcher);
    expect(result).toEqual({ checkout_configuration_id: "chc_1", plan_id: "plan_1" });
    expect(capturedUrl).toBe("https://api.whop.com/api/v1/checkout-configurations");
    const variant = capturedBody.variant as Record<string, unknown>;
    expect(variant.billing_type).toBe("recurring");
    expect(variant.initial_price).toBe(2900);
    expect(variant.currency).toBe("usd");
    expect(capturedBody.metadata).toEqual({ company_id: "biz_A", plan: "pro" });
  });

  it("throws BillingNotConfigured (→ 503) without WHOP_API_KEY", async () => {
    const db = new FakeD1();
    const env: Env = {
      DB: db as unknown as D1Database,
      ASSETS: { fetch: async () => new Response("spa") } as unknown as Fetcher,
      WHOP_APP_ID: "app_test123",
      WHOP_API_VERSION_DATE: "2026-12-04-3",
      WHOP_JWKS_URL: "https://api.whop.com/.well-known/jwks.json",
      WHOP_API_BASE: "https://api.whop.com/api/v1",
    };
    await expect(
      createCheckoutConfiguration(env, { plan: "scale", companyId: "biz_A" }),
    ).rejects.toThrow("WHOP_API_KEY");
  });
});
