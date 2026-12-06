export type Plan = "free" | "pro" | "scale";

export const TIERS = {
  free: {
    price: 0,
    members: 50,
    tracks: 1,
    wins: 10,
    radar: false,
    alerts: false,
    whiteLabel: false,
    csv: false,
    playbooks: false,
    label: "Free",
  },
  pro: {
    price: 29,
    members: 500,
    tracks: Infinity,
    wins: Infinity,
    radar: true,
    alerts: true,
    whiteLabel: false,
    csv: false,
    playbooks: false,
    label: "Pro",
  },
  scale: {
    price: 69,
    members: Infinity,
    tracks: Infinity,
    wins: Infinity,
    radar: true,
    alerts: true,
    whiteLabel: true,
    csv: true,
    playbooks: true,
    label: "Scale",
  },
} as const;

export function canAddTrack(plan: Plan, trackCount: number): boolean {
  return trackCount < TIERS[plan].tracks;
}
export function canPublishWin(plan: Plan, publishedCount: number): boolean {
  return publishedCount < TIERS[plan].wins;
}
export function canTrackMember(plan: Plan, activeCount: number): boolean {
  return activeCount < TIERS[plan].members;
}
