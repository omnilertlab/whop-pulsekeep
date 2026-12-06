// D1 helpers for PulseKeep. All SQL is kept deliberately simple
// (INSERT OR REPLACE / OR IGNORE, SELECT ... WHERE, UPDATE ... WHERE)
// so test/fake-d1.ts can execute it exactly.

import type { Env } from "./env";
import type {
  CompanyRow,
  ExperienceRow,
  MemberProgressRow,
  Plan,
  RiskEventRow,
  TrackRow,
  VerifiedWinRow,
} from "./types";

export function nowIso(): string {
  return new Date().toISOString();
}

/** "Trading & Markets!" -> "trading-markets". */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "company";
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

/** Days between an ISO timestamp and now (floor, never negative). */
export function daysSince(iso: string | null | undefined, nowMs = Date.now()): number {
  if (!iso) return 0;
  const ms = nowMs - Date.parse(iso);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.floor(ms / 86_400_000);
}

export async function getCompanyById(db: D1Database, id: string): Promise<CompanyRow | null> {
  return (await db
    .prepare("SELECT * FROM companies WHERE id = ?")
    .bind(id)
    .first()) as CompanyRow | null;
}

export async function getCompanyBySlug(db: D1Database, slug: string): Promise<CompanyRow | null> {
  return (await db
    .prepare("SELECT * FROM companies WHERE slug = ?")
    .bind(slug)
    .first()) as CompanyRow | null;
}

/** Upsert a company row by id (install / reinstall). Preserves plan on reinstall. */
export async function upsertCompany(
  db: D1Database,
  company: { id: string; slug: string; title: string },
  now = nowIso(),
): Promise<CompanyRow> {
  const existing = await getCompanyById(db, company.id);
  if (existing) {
    await db
      .prepare("UPDATE companies SET title = ?, slug = ?, uninstalled_at = ?, updated_at = ? WHERE id = ?")
      .bind(company.title, company.slug, null, now, company.id)
      .run();
    return (await getCompanyById(db, company.id)) as CompanyRow;
  }
  // Slug is UNIQUE: suffix on collision with a different company.
  let slug = company.slug;
  let n = 2;
  while (await getCompanyBySlug(db, slug)) {
    slug = `${company.slug}-${n++}`;
  }
  await db
    .prepare(
      "INSERT INTO companies (id, slug, title, plan, white_label, installed_at, uninstalled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(company.id, slug, company.title, "free", 0, now, null, now, now)
    .run();
  return (await getCompanyById(db, company.id)) as CompanyRow;
}

export async function getCompanyPlan(db: D1Database, companyId: string): Promise<Plan> {
  const row = await getCompanyById(db, companyId);
  return (row?.plan ?? "free") as Plan;
}

export async function getExperience(db: D1Database, id: string): Promise<ExperienceRow | null> {
  return (await db
    .prepare("SELECT * FROM experiences WHERE id = ?")
    .bind(id)
    .first()) as ExperienceRow | null;
}

/**
 * Upsert an experience row (experience → company mapping). Written by the
 * Whop API fallback in resolveExperienceCompany and by member webhooks
 * that carry an experience_id — never by the client. Title is best-effort
 * (webhook events carry no name); the API lookup supplies the real name.
 */
export async function upsertExperience(
  db: D1Database,
  experience: { id: string; company_id: string; title: string | null },
  now = nowIso(),
): Promise<ExperienceRow> {
  const existing = await getExperience(db, experience.id);
  if (existing) {
    await db
      .prepare("UPDATE experiences SET company_id = ?, title = ? WHERE id = ?")
      .bind(experience.company_id, experience.title ?? existing.title, experience.id)
      .run();
    return (await getExperience(db, experience.id)) as ExperienceRow;
  }
  await db
    .prepare("INSERT INTO experiences (id, company_id, title, created_at) VALUES (?, ?, ?, ?)")
    .bind(experience.id, experience.company_id, experience.title, now)
    .run();
  return (await getExperience(db, experience.id)) as ExperienceRow;
}

export async function getActiveTrack(db: D1Database, companyId: string): Promise<TrackRow | null> {
  const { results } = await db
    .prepare("SELECT * FROM onboarding_tracks WHERE company_id = ? AND is_active = ? ORDER BY created_at DESC LIMIT 1")
    .bind(companyId, 1)
    .all();
  return (results[0] as unknown as TrackRow | undefined) ?? null;
}

export async function listTracks(db: D1Database, companyId: string): Promise<TrackRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM onboarding_tracks WHERE company_id = ? ORDER BY created_at DESC")
    .bind(companyId)
    .all();
  return results as unknown as TrackRow[];
}

