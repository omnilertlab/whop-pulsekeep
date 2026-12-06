// Revenue & viral distribution tests (Subagent 2):
// embed layouts + snippets, rescue messages, proof-card SVG builder,
// seller alert settings (notify.ts) + the new dashboard routes, and the
// Free radar gate's server-side enforcement (402s, masked secrets).

import { describe, expect, it } from "vitest";
import { FakeD1, seedCompany, seedWin } from "./fake-d1";
import { createApp, type AppDeps } from "../src/worker";
import type { AccessResult } from "../src/server/whop";
import type { Env } from "../src/server/env";
import {
  buildEmbedSnippets,
  embedWallUrl,
  parseEmbedLayout,
} from "../src/shared/embedSnippets";
import {
  buildRescueMessage,
  type RescueRiskInput,
} from "../src/shared/rescue";
import {
  buildProofCardSvg,
  wrapText,
} from "../src/client/lib/proofCard";
import {
  MASKED_SECRET,
  alertsAllowed,
  getAlertSettings,
  isValidDiscordWebhookUrl,
  isValidTelegramBotToken,
  maskAlertSettings,
  saveAlertSettings,
  sendRiskNotifications,
  sendTestNotification,
  type AlertSettingsRow,
} from "../src/server/notify";
import type { RiskEventRow } from "../src/server/types";
import type { Win } from "../src/client/lib/api";

const ADMIN_A: AccessResult = { has_access: true, access_level: "admin" };
const ADMIN_B: AccessResult = { has_access: true, access_level: "admin" };
const ADMIN_C: AccessResult = { has_access: true, access_level: "admin" };
const CUSTOMER: AccessResult = { has_access: true, access_level: "customer" };
const NO_ACCESS: AccessResult = { has_access: false, access_level: "no_access" };

type AccessMap = Record<string, AccessResult>;

function makeEnv(db: FakeD1, overrides: Partial<Env> = {}): Env {
  return {
    DB: db as unknown as D1Database,
    ASSETS: { fetch: async () => new Response("spa", { status: 200 }) } as unknown as Fetcher,
    WHOP_APP_ID: "app_test123",
    WHOP_API_KEY: "key_test",
    WHOP_WEBHOOK_SECRET: "whsec_test",
    WHOP_API_VERSION_DATE: "2026-12-04-3",
    WHOP_JWKS_URL: "https://api.whop.com/.well-known/jwks.json",
    WHOP_API_BASE: "https://api.whop.com/api/v1",
    ...overrides,
  };
}

function makeDeps(
  accessMap: AccessMap,
  opts: { fetchFn?: typeof fetch } = {},
): AppDeps {
  return {
    verifyUserToken: async (token: string) => {
      if (token === "token-admin-a") return { userId: "admin_A" };
      if (token === "token-admin-b") return { userId: "admin_B" };
      if (token === "token-admin-c") return { userId: "admin_C" };
      if (token === "token-member") return { userId: "member_1" };
      throw new Error("invalid token");
    },
    checkAccess: async (_env: Env, userId: string, resourceId: string) => {
      return accessMap[`${userId}:${resourceId}`] ?? NO_ACCESS;
    },
    // The dashboard GET syncs the company's experiences from Whop on load
    // (fresh-install activation). Tests that do not inject their own fetch
    // answer the list with zero experiences instead of hitting the network.
    fetchFn:
      opts.fetchFn ??
      ((async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })) as typeof fetch),
  };
}

async function seedCompanies(db: FakeD1): Promise<void> {
  await seedCompany(db, { id: "biz_A", slug: "company-a", title: "Company A", plan: "free" });
  await seedCompany(db, { id: "biz_B", slug: "company-b", title: "Company B", plan: "pro" });
  await seedCompany(db, { id: "biz_C", slug: "company-c", title: "Company C", plan: "scale" });
  await seedWin(db, { id: "win_B1", company_id: "biz_B", user_id: "member_1", status: "approved" });
  await seedWin(db, { id: "win_C1", company_id: "biz_C", user_id: "member_2", status: "approved" });
}

const ACCESS: AccessMap = {
  "admin_A:biz_A": ADMIN_A,
  "admin_B:biz_B": ADMIN_B,
  "admin_C:biz_C": ADMIN_C,
  "member_1:biz_A": CUSTOMER,
  "member_1:biz_B": CUSTOMER,
};

