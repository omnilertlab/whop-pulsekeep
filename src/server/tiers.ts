// Server-side tier enforcement. Re-exports the shared tier defs
// (src/shared/tiers.ts is the single source of truth — prices live there:
// Free $0, Pro $29, Scale $69) plus DB-count helpers that enforce them.

import {
  TIERS,
  canAddTrack,
  canPublishWin,
  canTrackMember,
  type Plan,
} from "../shared/tiers";
import {
  countActiveMembers,
  countActiveTracks,
  countPublishedWins,
  getCompanyPlan,
} from "./db";

export { TIERS, canAddTrack, canPublishWin, canTrackMember, type Plan };

export interface TierLimits {
  plan: Plan;
  members: number;
  tracks: number;
  wins: number;
  radar: boolean;
  alerts: boolean;
  whiteLabel: boolean;
  csv: boolean;
  playbooks: boolean;
}

export function limitsFor(plan: Plan): TierLimits {
  const t = TIERS[plan];
  return {
    plan,
    members: t.members,
    tracks: t.tracks,
    wins: t.wins,
    radar: t.radar,
    alerts: t.alerts,
    whiteLabel: t.whiteLabel,
    csv: t.csv,
    playbooks: t.playbooks,
  };
}

/** Current plan + live counts for a company (single place for gate checks). */
export async function getTierUsage(
  db: D1Database,
  companyId: string,
): Promise<{ plan: Plan; trackCount: number; publishedWins: number; memberCount: number }> {
  const [plan, trackCount, publishedWins, memberCount] = await Promise.all([
    getCompanyPlan(db, companyId),
    countActiveTracks(db, companyId),
    countPublishedWins(db, companyId),
    countActiveMembers(db, companyId),
  ]);
  return { plan, trackCount, publishedWins, memberCount };
}

export async function canCreateTrack(db: D1Database, companyId: string): Promise<boolean> {
  const { plan, trackCount } = await getTierUsage(db, companyId);
  return canAddTrack(plan, trackCount);
}

export async function canSubmitWin(db: D1Database, companyId: string): Promise<boolean> {
  const { plan, publishedWins } = await getTierUsage(db, companyId);
  return canPublishWin(plan, publishedWins);
}

export async function canTrackNewMember(db: D1Database, companyId: string): Promise<boolean> {
  const { plan, memberCount } = await getTierUsage(db, companyId);
  return canTrackMember(plan, memberCount);
}
