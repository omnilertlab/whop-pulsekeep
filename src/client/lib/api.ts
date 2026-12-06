/**
 * Typed fetch wrapper for the PulseKeep API (CONTRACT.md).
 *
 * Same-origin fetch only — the Whop iframe attaches `x-whop-user-token`
 * automatically. Never fetch the Whop API from the browser, never put a
 * Whop API key in client code. No data is ever invented here: every
 * function returns exactly what the server returned.
 */
import type { Plan } from "../../shared/tiers";

export type { Plan };

export interface Win {
  id: string;
  member_display: string;
  title: string;
  detail?: string | null;
  amount_cents?: number | null;
  currency?: string;
  tenure_days: number;
  created_at: string;
  status?: "pending" | "approved" | "rejected";
}

export type RiskKind =
  | "payment_failed"
  | "requires_action"
  | "cancel_at_period_end"
  | "silent_member"
  | "trial_ending"
  | "payment_recovered";

export interface RiskEvent {
  id: string;
  kind: RiskKind;
  user_id?: string | null;
  member_display?: string | null;
  amount_cents?: number | null;
  currency?: string;
  recovery_url?: string | null;
  decline_code?: string | null;
  failure_message?: string | null;
  status: "open" | "recovered" | "dismissed";
  created_at: string;
  resolved_at?: string | null;
}

export interface TrackStep {
  id: string;
  title: string;
  detail: string;
  day: number;
  resource_url?: string | null;
}

/**
 * Normalised track (client-side). The server returns tracks in two shapes:
 * GET experience / GET dashboard send the raw row with `steps_json` (a JSON
 * string); POST tracks returns `steps` (an array). parseTrack handles both.
 */
export interface Track {
  id: string;
  preset?: string | null;
  title: string;
  steps: TrackStep[];
  is_active?: number;
}

export function parseSteps(raw: unknown): TrackStep[] {
  try {
    const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (s): s is TrackStep =>
          s !== null && typeof s === "object" && typeof (s as TrackStep).id === "string",
      );
    }
  } catch {
    // fall through — empty steps, caller falls back to a preset
  }
  return [];
}

export function parseTrack(raw: {
  id: string;
  preset?: string | null;
  title: string;
  steps?: unknown;
  steps_json?: unknown;
  is_active?: number;
}): Track {
  return {
    id: raw.id,
    preset: raw.preset ?? null,
    title: raw.title,
    steps: parseSteps(raw.steps ?? raw.steps_json),
    is_active: raw.is_active,
  };
}

export interface ExperienceResponse {
  experience_id: string;
  /** Null in Day-0 mode (6 Dec 2026): the hub is unmapped, no company yet. */
  company_id: string | null;
  company_title: string | null;
  /** Day-0 mode: the hub runs Experience-scoped (no company) until the
   * first member joins and the member webhook attaches it. */
  day0?: boolean;
  /** True when the viewer's checkAccess access_level is "admin" — the
   * client shows the admin-only Day-0 note only then. */
  is_admin?: boolean;
  /** [revenue] Scale white-label + accent for proof-card export. */
  white_label?: boolean;
  accent?: string | null;
  goal?: string | null;
  checklist: Record<string, string>;
  track?: Track | null;
  wins_mine: Win[];
  /**
   * Member-scoped open payment-recovery rows (own user only, kinds
   * payment_failed / requires_action, with recovery_url). Powers the private
   * 1-click recovery banner in Experience.tsx. Backend: GET /api/experience/:id
   * returns this field since the integration fix (see isolation.test.ts).
   */
  risk?: RiskEvent[];
}

export interface DashboardStats {
  active_members: number;
  activated: number;
  silent: number;
  revenue_at_risk_cents: number;
  recovered_cents: number;
  wins_published: number;
  wins_pending: number;
}

export interface DashboardResponse {
  company: { id: string; slug: string; title: string; accent?: string | null; white_label?: boolean };
  plan: Plan;
  limits: Record<string, number | boolean>;
  stats: DashboardStats;
  risk: RiskEvent[];
  wins_pending: Win[];
  tracks: Track[];
  /**
   * Fresh-install activation outcome (6 Dec 2026): the dashboard lists the
   * company's experiences on load and caches the mappings in D1. `synced`
   * is how many rows were written; `list_ok` false means the Whop list
   * call itself failed and `reason` carries the safe failure (HTTP status
   * only); `listed_ids` are the experience ids the list returned.
   */
  activation?: { synced: number; list_ok: boolean; reason: string | null; listed_ids: string[] };
}