async function req(
  app: ReturnType<typeof createApp>,
  env: Env,
  method: string,
  path: string,
  token: string,
  body?: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await app.request(`http://localhost${path}`, {
    method,
    headers: {
      "x-whop-user-token": token,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }, env);
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = {};
  }
  return { status: res.status, json };
}

// ---- Embed layouts + snippets --------------------------------------------

describe("embed layouts + snippets", () => {
  it("parseEmbedLayout accepts grid/marquee/badge and defaults unknown to grid", () => {
    expect(parseEmbedLayout("?layout=marquee")).toBe("marquee");
    expect(parseEmbedLayout("?layout=badge")).toBe("badge");
    expect(parseEmbedLayout("?layout=grid")).toBe("grid");
    expect(parseEmbedLayout("?layout=bogus")).toBe("grid");
    expect(parseEmbedLayout("")).toBe("grid");
    expect(parseEmbedLayout(null)).toBe("grid");
    expect(parseEmbedLayout("?layout=marquee&foo=1")).toBe("marquee");
  });

  it("embedWallUrl builds the same-origin wall URL for the layout", () => {
    const url = embedWallUrl("https://pulsekeep.yazduniaca.workers.dev", "northside", "marquee");
    expect(url).toBe("https://pulsekeep.yazduniaca.workers.dev/embed/northside?layout=marquee");
    expect(embedWallUrl("https://x.dev/", "a b", "badge")).toContain("/embed/a%20b?layout=badge");
  });

  it("buildEmbedSnippets gives 5 platform snippets; Whop is a link, others are iframes", () => {
    const snippets = buildEmbedSnippets("https://x.dev", "northside", "Northside Trading", "grid");
    expect(snippets).toHaveLength(5);
    expect(snippets.map((s) => s.platform)).toEqual(["whop", "html", "framer", "webflow", "carrd"]);
    const whop = snippets.find((s) => s.platform === "whop");
    expect(whop?.code).toContain("https://x.dev/embed/northside?layout=grid");
    expect(whop?.code).not.toContain("<iframe");
    const html = snippets.find((s) => s.platform === "html");
    expect(html?.code).toContain("<iframe");
    expect(html?.code).toContain('height="720"');
    const marquee = buildEmbedSnippets("https://x.dev", "northside", "Northside", "marquee");
    expect(marquee.find((s) => s.platform === "html")?.code).toContain('height="76"');
    expect(marquee.find((s) => s.platform === "html")?.code).toContain("layout=marquee");
    const badge = buildEmbedSnippets("https://x.dev", "northside", "Northside", "badge");
    expect(badge.find((s) => s.platform === "html")?.code).toContain('height="56"');
  });
});

// ---- Rescue messages -------------------------------------------------------

describe("rescue messages", () => {
  const base: RescueRiskInput = {
    kind: "payment_failed",
    member_display: "Sara",
    amount_cents: 2900,
    currency: "usd",
    recovery_url: "https://whop.com/recover/abc",
    failure_message: "The bank declined this card.",
  };

  it("pre-fills member name, amount and recovery link in plain language", () => {
    const msg = buildRescueMessage(base, "Northside Trading");
    expect(msg).toContain("Sara");
    expect(msg).toContain("$29");
    expect(msg).toContain("https://whop.com/recover/abc");
    expect(msg).toContain("Northside Trading");
    expect(msg).not.toContain("payment.requires_action");
    expect(msg).not.toContain("recovery_url");
    expect(msg).not.toContain("payment_failed");
  });

  it("falls back gracefully without a recovery link or amount", () => {
    const msg = buildRescueMessage(
      { kind: "requires_action", member_display: null, user_id: "user_9", amount_cents: null },
      "Hub",
    );
    expect(msg).toContain("user_9");
    expect(msg).toContain("1-click rescue link");
    expect(msg).not.toContain("undefined");
    expect(msg).not.toContain("null");
  });

  it("writes a different message per kind and nothing for recovered", () => {
    expect(buildRescueMessage({ ...base, kind: "silent_member" }, "Hub")).toContain("checklist");
    expect(buildRescueMessage({ ...base, kind: "cancel_at_period_end" }, "Hub")).toContain("Before it ends");
    expect(buildRescueMessage({ ...base, kind: "trial_ending" }, "Hub")).toContain("trial");
    expect(buildRescueMessage({ ...base, kind: "payment_recovered" }, "Hub")).toBeNull();
  });
});