export async function countActiveTracks(db: D1Database, companyId: string): Promise<number> {
  const row = (await db
    .prepare("SELECT COUNT(*) AS n FROM onboarding_tracks WHERE company_id = ? AND is_active = ?")
    .bind(companyId, 1)
    .first()) as { n: number } | null;
  return row?.n ?? 0;
}

export async function countPublishedWins(db: D1Database, companyId: string): Promise<number> {
  const row = (await db
    .prepare("SELECT COUNT(*) AS n FROM verified_wins WHERE company_id = ? AND status = ?")
    .bind(companyId, "approved")
    .first()) as { n: number } | null;
  return row?.n ?? 0;
}

export async function countActiveMembers(db: D1Database, companyId: string): Promise<number> {
  const row = (await db
    .prepare("SELECT COUNT(*) AS n FROM member_progress WHERE company_id = ?")
    .bind(companyId)
    .first()) as { n: number } | null;
  return row?.n ?? 0;
}

export async function getMemberProgress(
  db: D1Database,
  companyId: string,
  userId: string,
): Promise<MemberProgressRow | null> {
  return (await db
    .prepare("SELECT * FROM member_progress WHERE company_id = ? AND user_id = ?")
    .bind(companyId, userId)
    .first()) as MemberProgressRow | null;
}

/** Insert the member row if absent; never overwrites existing progress. */
export async function ensureMemberProgress(
  db: D1Database,
  companyId: string,
  userId: string,
  experienceId: string | null,
  now = nowIso(),
): Promise<MemberProgressRow> {
  await db
    .prepare(
      "INSERT OR IGNORE INTO member_progress (company_id, user_id, experience_id, goal, preset, checklist_json, activated_at, last_seen_at, is_silent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(companyId, userId, experienceId, null, null, "{}", null, now, 1, now)
    .run();
  return (await getMemberProgress(db, companyId, userId)) as MemberProgressRow;
}

export async function listPendingWins(db: D1Database, companyId: string): Promise<VerifiedWinRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM verified_wins WHERE company_id = ? AND status = ? ORDER BY created_at DESC")
    .bind(companyId, "pending")
    .all();
  return results as unknown as VerifiedWinRow[];
}

export async function listApprovedWins(db: D1Database, companyId: string): Promise<VerifiedWinRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM verified_wins WHERE company_id = ? AND status = ? ORDER BY created_at DESC")
    .bind(companyId, "approved")
    .all();
  return results as unknown as VerifiedWinRow[];
}

export async function listOpenRisk(db: D1Database, companyId: string): Promise<RiskEventRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM risk_events WHERE company_id = ? AND status = ? ORDER BY created_at DESC")
    .bind(companyId, "open")
    .all();
  return results as unknown as RiskEventRow[];
}

// Member-scoped: only this member's own open payment-recovery rows, so the
// Experience View can show a private 1-click recovery banner. Never returns
// another member's rows, and never returns non-payment kinds.
export async function listOpenRiskForMember(
  db: D1Database,
  companyId: string,
  userId: string,
): Promise<RiskEventRow[]> {
  const { results } = await db
    .prepare(
      "SELECT * FROM risk_events WHERE company_id = ? AND user_id = ? AND status = ? AND kind IN (?, ?) ORDER BY created_at DESC",
    )
    .bind(companyId, userId, "open", "payment_failed", "requires_action")
    .all();
  return results as unknown as RiskEventRow[];
}

export async function insertRiskEvent(
  db: D1Database,
  risk: {
    id: string;
    company_id: string;
    user_id: string | null;
    kind: string;
    amount_cents: number | null;
    currency: string;
    recovery_url: string | null;
    decline_code: string | null;
    failure_message: string | null;
    source_event_id: string | null;
  },
  now = nowIso(),
): Promise<RiskEventRow> {
  // One risk row per source webhook event (idempotent on re-delivery).
  if (risk.source_event_id) {
    const existing = (await db
      .prepare("SELECT * FROM risk_events WHERE source_event_id = ?")
      .bind(risk.source_event_id)
      .first()) as RiskEventRow | null;
    if (existing) return existing;
  }
  await db
    .prepare(
      "INSERT INTO risk_events (id, company_id, user_id, kind, amount_cents, currency, recovery_url, decline_code, failure_message, status, source_event_id, created_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      risk.id,
      risk.company_id,
      risk.user_id,
      risk.kind,
      risk.amount_cents,
      risk.currency,
      risk.recovery_url,
      risk.decline_code,
      risk.failure_message,
      "open",
      risk.source_event_id,
      now,
      null,
    )
    .run();
  return (await db
    .prepare("SELECT * FROM risk_events WHERE id = ?")
    .bind(risk.id)
    .first()) as RiskEventRow;
}

export type { Env };
