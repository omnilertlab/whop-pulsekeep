// PulseKeep worker — single unified Cloudflare Worker + Static Assets.
// Hono API (CONTRACT.md) + SPA fallback serving static assets.
// /health needs no auth and writes nothing. Every other /api/* route
// (except /api/public/* and /api/webhooks/*) requires x-whop-user-token.

import { Hono, type Context } from "hono";
import type { JWTPayload } from "jose";
import { AuthError, verifyUserToken } from "./server/auth";
import {
  AccessCheckUnavailable,
  checkAccess,
  isDashboardAdmin,
  isExperienceAllowed,
  type AccessResult,
} from "./server/whop";
import {
  daysSince,
  ensureDay0Progress,
  ensureMemberProgress,
  getActiveTrack,
  getCompanyById,
  getCompanyPlan,
  getDay0Wins,
  getExperience,
  getMemberProgress,
  insertDay0Win,
  listOpenRisk,
  listOpenRiskForMember,
  listPendingWins,
  listTracks,
  newId,
  nowIso,
  slugify,
  upsertCompany,
  upsertExperience,
} from "./server/db";
import { findExperienceInAccount, listAppInstallations, retrieveExperience, syncAccountExperiences } from "./server/experiences";
import { canPublishWin, canAddTrack, getTierUsage, limitsFor, type Plan } from "./server/tiers";
import { PRESETS, type PresetKey } from "./shared/presets";
import { handlePublicWins } from "./server/embed";
import { handleWebhook } from "./server/webhooks";
// [revenue] Seller-configured alert destinations + branding (notify.ts).
// NOTE: webhooks.ts was owned by the monitoring agent during the parallel
// build phase; that ownership guard is retired — parent-authorized edits
// (e.g. the experiences-row cache, 6 Dec 2026) are allowed.
// This file only imports notify.ts helpers; the webhook call site that fires
// sendRiskNotifications lives in webhooks.ts (see MONITORING.md).
import {
  AlertSettingsError,
  alertsAllowed,
  getAlertSettings,
  maskAlertSettings,
  saveAlertSettings,
  sendTestNotification,
} from "./server/notify";
import {
  BillingNotConfigured,
  CheckoutError,
  createCheckoutConfiguration,
} from "./server/checkout";
import type { Env } from "./server/env";
import type { CompanyRow, RiskEventRow, TrackRow, VerifiedWinRow } from "./server/types";

// NOTE: keep this a module-private const — named exports from the worker
// entrypoint are interpreted by workerd as service bindings/handlers, and a
// string export breaks `wrangler dev` (SERVICE_VERSION type error).
const SERVICE_VERSION = "0.1.0";

type AppContext = Context<{ Bindings: Env }>;

export interface AppDeps {
  verifyUserToken?: (token: string, env: Env) => Promise<{ userId: string; payload?: JWTPayload }>;
  checkAccess?: (env: Env, userId: string, resourceId: string) => Promise<AccessResult>;
  fetchFn?: typeof fetch;
}

function jsonError(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status });
}

/** Authenticate an /api/* request. Returns userId + the verified token
 * payload (payload is undefined for test doubles that only return a user). */
async function authenticate(
  c: AppContext,
  deps: AppDeps,
): Promise<{ userId: string; payload?: JWTPayload } | Response> {
  const env = c.env;
  if (!env.WHOP_APP_ID) return jsonError(503, { error: "app_not_configured" });
  const token = c.req.header("x-whop-user-token");
  if (!token) return jsonError(401, { error: "unauthorized" });
  const verify = deps.verifyUserToken ?? ((t: string, e: Env) => verifyUserToken(t, e));
  try {
    const { userId, payload } = await verify(token, env);
    return { userId, payload };
  } catch (err) {
    if (err instanceof AuthError && err.code === "app_not_configured") {
      return jsonError(503, { error: "app_not_configured" });
    }
    return jsonError(401, { error: "unauthorized" });
  }
}

async function runCheckAccess(
  c: AppContext,
  deps: AppDeps,
  userId: string,
  resourceId: string,
): Promise<AccessResult | Response> {
  const check = deps.checkAccess ?? ((e: Env, u: string, r: string) => checkAccess(e, u, r));
  try {
    return await check(c.env, userId, resourceId);
  } catch (err) {
    if (err instanceof AccessCheckUnavailable) {
      return jsonError(503, { error: "access_check_unavailable" });
    }
    throw err;
  }
}