// ---- Proof cards -----------------------------------------------------------

describe("proof cards", () => {
  const win: Win = {
    id: "win_1",
    member_display: "Sara",
    title: "First green week trading",
    detail: "Closed the week up after three months of practice.",
    amount_cents: 41200,
    currency: "usd",
    tenure_days: 18,
    created_at: "2026-12-01T10:00:00.000Z",
    status: "approved",
  };

  it("wrapText wraps deterministically by character count", () => {
    expect(wrapText("one two three", 7)).toEqual(["one two", "three"]);
    expect(wrapText("", 10)).toEqual([""]);
    expect(wrapText("supercalifragilistic", 5)).toEqual(["super", "calif", "ragil", "istic"]);
  });

  it("buildProofCardSvg carries the win, tenure, amount and hub in both sizes", () => {
    for (const size of ["og", "square"] as const) {
      const svg = buildProofCardSvg(win, { hubName: "Northside Trading", whiteLabel: false }, size);
      expect(svg).toContain("First green week trading");
      expect(svg).toContain("Verified Member · Day 18");
      expect(svg).toContain("$412");
      expect(svg).toContain("Northside Trading");
      expect(svg).toContain("Verified by PulseKeep");
    }
    expect(buildProofCardSvg(win, { hubName: "H", whiteLabel: false }, "og")).toContain('viewBox="0 0 1200 630"');
    expect(buildProofCardSvg(win, { hubName: "H", whiteLabel: false }, "square")).toContain('viewBox="0 0 1080 1080"');
  });

  it("white-label hides the PulseKeep footer; accent is honoured when valid", () => {
    const svg = buildProofCardSvg(win, { hubName: "H", whiteLabel: true, accent: "#7c3aed" }, "og");
    expect(svg).not.toContain("Verified by PulseKeep");
    expect(svg).toContain("#7c3aed");
    const bad = buildProofCardSvg(win, { hubName: "H", whiteLabel: false, accent: "not-a-colour" }, "og");
    expect(bad).toContain("#10B981");
    expect(bad).not.toContain("not-a-colour");
  });

  it("escapes XML in member-supplied text", () => {
    const evil: Win = { ...win, title: "<script>alert(1)</script>", member_display: "A & B" };
    const svg = buildProofCardSvg(evil, { hubName: "H", whiteLabel: false }, "og");
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("A &amp; B");
  });
});

// ---- notify.ts (seller alert destinations) ---------------------------------