export interface PublicWinsResponse {
  company: { slug: string; title: string; white_label: boolean; accent?: string | null };
  wins: Win[];
  badge: boolean;
}

/** Placeholder the server returns in place of a stored secret (see server/notify.ts). */
export const MASKED_SECRET = "••••••••";

/** Seller-configured risk alert destinations, as the API returns them (secrets masked). */
export interface AlertSettings {
  discord_webhook_url: string | null;
  telegram_configured: boolean;
  telegram_chat_id: string | null;
  risk_alerts_enabled: boolean;
}

export interface TestAlertResult {
  discord: boolean;
  telegram: boolean;
}

export interface BrandingResponse {
  accent: string | null;
  white_label: boolean;
}

export interface MeResponse {
  user_id: string;
  company_id?: string;
  experience_id?: string;
}

export interface CheckoutResponse {
  checkout_configuration_id: string;
  plan_id: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  upgrade?: string;

  constructor(status: number, code: string, message: string, upgrade?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.upgrade = upgrade;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new ApiError(0, "network_error", "Could not reach PulseKeep. Check your connection and try again.");
  }

  if (res.ok) {
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  let code = "unknown_error";
  let message = `Request failed (${res.status}).`;
  let upgrade: string | undefined;
  try {
    const body = (await res.json()) as { error?: string; message?: string; upgrade?: string };
    if (body.error) code = body.error;
    if (body.message) message = body.message;
    if (body.upgrade) upgrade = body.upgrade;
  } catch {
    // Keep the status-based fallback below.
  }

  if (res.status === 401) {
    code = "unauthorized";
    message = "Sign in via Whop to use PulseKeep.";
  } else if (res.status === 402) {
    code = "tier_limit";
    message = message === `Request failed (${res.status}).` ? "This is above your current plan." : message;
  } else if (res.status === 403) {
    code = "forbidden";
    message = "You do not have access to this. If you just joined, ask the seller to check your membership.";
  } else if (res.status === 503) {
    message =
      code === "billing_not_configured"
        ? "Checkout is not configured for this app yet. Contact support at hi@omnilert.tech."
        : "PulseKeep is not configured yet. Contact support at hi@omnilert.tech.";
  }
  throw new ApiError(res.status, code, message, upgrade);
}

export const api = {
  getMe: () => apiFetch<MeResponse>("/api/me"),
  getExperience: async (experienceId: string, companyId?: string | null) => {
    const qs = companyId ? `?company_id=${encodeURIComponent(companyId)}` : "";
    const raw = await apiFetch<{
      experience_id: string;
      company_id: string;
      company_title: string;
      white_label?: boolean;
      accent?: string | null;
      goal?: string | null;
      checklist: Record<string, string>;
      track?: { id: string; preset?: string | null; title: string; steps_json?: unknown } | null;
      wins_mine: Win[];
      risk?: RiskEvent[];
    }>(`/api/experience/${encodeURIComponent(experienceId)}${qs}`);
    const res: ExperienceResponse = {
      experience_id: raw.experience_id,
      company_id: raw.company_id,
      company_title: raw.company_title,
      white_label: raw.white_label ?? false,
      accent: raw.accent ?? null,
      goal: raw.goal ?? null,
      checklist: raw.checklist ?? {},
      track: raw.track ? parseTrack(raw.track) : null,
      wins_mine: raw.wins_mine ?? [],
      risk: raw.risk,
    };
    return res;
  },
  /** POST goal returns {ok, goal, preset} — NOT the full experience (verified vs worker.ts). */
  postGoal: (experienceId: string, goal: string, preset?: string) =>
    apiFetch<{ ok: boolean; goal: string; preset?: string | null }>(
      `/api/experience/${encodeURIComponent(experienceId)}/goal`,
      {
        method: "POST",
        body: JSON.stringify(preset ? { goal, preset } : { goal }),
      },
    ),
  /** POST checklist returns {ok, checklist, activated_at} — NOT the full experience. */
  postChecklist: (experienceId: string, stepId: string, done: boolean) =>
    apiFetch<{ ok: boolean; checklist: Record<string, string>; activated_at: string | null }>(
      `/api/experience/${encodeURIComponent(experienceId)}/checklist`,
      {
        method: "POST",
        body: JSON.stringify({ step_id: stepId, done }),
      },
    ),
  /** POST win returns {ok, id, status, tenure_days} (201) — NOT the win row. */
  submitWin: (experienceId: string, body: { title: string; detail?: string; amount_cents?: number }) =>
    apiFetch<{ ok: boolean; id: string; status: string; tenure_days: number }>(
      `/api/experience/${encodeURIComponent(experienceId)}/wins`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),
  getDashboard: async (companyId: string) => {
    const raw = await apiFetch<{
      company: { id: string; slug: string; title: string };
      plan: Plan;
      limits: Record<string, number | boolean>;
      stats: DashboardStats;
      risk: RiskEvent[];
      wins_pending: Win[];
      tracks: { id: string; preset?: string | null; title: string; steps_json?: unknown; is_active?: number }[];
    }>(`/api/dashboard/${encodeURIComponent(companyId)}`);
    const res: DashboardResponse = { ...raw, tracks: raw.tracks.map(parseTrack) };
    return res;
  },
  /** POST track returns {ok, id, preset, title, steps[]} (201). */
  createTrack: async (companyId: string, preset: string) => {
    const raw = await apiFetch<{ ok: boolean; id: string; preset: string; title: string; steps: unknown }>(
      `/api/dashboard/${encodeURIComponent(companyId)}/tracks`,
      {
        method: "POST",
        body: JSON.stringify({ preset }),
      },
    );
    return parseTrack(raw);
  },
  deleteTrack: (companyId: string, trackId: string) =>
    apiFetch<void>(`/api/dashboard/${encodeURIComponent(companyId)}/tracks/${encodeURIComponent(trackId)}`, {
      method: "DELETE",
    }),
  approveWin: (companyId: string, winId: string) =>
    apiFetch<void>(`/api/dashboard/${encodeURIComponent(companyId)}/wins/${encodeURIComponent(winId)}/approve`, {
      method: "POST",
    }),
  rejectWin: (companyId: string, winId: string) =>
    apiFetch<void>(`/api/dashboard/${encodeURIComponent(companyId)}/wins/${encodeURIComponent(winId)}/reject`, {
      method: "POST",
    }),
  dismissRisk: (companyId: string, riskId: string) =>
    apiFetch<void>(`/api/dashboard/${encodeURIComponent(companyId)}/risk/${encodeURIComponent(riskId)}/dismiss`, {
      method: "POST",
    }),
  exportCsv: async (companyId: string): Promise<Blob> => {
    const res = await fetch(`/api/dashboard/${encodeURIComponent(companyId)}/export.csv`, {
      credentials: "same-origin",
    });
    if (!res.ok) {
      let code = "unknown_error";
      let upgrade: string | undefined;
      try {
        const body = (await res.json()) as { error?: string; upgrade?: string };
        if (body.error) code = body.error;
        if (body.upgrade) upgrade = body.upgrade;
      } catch {
        // fall through
      }
      throw new ApiError(
        res.status,
        code,
        res.status === 402
          ? "CSV export is a Scale feature."
          : `Export failed (${res.status}).`,
        upgrade,
      );
    }
    return res.blob();
  },
  createCheckout: (plan: "pro" | "scale", companyId: string) =>
    apiFetch<CheckoutResponse>("/api/checkout", {
      method: "POST",
      body: JSON.stringify({ plan, company_id: companyId }),
    }),
  /** [revenue] Alert destinations (Pro/Scale). Secrets come back masked. */
  getAlertSettings: (companyId: string) =>
    apiFetch<AlertSettings>(`/api/dashboard/${encodeURIComponent(companyId)}/alert-settings`),
  saveAlertSettings: (
    companyId: string,
    body: {
      discord_webhook_url?: string | null;
      telegram_bot_token?: string | null;
      telegram_chat_id?: string | null;
      risk_alerts_enabled?: boolean;
    },
  ) =>
    apiFetch<AlertSettings>(`/api/dashboard/${encodeURIComponent(companyId)}/alert-settings`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  testAlertSettings: (companyId: string) =>
    apiFetch<TestAlertResult>(`/api/dashboard/${encodeURIComponent(companyId)}/alert-settings/test`, {
      method: "POST",
    }),
  /** [revenue] Brand accent + white-label (Scale only, server-enforced). */
  saveBranding: (companyId: string, body: { accent?: string | null; white_label?: boolean }) =>
    apiFetch<BrandingResponse>(`/api/dashboard/${encodeURIComponent(companyId)}/branding`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getPublicWins: (slug: string) =>
    apiFetch<PublicWinsResponse>(`/api/public/wins/${encodeURIComponent(slug)}`),
};

/** Format an amount in cents. Never invents a currency — defaults to USD. */
export function formatMoney(cents: number | null | undefined, currency = "usd"): string {
  if (cents === null || cents === undefined) return "—";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