async function readJsonBody(c: AppContext): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await c.req.json();
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolve the company for an experience, in order:
 * 1. the experiences D1 row (written by webhooks / a prior API lookup);
 * 2. the ?company_id= query param the SPA passes;
 * 3. a live Whop API lookup (GET /experiences/{id} → company.id), cached
 *    by writing the experiences row — plus a minimal company row when the
 *    install webhook has not fired yet, so the view is self-healing.
 * Steps 1–2 alone can never resolve a real install: nothing wrote the
 * experiences table before this fix, and the Whop iframe URL carries no
 * company_id. Returns null when the experience cannot be resolved — the
 * caller keeps its 404 behaviour and never invents a company.
 */
async function resolveExperienceCompany(
  c: AppContext,
  experienceId: string,
  deps: AppDeps,
): Promise<{ companyId: string; companyTitle: string | null } | { error: string } | null> {
  const exp = await getExperience(c.env.DB, experienceId);
  if (exp) {
    const company = await getCompanyById(c.env.DB, exp.company_id);
    return { companyId: exp.company_id, companyTitle: company?.title ?? null };
  }
  const companyId = c.req.query("company_id");
  if (companyId) {
    const company = await getCompanyById(c.env.DB, companyId);
    return { companyId, companyTitle: company?.title ?? null };
  }
  const retrieved = await retrieveExperience(c.env, experienceId, deps.fetchFn);
  if (retrieved.ok) {
    const { companyId: liveCompanyId, companyTitle: liveTitle, companyRoute, name } = retrieved.experience;
    // Cache the mapping for repeat loads. The company row normally comes
    // from the app_installation.created webhook; upsert it here too so the
    // view works even if that webhook has not landed yet (upsertCompany
    // preserves the plan on reinstall, so a later webhook merge is clean).
    await upsertCompany(
      c.env.DB,
      {
        id: liveCompanyId,
        slug: slugify(companyRoute ?? liveTitle ?? liveCompanyId),
        title: liveTitle ?? liveCompanyId,
      },
    );
    await upsertExperience(c.env.DB, {
      id: experienceId,
      company_id: liveCompanyId,
      title: name,
    });
    return { companyId: liveCompanyId, companyTitle: liveTitle };
  }
  // Single-get failed. Live-proven (6 Dec 2026): it 404s product-gated
  // (non-public) experiences and only returns public ones, so it cannot
  // be the only resolver for private hubs. Fall back to the
  // installations + account-scoped list path, which resolves private
  // hubs without depending on the legacy single-get. Bounded: first 100
  // installations, first 10 accounts, first 100 experiences per account.
  // The result is cached in D1 above, so this runs at most once per
  // experience until the cache is cleared.
  const installed = await listAppInstallations(c.env, deps.fetchFn);
  if (installed.ok) {
    for (const account of installed.accounts.slice(0, 10)) {
      const found = await findExperienceInAccount(c.env, account.id, experienceId, deps.fetchFn);
      if (found.ok && found.found) {
        const title = found.found.companyTitle ?? account.title ?? found.found.companyId;
        await upsertCompany(
          c.env.DB,
          { id: found.found.companyId, slug: slugify(title), title },
        );
        await upsertExperience(c.env.DB, {
          id: experienceId,
          company_id: found.found.companyId,
          title: found.found.name,
        });
        return { companyId: found.found.companyId, companyTitle: found.found.companyTitle };
      }
    }
  }
  // Same failure on both paths (e.g. no API key) adds nothing new — only
  // report the fallback's reason when it differs from the single-get's.
  const fallbackNote =
    installed.ok || installed.reason === retrieved.reason ? "" : ` ${installed.reason}`;
  return { error: `${retrieved.reason}${fallbackNote} (experience: ${experienceId})` };
}

// Day-0 scope (6 Dec 2026): an experience whose company cannot be resolved
// (no D1 row, no ?company_id=, Whop lookup fails — the normal state for a
// product-gated hub before its first member joins) does NOT 404. Once
// checkAccess has passed, it runs in Experience-scoped Day-0 mode: the
// goal picker, checklist and "Log a win" all work immediately, persisted
// in the day0_* tables keyed by experience_id with no company yet. When
// the first member webhook later learns the company, attachDay0Rows moves
// those rows into the company tables. The static setup card is therefore
// only a fallback for a route that fails before checkAccess.
type ExperienceScope =
  | { kind: "company"; companyId: string; companyTitle: string | null }
  | { kind: "day0" };

