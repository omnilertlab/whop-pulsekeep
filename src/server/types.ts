// Shared server-side types for PulseKeep (D1 rows + API shapes).
// Keep in sync with migrations/0001_initial.sql and CONTRACT.md.

import type { Plan } from "../shared/tiers";

export type { Plan };

export interface CompanyRow {
  id: string;
  slug: string;
  title: string;
  plan: Plan;
  accent: string | null;
  white_label: number;
  installed_at: string;
  uninstalled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExperienceRow {
  id: string;
  company_id: string;
  title: string | null;
  created_at: string;
}

export interface TrackRow {
  id: string;
  company_id: string;
  preset: string | null;
  title: string;
  steps_json: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface MemberProgressRow {
  company_id: string;
  user_id: string;
  experience_id: string | null;
  goal: string | null;
  /** Goal-picker track choice ("trading" | "ecommerce" | "coaching"), null if never picked. */
  preset: string | null;
  checklist_json: string;
  activated_at: string | null;
  last_seen_at: string;
  is_silent: number;
  created_at: string;
}

export type WinStatus = "pending" | "approved" | "rejected";

export interface VerifiedWinRow {
  id: string;
  company_id: string;
  user_id: string;
  member_display: string;
  title: string;
  detail: string | null;
  amount_cents: number | null;
  currency: string;
  tenure_days: number;
  status: WinStatus;
  created_at: string;
  approved_at: string | null;
}

/**
 * Day-0 rows (migration 0004, 6 Dec 2026): Experience-scoped progress and
 * wins for an unmapped hub, keyed by experience_id with NO company yet.
 * Same fields as MemberProgressRow / VerifiedWinRow minus company_id.
 * attachDay0Rows moves them into the company tables when the first member
 * webhook learns the company.
 */
export interface Day0ProgressRow {
  experience_id: string;
  user_id: string;
  goal: string | null;
  /** Goal-picker track choice ("trading" | "ecommerce" | "coaching"), null if never picked. */
  preset: string | null;
  checklist_json: string;
  activated_at: string | null;
  last_seen_at: string;
  is_silent: number;
  created_at: string;
}

export interface Day0WinRow {
  id: string;
  experience_id: string;
  user_id: string;
  member_display: string;
  title: string;
  detail: string | null;
  amount_cents: number | null;
  currency: string;
  tenure_days: number;
  status: WinStatus;
  created_at: string;
  approved_at: string | null;
}

export type RiskKind =
  | "payment_failed"
  | "requires_action"
  | "cancel_at_period_end"
  | "silent_member"
  | "trial_ending"
  | "payment_recovered";

export type RiskStatus = "open" | "recovered" | "dismissed";

export interface RiskEventRow {
  id: string;
  company_id: string;
  user_id: string | null;
  kind: RiskKind;
  amount_cents: number | null;
  currency: string;
  recovery_url: string | null;
  decline_code: string | null;
  failure_message: string | null;
  status: RiskStatus;
  source_event_id: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface WebhookReceiptRow {
  webhook_id: string;
  event_type: string;
  account_id: string | null;
  received_at: string;
}

/** Seller-configured risk alert destinations (migration 0002). */
export interface AlertSettingsRow {
  company_id: string;
  discord_webhook_url: string | null;
  telegram_bot_token: string | null;
  telegram_chat_id: string | null;
  risk_alerts_enabled: number;
  created_at: string;
  updated_at: string;
}

export interface EntitlementRow {
  company_id: string;
  plan: Plan;
  checkout_configuration_id: string | null;
  receipt_id: string | null;
  current_period_end: string | null;
  updated_at: string;
}

/** Authenticated requester, derived ONLY from the verified JWT `sub`. */
export interface AuthedUser {
  userId: string;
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

export interface CheckoutResult {
  checkout_configuration_id: string;
  plan_id: string;
}