describe("notify.ts alert settings", () => {
  it("alertsAllowed gates on TIERS.alerts (free no, pro/scale yes)", () => {
    expect(alertsAllowed("free")).toBe(false);
    expect(alertsAllowed("pro")).toBe(true);
    expect(alertsAllowed("scale")).toBe(true);
  });

  it("validates Discord + Telegram destinations", () => {
    expect(isValidDiscordWebhookUrl("https://discord.com/api/webhooks/123/abc")).toBe(true);
    expect(isValidDiscordWebhookUrl("https://discordapp.com/api/webhooks/123/abc")).toBe(true);
    expect(isValidDiscordWebhookUrl("https://evil.com/api/webhooks/123")).toBe(false);
    expect(isValidDiscordWebhookUrl("javascript:alert(1)")).toBe(false);
    expect(isValidTelegramBotToken("123456:ABC-DEF1234567890abcdefghij12345")).toBe(true);
    expect(isValidTelegramBotToken("not-a-token")).toBe(false);
  });

  it("save + get round-trips; mask hides secrets; masked placeholder keeps them", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_B", plan: "pro" });
    const saved = await saveAlertSettings(db as unknown as D1Database, "biz_B", {
      discord_webhook_url: "https://discord.com/api/webhooks/1/abc",
      telegram_bot_token: "123456:ABC-DEF1234567890abcdefghij12345",
      telegram_chat_id: "-100123",
      risk_alerts_enabled: true,
    });
    expect(saved.company_id).toBe("biz_B");
    const masked = maskAlertSettings(saved);
    expect(masked.discord_webhook_url).toBe(MASKED_SECRET);
    expect(masked.telegram_configured).toBe(true);
    expect(JSON.stringify(masked)).not.toContain("123456:ABC");
    // Saving again with the masked placeholder preserves the stored secrets.
    const again = await saveAlertSettings(db as unknown as D1Database, "biz_B", {
      discord_webhook_url: MASKED_SECRET,
      telegram_bot_token: MASKED_SECRET,
      telegram_chat_id: "-100123",
    });
    expect(again.discord_webhook_url).toBe("https://discord.com/api/webhooks/1/abc");
    expect(again.telegram_bot_token).toBe("123456:ABC-DEF1234567890abcdefghij12345");
  });

  it("rejects bad destinations and half-configured Telegram", async () => {
    const db = new FakeD1();
    await seedCompany(db, { id: "biz_B", plan: "pro" });
    await expect(
      saveAlertSettings(db as unknown as D1Database, "biz_B", { discord_webhook_url: "https://evil.com/hook" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      saveAlertSettings(db as unknown as D1Database, "biz_B", { telegram_bot_token: "123456:ABC-DEF1234567890abcdefghij12345" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      saveAlertSettings(db as unknown as D1Database, "biz_B", { telegram_chat_id: "-100123" }),
    ).rejects.toMatchObject({ status: 400 });
  });

  const risk: RiskEventRow = {
    id: "risk_1",
    company_id: "biz_B",
    user_id: "user_1",
    kind: "payment_failed",
    amount_cents: 2900,
    currency: "usd",
    recovery_url: "https://whop.com/recover/abc",
    decline_code: "card_declined",
    failure_message: "The bank declined this card.",
    status: "open",
    source_event_id: "msg_1",
    created_at: "2026-12-06T08:00:00.000Z",
    resolved_at: null,
  };
  const settings: AlertSettingsRow = {
    company_id: "biz_B",
    discord_webhook_url: "https://discord.com/api/webhooks/1/abc",
    telegram_bot_token: "123456:ABC-DEF1234567890abcdefghij12345",
    telegram_chat_id: "-100123",
    risk_alerts_enabled: 1,
    created_at: "2026-12-06T08:00:00.000Z",
    updated_at: "2026-12-06T08:00:00.000Z",
  };

  it("sendRiskNotifications posts to both destinations and never throws", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    const res = await sendRiskNotifications(settings, "Company B", risk, fetcher);
    expect(res).toEqual({ discord: true, telegram: true });
    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toBe("https://discord.com/api/webhooks/1/abc");
    expect(calls[1]?.url).toContain("api.telegram.org/bot123456:ABC");
    expect(String(JSON.stringify(calls[0]?.body))).toContain("Payment failed");
    expect(String(JSON.stringify(calls[1]?.body))).toContain("1-click rescue");
  });

  it("sendRiskNotifications no-ops when disabled and survives a dead fetcher", async () => {
    const disabled = { ...settings, risk_alerts_enabled: 0 };
    expect(await sendRiskNotifications(disabled, "Company B", risk, async () => {
      throw new Error("boom");
    })).toEqual({ discord: false, telegram: false });
    const throwing = async () => {
      throw new Error("boom");
    };
    expect(await sendRiskNotifications(settings, "Company B", risk, throwing as typeof fetch)).toEqual({
      discord: false,
      telegram: false,
    });
    expect(await sendRiskNotifications(null, "Company B", risk)).toEqual({ discord: false, telegram: false });
  });

  it("sendTestNotification pings configured destinations only", async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    const res = await sendTestNotification(settings, "Company B", fetcher);
    expect(res).toEqual({ discord: true, telegram: true });
    expect(calls).toHaveLength(2);
    expect(await sendTestNotification(null, "Company B", fetcher)).toEqual({ discord: false, telegram: false });
    expect(await getAlertSettings(new FakeD1() as unknown as D1Database, "biz_nope")).toBeNull();
  });
});

// ---- Dashboard routes (alert settings + branding) ---------------------------

describe("alert-settings + branding routes", () => {
  it("GET alert-settings: free 402, member 403, pro 200 masked", async () => {
    const db = new FakeD1();
    await seedCompanies(db);
    const app = createApp(makeDeps(ACCESS));
    const env = makeEnv(db);
    const free = await req(app, env, "GET", "/api/dashboard/biz_A/alert-settings", "token-admin-a");
    expect(free.status).toBe(402);
    expect(free.json.upgrade).toBe("pro");
    const member = await req(app, env, "GET", "/api/dashboard/biz_B/alert-settings", "token-member");
    expect(member.status).toBe(403);
    const pro = await req(app, env, "GET", "/api/dashboard/biz_B/alert-settings", "token-admin-b");
    expect(pro.status).toBe(200);
    expect(pro.json).toEqual({
      discord_webhook_url: null,
      telegram_configured: false,
      telegram_chat_id: null,
      risk_alerts_enabled: true,
    });
  });

  it("POST alert-settings: saves on pro, 400 on bad URL, masked on read", async () => {
    const db = new FakeD1();
    await seedCompanies(db);
    const app = createApp(makeDeps(ACCESS));
    const env = makeEnv(db);
    const bad = await req(app, env, "POST", "/api/dashboard/biz_B/alert-settings", "token-admin-b", {
      discord_webhook_url: "https://evil.com/hook",
    });
    expect(bad.status).toBe(400);
    const ok = await req(app, env, "POST", "/api/dashboard/biz_B/alert-settings", "token-admin-b", {
      discord_webhook_url: "https://discord.com/api/webhooks/1/abc",
      telegram_bot_token: "123456:ABC-DEF1234567890abcdefghij12345",
      telegram_chat_id: "-100123",
    });
    expect(ok.status).toBe(200);
    expect(ok.json.discord_webhook_url).toBe(MASKED_SECRET);
    expect(ok.json.telegram_configured).toBe(true);
    expect(JSON.stringify(ok.json)).not.toContain("123456:ABC");
  });

  it("POST alert-settings/test: 400 with nothing configured, 200 with a stubbed send", async () => {
    const db = new FakeD1();
    await seedCompanies(db);
    const app = createApp(makeDeps(ACCESS));
    const env = makeEnv(db);
    const empty = await req(app, env, "POST", "/api/dashboard/biz_B/alert-settings/test", "token-admin-b");
    expect(empty.status).toBe(400);
    expect(empty.json.error).toBe("alerts_not_configured");

    const calls: string[] = [];
    const fetchFn = (async (url: string) => {
      calls.push(url);
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    const app2 = createApp(makeDeps(ACCESS, { fetchFn }));
    await req(app2, env, "POST", "/api/dashboard/biz_B/alert-settings", "token-admin-b", {
      discord_webhook_url: "https://discord.com/api/webhooks/1/abc",
    });
    const res = await req(app2, env, "POST", "/api/dashboard/biz_B/alert-settings/test", "token-admin-b");
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ discord: true, telegram: false });
    expect(calls).toHaveLength(1);
  });

  it("POST branding: free/pro 402, scale 200 with accent + white-label persisted", async () => {
    const db = new FakeD1();
    await seedCompanies(db);
    const app = createApp(makeDeps(ACCESS));
    const env = makeEnv(db);
    const free = await req(app, env, "POST", "/api/dashboard/biz_A/branding", "token-admin-a", {
      accent: "#7c3aed",
      white_label: true,
    });
    expect(free.status).toBe(402);
    const pro = await req(app, env, "POST", "/api/dashboard/biz_B/branding", "token-admin-b", {
      accent: "#7c3aed",
      white_label: true,
    });
    expect(pro.status).toBe(402);
    expect(pro.json.upgrade).toBe("scale");
    const bad = await req(app, env, "POST", "/api/dashboard/biz_C/branding", "token-admin-c", {
      accent: "purple",
      white_label: true,
    });
    expect(bad.status).toBe(400);
    const ok = await req(app, env, "POST", "/api/dashboard/biz_C/branding", "token-admin-c", {
      accent: "#7c3aed",
      white_label: true,
    });
    expect(ok.status).toBe(200);
    expect(ok.json).toEqual({ accent: "#7c3aed", white_label: true });
    const dash = await req(app, env, "GET", "/api/dashboard/biz_C", "token-admin-c");
    expect(dash.status).toBe(200);
    const company = dash.json.company as Record<string, unknown>;
    expect(company.accent).toBe("#7c3aed");
    expect(company.white_label).toBe(true);
    // Public wall reflects the brand: badge off, accent present.
    const wall = await app.request("http://localhost/api/public/wins/company-c", {}, env);
    expect(wall.status).toBe(200);
    const wallJson = (await wall.json()) as {
      company: { white_label: boolean; accent: string | null };
      badge: boolean;
    };
    expect(wallJson.company.accent).toBe("#7c3aed");
    expect(wallJson.company.white_label).toBe(true);
    expect(wallJson.badge).toBe(false);
  });
});