async function resolveExperienceScope(
  c: AppContext,
  experienceId: string,
  deps: AppDeps,
): Promise<ExperienceScope> {
  const resolved = await resolveExperienceCompany(c, experienceId, deps);
  if (!resolved || "error" in resolved) return { kind: "day0" };
  return { kind: "company", companyId: resolved.companyId, companyTitle: resolved.companyTitle };
}

function parseChecklist(json: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(json);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
  } catch {
    // fall through
  }
  return {};
}

export function createApp(deps: AppDeps = {}): Hono<{ Bindings: Env }> {
  const app = new Hono<{ Bindings: Env }>();

  app.onError((err, c) => {
    console.error("[pulsekeep] request failed", err);
    return c.json({ error: "internal_error" }, 500);
  });

  // ---- Health: no auth, no DB write -------------------------------------
  app.get("/health", (c) =>
    c.json({ ok: true, service: "pulsekeep", version: SERVICE_VERSION }),
  );

  // ---- Identity ----------------------------------------------------------
  app.get("/api/me", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    return c.json({
      user_id: auth.userId,
      company_id: c.req.query("company_id") ?? undefined,
      experience_id: c.req.query("experience_id") ?? undefined,
    });
  });

  // ---- Member experience -------------------------------------------------
  app.get("/api/experience/:experienceId", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const experienceId = c.req.param("experienceId");
    const access = await runCheckAccess(c, deps, auth.userId, experienceId);
    if (access instanceof Response) return access;
    if (!isExperienceAllowed(access)) return jsonError(403, { error: "forbidden" });

    // Day-0 (6 Dec 2026): an unresolvable experience runs in Experience-
    // scoped Day-0 mode instead of 404ing — checkAccess already passed,
    // so the member gets the full goal picker, checklist and "Log a win",
    // persisted by experience_id with no company yet. The company fields
    // are null and day0/is_admin flag it for the client (admin-only note).
    const scope = await resolveExperienceScope(c, experienceId, deps);
    const isAdmin = access.access_level === "admin";
    let companyId: string | null;
    let companyTitle: string | null;
    let progress: { goal: string | null; preset: string | null; checklist_json: string };
    let track: TrackRow | null;
    let winsMine: VerifiedWinRow[];
    let risk: RiskEventRow[];
    let company: CompanyRow | null;
    if (scope.kind === "company") {
      companyId = scope.companyId;
      companyTitle = scope.companyTitle;
      progress = await ensureMemberProgress(c.env.DB, companyId, auth.userId, experienceId);
      track = await getActiveTrack(c.env.DB, companyId);
      const { results } = await c.env.DB.prepare(
        "SELECT * FROM verified_wins WHERE company_id = ? AND user_id = ? ORDER BY created_at DESC",
      )
        .bind(companyId, auth.userId)
        .all();
      winsMine = (results as unknown as VerifiedWinRow[]).filter((w) => w.status !== "rejected");
      // Member's own open payment-recovery rows (private 1-click recovery banner).
      risk = await listOpenRiskForMember(c.env.DB, companyId, auth.userId);
      // [revenue] White-label + accent drive proof-card export (Scale hides the footer).
      company = await getCompanyById(c.env.DB, companyId);
    } else {
      companyId = null;
      companyTitle = null;
      progress = await ensureDay0Progress(c.env.DB, experienceId, auth.userId);
      track = null;
      // Day-0 wins share the verified_wins shape (minus company_id); the
      // client renders them the same way (pending until the seller approves
      // them after the hub links).
      winsMine = (await getDay0Wins(c.env.DB, experienceId, auth.userId)) as unknown as VerifiedWinRow[];
      risk = [];
      company = null;
    }
    // Track resolution order (6 Dec 2026 fix: the member's goal-picker choice
    // used to be discarded, so every company with no active track got a
    // hardcoded "coaching" default even when the member picked Trading):
    // 1) the seller's configured active track, 2) the member's stored picker
    // preset, 3) null — the client then falls back to the preset the member
    // picked in this session, never to a forced default. In Day-0 mode the
    // seller track is always null, so the member's preset (or the session
    // preset) drives the checklist — the default Trading / E-Commerce /
    // Coaching presets.
    const memberPreset = (progress.preset ?? null) as PresetKey | null;
    const trackPayload = track
      ? { id: track.id, preset: track.preset, title: track.title, steps_json: track.steps_json }
      : memberPreset && memberPreset in PRESETS
        ? {
            id: `member:${memberPreset}`,
            preset: memberPreset,
            title: PRESETS[memberPreset].label,
            steps_json: JSON.stringify(PRESETS[memberPreset].steps),
          }
        : null;

    return c.json({
      experience_id: experienceId,
      company_id: companyId,
      company_title: companyTitle,
      day0: scope.kind === "day0",
      is_admin: isAdmin,
      white_label: company?.white_label === 1,
      accent: company?.accent ?? null,
      goal: progress.goal,
      checklist: parseChecklist(progress.checklist_json),
      track: trackPayload,
      wins_mine: winsMine,
      risk,
    });
  });

  app.post("/api/experience/:experienceId/goal", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const experienceId = c.req.param("experienceId");
    const access = await runCheckAccess(c, deps, auth.userId, experienceId);
    if (access instanceof Response) return access;
    if (!isExperienceAllowed(access)) return jsonError(403, { error: "forbidden" });
    const scope = await resolveExperienceScope(c, experienceId, deps);
    const body = await readJsonBody(c);
    const goal = typeof body?.goal === "string" ? body.goal.trim() : "";
    if (!goal) return jsonError(400, { error: "invalid_goal" });
    // The goal picker also sends the member's chosen track preset; persist it
    // so the checklist matches the track they picked (see GET /api/experience).
    const presetRaw = typeof body?.preset === "string" ? body.preset : null;
    if (presetRaw !== null && !(presetRaw in PRESETS)) return jsonError(400, { error: "invalid_preset" });
    const preset = presetRaw as PresetKey | null;
    if (scope.kind === "day0") {
      await ensureDay0Progress(c.env.DB, experienceId, auth.userId);
      await c.env.DB.prepare(
        preset === null
          ? "UPDATE day0_progress SET goal = ?, last_seen_at = ? WHERE experience_id = ? AND user_id = ?"
          : "UPDATE day0_progress SET goal = ?, preset = ?, last_seen_at = ? WHERE experience_id = ? AND user_id = ?",
      )
        .bind(
          ...(preset === null
            ? [goal, nowIso(), experienceId, auth.userId]
            : [goal, preset, nowIso(), experienceId, auth.userId]),
        )
        .run();
      return c.json({ ok: true, goal, preset });
    }
    await ensureMemberProgress(c.env.DB, scope.companyId, auth.userId, experienceId);
    await c.env.DB.prepare(
      preset === null
        ? "UPDATE member_progress SET goal = ?, last_seen_at = ? WHERE company_id = ? AND user_id = ?"
        : "UPDATE member_progress SET goal = ?, preset = ?, last_seen_at = ? WHERE company_id = ? AND user_id = ?",
    )
      .bind(
        ...(preset === null
          ? [goal, nowIso(), scope.companyId, auth.userId]
          : [goal, preset, nowIso(), scope.companyId, auth.userId]),
      )
      .run();
    return c.json({ ok: true, goal, preset });
  });

  app.post("/api/experience/:experienceId/checklist", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const experienceId = c.req.param("experienceId");
    const access = await runCheckAccess(c, deps, auth.userId, experienceId);
    if (access instanceof Response) return access;
    if (!isExperienceAllowed(access)) return jsonError(403, { error: "forbidden" });
    const scope = await resolveExperienceScope(c, experienceId, deps);
    const body = await readJsonBody(c);
    const stepId = typeof body?.step_id === "string" ? body.step_id : "";
    const done = body?.done === true;
    if (!stepId) return jsonError(400, { error: "invalid_step" });

    if (scope.kind === "day0") {
      const day0 = await ensureDay0Progress(c.env.DB, experienceId, auth.userId);
      const checklist = parseChecklist(day0.checklist_json);
      const now = nowIso();
      if (done) {
        checklist[stepId] = now;
      } else {
        delete checklist[stepId];
      }
      // First completion activates the member (silent → activated).
      const activatedAt = day0.activated_at ?? (done ? now : null);
      const isSilent = day0.activated_at ? day0.is_silent : done ? 0 : day0.is_silent;
      await c.env.DB.prepare(
        "UPDATE day0_progress SET checklist_json = ?, activated_at = ?, is_silent = ?, last_seen_at = ? WHERE experience_id = ? AND user_id = ?",
      )
        .bind(JSON.stringify(checklist), activatedAt, isSilent, now, experienceId, auth.userId)
        .run();
      return c.json({ ok: true, checklist, activated_at: activatedAt });
    }
    const progress = await ensureMemberProgress(c.env.DB, scope.companyId, auth.userId, experienceId);
    const checklist = parseChecklist(progress.checklist_json);
    const now = nowIso();
    if (done) {
      checklist[stepId] = now;
    } else {
      delete checklist[stepId];
    }
    // First completion activates the member (silent → activated).
    const activatedAt = progress.activated_at ?? (done ? now : null);
    const isSilent = progress.activated_at ? progress.is_silent : done ? 0 : progress.is_silent;
    await c.env.DB.prepare(
      "UPDATE member_progress SET checklist_json = ?, activated_at = ?, is_silent = ?, last_seen_at = ? WHERE company_id = ? AND user_id = ?",
    )
      .bind(JSON.stringify(checklist), activatedAt, isSilent, now, scope.companyId, auth.userId)
      .run();
    return c.json({ ok: true, checklist, activated_at: activatedAt });
  });

  app.post("/api/experience/:experienceId/wins", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const experienceId = c.req.param("experienceId");
    const access = await runCheckAccess(c, deps, auth.userId, experienceId);
    if (access instanceof Response) return access;
    if (!isExperienceAllowed(access)) return jsonError(403, { error: "forbidden" });
    const scope = await resolveExperienceScope(c, experienceId, deps);
    const body = await readJsonBody(c);
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (!title) return jsonError(400, { error: "invalid_title" });
    const detail = typeof body?.detail === "string" ? body.detail : null;
    const amountCents =
      typeof body?.amount_cents === "number" && Number.isFinite(body.amount_cents)
        ? Math.trunc(body.amount_cents)
        : null;
    const memberDisplay =
      typeof body?.member_display === "string" && body.member_display.trim()
        ? body.member_display.trim()
        : auth.userId;
    const winId = newId("win");
    const now = nowIso();

    if (scope.kind === "day0") {
      // Day-0 wins are pending in the experience-scoped table; there is no
      // company/plan yet, so the Free 10-published-wins tier check cannot
      // run here. It is enforced on the company path (submit) and the wins
      // are approved by the seller only after the hub links — an
      // unattached pending win can never appear on a public wall.
      const day0 = await ensureDay0Progress(c.env.DB, experienceId, auth.userId);
      const tenureDays = daysSince(day0.created_at);
      await insertDay0Win(c.env.DB, {
        id: winId,
        experience_id: experienceId,
        user_id: auth.userId,
        member_display: memberDisplay,
        title,
        detail,
        amount_cents: amountCents,
        currency: "usd",
        tenure_days: tenureDays,
        status: "pending",
      }, now);
      return c.json({ ok: true, id: winId, status: "pending", tenure_days: tenureDays }, 201);
    }

    // Free tier: max 10 published wins — 11th submit → 402, never 403.
    const { plan, publishedWins } = await getTierUsage(c.env.DB, scope.companyId);
    if (!canPublishWin(plan, publishedWins)) {
      return jsonError(402, { error: "tier_limit", upgrade: "pro" });
    }
    const progress = await getMemberProgress(c.env.DB, scope.companyId, auth.userId);
    const tenureDays = daysSince(progress?.created_at);
    await c.env.DB.prepare(
      "INSERT INTO verified_wins (id, company_id, user_id, member_display, title, detail, amount_cents, currency, tenure_days, status, created_at, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(winId, scope.companyId, auth.userId, memberDisplay, title, detail, amountCents, "usd", tenureDays, "pending", now, null)
      .run();
    return c.json({ ok: true, id: winId, status: "pending", tenure_days: tenureDays }, 201);
  });

  // ---- Seller dashboard (admin only) -------------------------------------
  app.get("/api/dashboard/:companyId", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });

    const company = await getCompanyById(c.env.DB, companyId);
    if (!company) return jsonError(404, { error: "company_not_found" });
    const plan = (company.plan ?? "free") as Plan;

    // Fresh-install activation (6 Dec 2026): the Experience view resolves
    // via a D1 experiences row. Loading the dashboard lists the company's
    // experiences (GET /experiences, no scope required) and caches every
    // mapping it returns — live-proven to cover PUBLIC hubs only (a
    // product-gated hub never appears in the list), so gated hubs link
    // when their first member joins via the member webhooks. Best-effort:
    // a failed list never blocks the load. The activation outcome rides in
    // the response so the seller sees whether their hubs linked (and why
    // not, if the list failed).
    const activation = await syncAccountExperiences(c.env, companyId, deps.fetchFn);

    const [{ results: members }, { results: risks }, { results: wins }] = await Promise.all([
      c.env.DB.prepare("SELECT * FROM member_progress WHERE company_id = ?").bind(companyId).all(),
      c.env.DB.prepare("SELECT * FROM risk_events WHERE company_id = ?").bind(companyId).all(),
      c.env.DB.prepare("SELECT * FROM verified_wins WHERE company_id = ?").bind(companyId).all(),
    ]);
    const memberRows = members as { activated_at: string | null; is_silent: number }[];
    const riskRows = risks as unknown as RiskEventRow[];
    const winRows = wins as unknown as VerifiedWinRow[];
    const openRisk = riskRows.filter((r) => r.status === "open");
    const stats = {
      active_members: memberRows.length,
      activated: memberRows.filter((m) => m.activated_at !== null).length,
      silent: memberRows.filter((m) => m.is_silent === 1).length,
      revenue_at_risk_cents: openRisk.reduce((sum, r) => sum + (r.amount_cents ?? 0), 0),
      recovered_cents: riskRows
        .filter((r) => r.status === "recovered")
        .reduce((sum, r) => sum + (r.amount_cents ?? 0), 0),
      wins_published: winRows.filter((w) => w.status === "approved").length,
      wins_pending: winRows.filter((w) => w.status === "pending").length,
    };
    const tracks = await listTracks(c.env.DB, companyId);
    return c.json({
      // [revenue] accent + white_label drive the public wall + proof cards.
      company: { id: company.id, slug: company.slug, title: company.title, accent: company.accent ?? null, white_label: company.white_label === 1 },
      plan,
      limits: limitsFor(plan),
      stats,
      risk: openRisk,
      wins_pending: await listPendingWins(c.env.DB, companyId),
      tracks,
      activation: {
        synced: activation.synced,
        list_ok: activation.listOk,
        reason: activation.reason,
        listed_ids: activation.listedIds,
      },
    });
  });

  // ---- Alert destinations + branding (admin only, tier-gated) ------------
  // [revenue] Seller-configured Discord/Telegram risk alerts (Pro/Scale)
  // and Scale white-label branding. Secrets are masked on read.
  app.get("/api/dashboard/:companyId/alert-settings", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const plan = await getCompanyPlan(c.env.DB, companyId);
    if (!alertsAllowed(plan)) return jsonError(402, { error: "tier_limit", upgrade: "pro" });
    const settings = await getAlertSettings(c.env.DB, companyId);
    return c.json(maskAlertSettings(settings));
  });

  app.post("/api/dashboard/:companyId/alert-settings", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const plan = await getCompanyPlan(c.env.DB, companyId);
    if (!alertsAllowed(plan)) return jsonError(402, { error: "tier_limit", upgrade: "pro" });
    const body = await readJsonBody(c);
    if (!body) return jsonError(400, { error: "invalid_body" });
    try {
      const saved = await saveAlertSettings(c.env.DB, companyId, {
        discord_webhook_url: typeof body.discord_webhook_url === "string" ? body.discord_webhook_url : null,
        telegram_bot_token: typeof body.telegram_bot_token === "string" ? body.telegram_bot_token : null,
        telegram_chat_id: typeof body.telegram_chat_id === "string" ? body.telegram_chat_id : null,
        risk_alerts_enabled: body.risk_alerts_enabled === undefined ? undefined : body.risk_alerts_enabled === true,
      });
      return c.json(maskAlertSettings(saved));
    } catch (err) {
      if (err instanceof AlertSettingsError) {
        return jsonError(err.status, { error: "invalid_alert_settings", message: err.message });
      }
      throw err;
    }
  });

  app.post("/api/dashboard/:companyId/alert-settings/test", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const plan = await getCompanyPlan(c.env.DB, companyId);
    if (!alertsAllowed(plan)) return jsonError(402, { error: "tier_limit", upgrade: "pro" });
    const company = await getCompanyById(c.env.DB, companyId);
    if (!company) return jsonError(404, { error: "company_not_found" });
    const settings = await getAlertSettings(c.env.DB, companyId);
    if (!settings || (!settings.discord_webhook_url && !settings.telegram_bot_token)) {
      return jsonError(400, { error: "alerts_not_configured" });
    }
    const result = await sendTestNotification(
      settings,
      company.title,
      deps.fetchFn ?? fetch,
    );
    return c.json(result);
  });

  app.post("/api/dashboard/:companyId/branding", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const plan = await getCompanyPlan(c.env.DB, companyId);
    if (plan !== "scale") return jsonError(402, { error: "tier_limit", upgrade: "scale" });
    const company = await getCompanyById(c.env.DB, companyId);
    if (!company) return jsonError(404, { error: "company_not_found" });
    const body = await readJsonBody(c);
    if (!body) return jsonError(400, { error: "invalid_body" });
    const accent = typeof body.accent === "string" ? body.accent.trim() : null;
    if (accent !== null && !/^#[0-9a-fA-F]{6}$/.test(accent)) {
      return jsonError(400, { error: "invalid_accent" });
    }
    const whiteLabel = body.white_label === true ? 1 : 0;
    await c.env.DB.prepare("UPDATE companies SET accent = ?, white_label = ?, updated_at = ? WHERE id = ?")
      .bind(accent, whiteLabel, nowIso(), companyId)
      .run();
    // Accent + badge render on the public wall — purge its cache.
    await purgeEmbedCache(c, companyId);
    return c.json({ accent, white_label: whiteLabel === 1 });
  });

  app.post("/api/dashboard/:companyId/tracks", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const body = await readJsonBody(c);
    const preset = typeof body?.preset === "string" ? body.preset : "";
    if (!(preset in PRESETS)) return jsonError(400, { error: "invalid_preset" });
    const { plan, trackCount } = await getTierUsage(c.env.DB, companyId);
    if (!canAddTrack(plan, trackCount)) {
      return jsonError(402, { error: "tier_limit", upgrade: "pro" });
    }
    const presetDef = PRESETS[preset as PresetKey];
    const trackId = newId("trk");
    const now = nowIso();
    await c.env.DB.prepare(
      "INSERT INTO onboarding_tracks (id, company_id, preset, title, steps_json, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(trackId, companyId, preset, presetDef.label, JSON.stringify(presetDef.steps), 1, now, now)
      .run();
    return c.json(
      { ok: true, id: trackId, preset, title: presetDef.label, steps: presetDef.steps },
      201,
    );
  });

  app.delete("/api/dashboard/:companyId/tracks/:trackId", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const trackId = c.req.param("trackId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const existing = (await c.env.DB.prepare("SELECT * FROM onboarding_tracks WHERE id = ? AND company_id = ?")
      .bind(trackId, companyId)
      .first()) as { id: string } | null;
    if (!existing) return jsonError(404, { error: "track_not_found" });
    await c.env.DB.prepare("UPDATE onboarding_tracks SET is_active = ?, updated_at = ? WHERE id = ?")
      .bind(0, nowIso(), trackId)
      .run();
    return c.json({ ok: true, id: trackId });
  });

  app.post("/api/dashboard/:companyId/wins/:winId/approve", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const winId = c.req.param("winId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const win = (await c.env.DB.prepare("SELECT * FROM verified_wins WHERE id = ? AND company_id = ?")
      .bind(winId, companyId)
      .first()) as VerifiedWinRow | null;
    if (!win) return jsonError(404, { error: "win_not_found" });
    await c.env.DB.prepare("UPDATE verified_wins SET status = ?, approved_at = ? WHERE id = ?")
      .bind("approved", nowIso(), winId)
      .run();
    // Purge the public embed cache so the win appears immediately.
    await purgeEmbedCache(c, companyId);
    return c.json({ ok: true, id: winId, status: "approved" });
  });

  app.post("/api/dashboard/:companyId/wins/:winId/reject", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const winId = c.req.param("winId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const win = (await c.env.DB.prepare("SELECT * FROM verified_wins WHERE id = ? AND company_id = ?")
      .bind(winId, companyId)
      .first()) as VerifiedWinRow | null;
    if (!win) return jsonError(404, { error: "win_not_found" });
    await c.env.DB.prepare("UPDATE verified_wins SET status = ? WHERE id = ?")
      .bind("rejected", winId)
      .run();
    return c.json({ ok: true, id: winId, status: "rejected" });
  });

  app.post("/api/dashboard/:companyId/risk/:riskId/dismiss", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const riskId = c.req.param("riskId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const risk = (await c.env.DB.prepare("SELECT * FROM risk_events WHERE id = ? AND company_id = ?")
      .bind(riskId, companyId)
      .first()) as RiskEventRow | null;
    if (!risk) return jsonError(404, { error: "risk_not_found" });
    await c.env.DB.prepare("UPDATE risk_events SET status = ?, resolved_at = ? WHERE id = ?")
      .bind("dismissed", nowIso(), riskId)
      .run();
    return c.json({ ok: true, id: riskId, status: "dismissed" });
  });

  app.get("/api/dashboard/:companyId/export.csv", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const companyId = c.req.param("companyId");
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    const plan = await getCompanyPlan(c.env.DB, companyId);
    if (plan !== "scale") return jsonError(402, { error: "tier_limit", upgrade: "scale" });
    const rows = await listOpenRisk(c.env.DB, companyId);
    const csvCell = (v: string | number | null): string => {
      const s = v === null || v === undefined ? "" : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };
    const lines = [
      "id,kind,user_id,amount_cents,currency,recovery_url,decline_code,created_at",
      ...rows.map((r) =>
        [
          csvCell(r.id),
          csvCell(r.kind),
          csvCell(r.user_id),
          csvCell(r.amount_cents),
          csvCell(r.currency),
          csvCell(r.recovery_url),
          csvCell(r.decline_code),
          csvCell(r.created_at),
        ].join(","),
      ),
    ];
    return new Response(lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="pulsekeep-risk-${companyId}.csv"`,
      },
    });
  });

  // ---- Checkout (admin only) ----------------------------------------------
  app.post("/api/checkout", async (c) => {
    const auth = await authenticate(c, deps);
    if (auth instanceof Response) return auth;
    const body = await readJsonBody(c);
    const plan = typeof body?.plan === "string" ? body.plan : "";
    const companyId = typeof body?.company_id === "string" ? body.company_id : "";
    if ((plan !== "pro" && plan !== "scale") || !companyId) {
      return jsonError(400, { error: "invalid_checkout" });
    }
    const access = await runCheckAccess(c, deps, auth.userId, companyId);
    if (access instanceof Response) return access;
    if (!isDashboardAdmin(access)) return jsonError(403, { error: "forbidden" });
    try {
      const result = await createCheckoutConfiguration(
        c.env,
        { plan: plan as Plan, companyId },
        deps.fetchFn ?? fetch,
      );
      return c.json(result);
    } catch (err) {
      if (err instanceof BillingNotConfigured) {
        return jsonError(503, { error: "billing_not_configured" });
      }
      if (err instanceof CheckoutError) {
        return jsonError(err.status, { error: "checkout_failed", message: err.message });
      }
      throw err;
    }
  });

  // ---- Webhooks (HMAC only, no JWT) ----------------------------------------
  app.post("/api/webhooks/whop", async (c) => {
    const rawBody = await c.req.text();
    const headers = {
      get: (name: string): string | null => c.req.header(name) ?? null,
    };
    const executionCtx = c.executionCtx as { waitUntil?: (p: Promise<unknown>) => void } | undefined;
    const waitUntilFn = executionCtx?.waitUntil?.bind(executionCtx);
    const waitUntil = waitUntilFn ? (p: Promise<unknown>) => waitUntilFn(p) : undefined;
    const result = await handleWebhook(c.env, rawBody, headers, { waitUntil });
    return Response.json(result.body, { status: result.status });
  });

  // ---- Public wins wall (Cache API, zero D1 writes) ------------------------
  app.get("/api/public/wins/:companySlug", async (c) => {
    const slug = c.req.param("companySlug");
    const cache = getDefaultCache();
    if (cache) {
      const cached = await cache.match(c.req.raw);
      if (cached) return cached;
    }
    const res = await handlePublicWins(c.env, slug);
    if (cache && res.status === 200) {
      // Cache a clone; the original goes to the client.
      await cache.put(c.req.raw, res.clone());
    }
    return res;
  });

  // ---- Unmatched /api/* → JSON 404 (never the SPA) -------------------------
  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

  // ---- SPA fallback: everything else is a static asset ---------------------
  app.get("*", async (c) => {
    try {
      const res = await c.env.ASSETS.fetch(c.req.raw);
      return res;
    } catch {
      return c.text("Not found", 404);
    }
  });

  return app;
}

/** Cloudflare Cache API (`caches.default`); undefined outside Workers.
 * The DOM lib's CacheStorage has no `default`, hence the cast. */
function getDefaultCache(): Cache | undefined {
  if (typeof caches === "undefined") return undefined;
  return (caches as unknown as { default?: Cache }).default;
}

async function purgeEmbedCache(c: AppContext, companyId: string): Promise<void> {
  try {
    const cache = getDefaultCache();
    if (!cache) return;
    const company = await getCompanyById(c.env.DB, companyId);
    if (!company) return;
    const origin = new URL(c.req.url).origin;
    await cache.delete(`${origin}/api/public/wins/${company.slug}`);
  } catch (err) {
    // Cache purge is best-effort; the win is already approved.
    console.error("[pulsekeep] embed cache purge failed", err);
  }
}

// Default export for wrangler (src/worker.ts is the entrypoint).
export default createApp();
