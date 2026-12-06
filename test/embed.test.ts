// Public embed tests (SPEC §9): correct cache headers, badge rules,
// zero D1 writes on public reads, zero KV (there is no KV binding — the
// handler touches only SELECTs; asserted via the fake's write counter).

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany, seedWin } from "./fake-d1";
import { createApp } from "../src/worker";
import { handlePublicWins } from "../src/server/embed";
import type { Env } from "../src/server/env";

function makeEnv(db: FakeD1): Env {
  return {
    DB: db as unknown as D1Database,
    ASSETS: { fetch: async () => new Response("spa", { status: 200 }) } as unknown as Fetcher,
    WHOP_APP_ID: "app_test123",
    WHOP_API_VERSION_DATE: "2026-12-04-3",
    WHOP_JWKS_URL: "https://api.whop.com/.well-known/jwks.json",
    WHOP_API_BASE: "https://api.whop.com/api/v1",
  };
}

describe("public wins wall", () => {
  it("returns approved wins only, with the PulseKeep badge on Free", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", plan: "free", white_label: 0 });
    await seedWin(db, { id: "win_ok", company_id: "biz_A", status: "approved", title: "Closed my first deal" });
    await seedWin(db, { id: "win_pending", company_id: "biz_A", status: "pending", title: "Not yet approved" });
    await seedWin(db, { id: "win_rejected", company_id: "biz_A", status: "rejected", title: "Rejected" });
    const env = makeEnv(db);

    db.resetCounts();
    const res = await handlePublicWins(env, "company-a");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=60, s-maxage=600");
    const body = (await res.json()) as {
      company: { slug: string; title: string; white_label: boolean };
      wins: { title: string }[];
      badge: boolean;
    };
    expect(body.company.slug).toBe("company-a");
    expect(body.wins).toHaveLength(1);
    expect(body.wins[0]?.title).toBe("Closed my first deal");
    expect(body.badge).toBe(true);
    // Zero D1 writes on a public read — and reads happened (proves the
    // handler actually ran against the DB instead of short-circuiting).
    expect(db.writeCount).toBe(0);
    expect(db.readCount).toBeGreaterThan(0);
  });

  it("Scale white-label removes the badge", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_S", slug: "scale-co", plan: "scale", white_label: 1 });
    const env = makeEnv(db);
    db.resetCounts();
    const res = await handlePublicWins(env, "scale-co");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { badge: boolean; company: { white_label: boolean } };
    expect(body.badge).toBe(false);
    expect(body.company.white_label).toBe(true);
    expect(db.writeCount).toBe(0);
  });

  it("unknown slug is 404 and the demo slug is never served from the real API", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a" });
    const env = makeEnv(db);
    db.resetCounts();
    expect((await handlePublicWins(env, "no-such-company")).status).toBe(404);
    expect((await handlePublicWins(env, "demo")).status).toBe(404);
    expect(db.writeCount).toBe(0);
  });

  it("serves through the worker route with cache headers and no auth", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a" });
    await seedWin(db, { id: "win_1", company_id: "biz_A", status: "approved" });
    const app = createApp();
    const env = makeEnv(db);
    db.resetCounts();
    const res = await app.request("http://localhost/api/public/wins/company-a", {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=60, s-maxage=600");
    const body = (await res.json()) as { wins: unknown[] };
    expect(body.wins).toHaveLength(1);
    expect(db.writeCount).toBe(0);
  });

  it("repeated public reads never write (no view counters, no KV)", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a" });
    await seedWin(db, { id: "win_1", company_id: "biz_A", status: "approved" });
    const env = makeEnv(db);
    db.resetCounts();
    for (let i = 0; i < 5; i++) {
      const res = await handlePublicWins(env, "company-a");
      expect(res.status).toBe(200);
    }
    expect(db.writeCount).toBe(0);
  });
});
