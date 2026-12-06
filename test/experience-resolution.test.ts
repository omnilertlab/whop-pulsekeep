// Experience → company resolution tests (Experience 404 fix, 6 Dec 2026).
// The resolver order is: D1 experiences row wins → ?company_id= fallback →
// live Whop API lookup (GET /experiences/{id}) cached in D1. The API
// lookup exists because nothing wrote the experiences table before the
// fix, and the Whop iframe URL carries no company_id.

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany } from "./fake-d1";
import { createApp, type AppDeps } from "../src/worker";
import { processWebhookEvent } from "../src/server/webhooks";
import { type AccessResult } from "../src/server/whop";
import type { Env } from "../src/server/env";

const CUSTOMER: AccessResult = { has_access: true, access_level: "customer" };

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
      if (token === "token-member") return { userId: "member_1" };
      throw new Error("invalid token");
    },
    checkAccess: async () => CUSTOMER,
    fetchFn,
  };
}

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

/** Stub Whop API: exp_live resolves, exp_gated 404s on single-get but is
 * found via the installations + account-scoped list fallback, exp_unknown
 * 404s everywhere, exp_boom throws, exp_malformed has no company. */
function makeWhopFetch(calls: FetchCall[]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const u = new URL(url);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (u.pathname === "/api/v1/app_installations") {
      return json({ data: [{ id: "aag_1", account: { id: "biz_GATED", title: "Gated Co" } }] });
    }
    if (u.pathname === "/api/v1/experiences" && u.searchParams.get("account_id") === "biz_GATED") {
      return json({
        data: [
          {
            id: "exp_gated",
            name: "Gated Hub",
            company: { id: "biz_GATED", title: "Gated Co" },
            is_public: false,
          },
        ],
      });
    }
    const id = url.split("/").pop() ?? "";
    if (id === "exp_live") {
      return new Response(
        JSON.stringify({
          id: "exp_live",
          name: "Sandbox Hub",
          company: { id: "biz_LIVE", title: "OmniLert Lab", route: "omnilert-lab" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (id === "exp_malformed") {
      return new Response(JSON.stringify({ id: "exp_malformed", name: "No Company" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (id === "exp_boom") throw new Error("network down");
    return new Response(JSON.stringify({ error: { message: "Resource not found" } }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }) as unknown as typeof fetch;
}

describe("experience → company resolution", () => {
  it("D1 row wins and the Whop API is never called", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const now = new Date().toISOString();
    await db
      .prepare("INSERT INTO experiences (id, company_id, title, created_at) VALUES (?, ?, ?, ?)")
      .bind("exp_A", "biz_A", "Trading Hub", now)
      .run();
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const res = await app.request("http://localhost/api/experience/exp_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, makeEnv(db));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { company_id: string }).company_id).toBe("biz_A");
    expect(calls).toHaveLength(0);
  });

  it("?company_id= fallback resolves without calling the Whop API", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const res = await app.request("http://localhost/api/experience/exp_norow?company_id=biz_A", {
      headers: { "x-whop-user-token": "token-member" },
    }, makeEnv(db));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { company_id: string }).company_id).toBe("biz_A");
    expect(calls).toHaveLength(0);
  });

  it("empty D1 resolves via the Whop API and caches the row + company", async () => {
    const db = new FakeD1();
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const env = makeEnv(db);
    const res = await app.request("http://localhost/api/experience/exp_live", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { company_id: string; company_title: string | null };
    expect(body.company_id).toBe("biz_LIVE");
    expect(body.company_title).toBe("OmniLert Lab");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.whop.com/api/v1/experiences/exp_live");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer test_api_key");
    expect(headers.get("Api-Version-Date")).toBe("2026-12-04-3");
    // Cached: experiences row + minimal company row (slug from the API route).
    expect(db.rows("experiences")).toHaveLength(1);
    expect(db.rows("experiences")[0]).toMatchObject({ id: "exp_live", company_id: "biz_LIVE", title: "Sandbox Hub" });
    expect(db.rows("companies")).toHaveLength(1);
    expect(db.rows("companies")[0]).toMatchObject({ id: "biz_LIVE", slug: "omnilert-lab", title: "OmniLert Lab" });

    // Repeat load hits the D1 cache — no second API call.
    const again = await app.request("http://localhost/api/experience/exp_live", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(again.status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  it("POST routes resolve through the same fallback", async () => {
    const db = new FakeD1();
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const res = await app.request("http://localhost/api/experience/exp_live/goal", {
      method: "POST",
      headers: { "x-whop-user-token": "token-member", "Content-Type": "application/json" },
      body: JSON.stringify({ goal: "launch" }),
    }, makeEnv(db));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ok: boolean; goal: string }).goal).toBe("launch");
    expect(calls).toHaveLength(1);
  });

  it("product-gated experience resolves via installations + list when single-get 404s", async () => {
    const db = new FakeD1();
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const env = makeEnv(db);
    const res = await app.request("http://localhost/api/experience/exp_gated", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { company_id: string; company_title: string | null };
    expect(body.company_id).toBe("biz_GATED");
    expect(body.company_title).toBe("Gated Co");
    // single-get 404 + installations + account-scoped list
    expect(calls).toHaveLength(3);
    expect(calls[1]?.url).toContain("/app_installations?app_id=app_test123");
    expect(calls[2]?.url).toContain("/experiences?account_id=biz_GATED&app_id=app_test123");
    // Cached: experiences row + company row from the list item.
    expect(db.rows("experiences")).toHaveLength(1);
    expect(db.rows("experiences")[0]).toMatchObject({ id: "exp_gated", company_id: "biz_GATED", title: "Gated Hub" });
    expect(db.rows("companies")).toHaveLength(1);
    expect(db.rows("companies")[0]).toMatchObject({ id: "biz_GATED", slug: "gated-co", title: "Gated Co" });

    // Repeat load hits the D1 cache — no further API calls.
    const again = await app.request("http://localhost/api/experience/exp_gated", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(again.status).toBe(200);
    expect(calls).toHaveLength(3);
  });

  it("installations lookup failure is reported in the 404 message", async () => {
    const db = new FakeD1();
    const calls: FetchCall[] = [];
    const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes("/app_installations")) {
        return new Response(JSON.stringify({ error: "forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: { message: "Resource not found" } }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const app = createApp(makeDeps(fetchFn));
    const res = await app.request("http://localhost/api/experience/exp_unknown", {
      headers: { "x-whop-user-token": "token-member" },
    }, makeEnv(db));
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string; message?: string };
    expect(body.error).toBe("experience_not_found");
    expect(body.message).toBe(
      "Whop API lookup failed (HTTP 404). Whop installations lookup failed (HTTP 403). (experience: exp_unknown)",
    );
    expect(calls).toHaveLength(2);
  });

  it("unknown experience stays 404 and writes nothing", async () => {
    const db = new FakeD1();
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const res = await app.request("http://localhost/api/experience/exp_unknown", {
      headers: { "x-whop-user-token": "token-member" },
    }, makeEnv(db));
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string; message?: string };
    expect(body.error).toBe("experience_not_found");
    expect(body.message).toBe("Whop API lookup failed (HTTP 404). (experience: exp_unknown)");
    // single-get 404 + installations + account-scoped list (finds nothing)
    expect(calls).toHaveLength(3);
    expect(db.rows("experiences")).toHaveLength(0);
    expect(db.rows("companies")).toHaveLength(0);
  });

  it("network failure and malformed payload stay 404 and write nothing", async () => {
    const db = new FakeD1();
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const env = makeEnv(db);
    const expected: Record<string, string> = {
      exp_boom: "Whop API lookup failed (network error). (experience: exp_boom)",
      exp_malformed: "Whop API returned an unexpected response. (experience: exp_malformed)",
    };
    for (const id of ["exp_boom", "exp_malformed"]) {
      const res = await app.request(`http://localhost/api/experience/${id}`, {
        headers: { "x-whop-user-token": "token-member" },
      }, env);
      expect(res.status).toBe(404);
      const body = (await res.json()) as { error: string; message?: string };
      expect(body.error).toBe("experience_not_found");
      expect(body.message).toBe(expected[id]);
    }
    expect(db.rows("experiences")).toHaveLength(0);
    expect(db.rows("companies")).toHaveLength(0);
  });

  it("missing WHOP_API_KEY skips the lookup and stays 404", async () => {
    const db = new FakeD1();
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const res = await app.request("http://localhost/api/experience/exp_live", {
      headers: { "x-whop-user-token": "token-member" },
    }, makeEnv(db, { WHOP_API_KEY: undefined }));
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string; message?: string };
    expect(body.error).toBe("experience_not_found");
    expect(body.message).toBe("Whop API key is not configured. (experience: exp_live)");
    expect(calls).toHaveLength(0);
  });

  it("member.created webhook with experience_id caches the experiences row", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A" });
    const env = makeEnv(db);
    await processWebhookEvent(
      env,
      {
        id: "msg_hook_exp",
        type: "member.created",
        api_version: "v1",
        account_id: "biz_A",
        data: { user_id: "user_9", experience_id: "exp_hook" },
      },
      "msg_hook_exp",
    );
    expect(db.rows("experiences")).toHaveLength(1);
    expect(db.rows("experiences")[0]).toMatchObject({ id: "exp_hook", company_id: "biz_A" });
    // And the cached row then resolves the view without an API call.
    const calls: FetchCall[] = [];
    const app = createApp(makeDeps(makeWhopFetch(calls)));
    const res = await app.request("http://localhost/api/experience/exp_hook", {
      headers: { "x-whop-user-token": "token-member" },
    }, env);
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(0);
  });
});
