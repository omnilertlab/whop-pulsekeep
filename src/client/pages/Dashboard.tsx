import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Clock,
  Download,
  Layers,
  Plus,
  Sparkles,
  Trophy,
  UserX,
  Users,
} from "lucide-react";
import TopNav from "../components/TopNav";
import Stat from "../components/Stat";
import WinCard from "../components/WinCard";
import RiskRow from "../components/RiskRow";
import EmptyState from "../components/EmptyState";
import UpgradeModal from "../components/UpgradeModal";
import RevenueRiskGauge from "../components/RevenueRiskGauge";
import { PageSkeleton } from "../components/Skeleton";
// [revenue] Free-plan radar gate + Embed Studio (snippets, alerts, branding).
import RiskGatePreview from "../components/RiskGatePreview";
import EmbedStudio from "../components/EmbedStudio";
import { ApiError, api, formatCount, formatMoney, type DashboardResponse } from "../lib/api";
import { PRESETS, PRESET_KEYS, type PresetKey } from "../../shared/presets";
import { TIERS } from "../../shared/tiers";

export default function Dashboard({ companyId }: { companyId: string }) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [upgrade, setUpgrade] = useState<{ required: "pro" | "scale"; reason: string } | null>(null);
  const [trackPreset, setTrackPreset] = useState<PresetKey>("trading");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // [revenue] Brand saved in EmbedStudio — reflects immediately without a reload.
  const [brand, setBrand] = useState<{ accent: string | null; white_label: boolean } | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDashboard(companyId);
      setData(res);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, "unknown_error", "Could not load this dashboard."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  async function guard<T>(fn: () => Promise<T>, onTierLimit: () => void): Promise<T | null> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) onTierLimit();
      else setNotice(e instanceof ApiError ? e.message : "That did not work. Try again.");
      return null;
    }
  }

  async function createTrack() {
    if (!data) return;
    setBusy(true);
    const res = await guard(() => api.createTrack(companyId, trackPreset), () =>
      setUpgrade({
        required: "pro",
        reason: "Free includes 1 onboarding track. Pro unlocks unlimited tracks — one per offer, audience, or cohort.",
      }),
    );
    setBusy(false);
    if (res) {
      setNotice(`Track “${res.title}” created.`);
      await load();
    }
  }

  async function deleteTrack(trackId: string) {
    await guard(() => api.deleteTrack(companyId, trackId), () => undefined);
    await load();
  }

  async function reviewWin(winId: string, approve: boolean) {
    await guard(
      () => (approve ? api.approveWin(companyId, winId) : api.rejectWin(companyId, winId)),
      () => undefined,
    );
    await load();
  }

  async function dismissRisk(riskId: string) {
    await guard(() => api.dismissRisk(companyId, riskId), () => undefined);
    await load();
  }

  async function downloadCsv() {
    if (!data) return;
    if (data.plan !== "scale") {
      setUpgrade({
        required: "scale",
        reason: "CSV revenue-risk export is a Scale feature — take your full at-risk list into a spreadsheet.",
      });
      return;
    }
    setBusy(true);
    try {
      const blob = await api.exportCsv(companyId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pulsekeep-risk-${data.company.slug}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) {
        setUpgrade({
          required: "scale",
          reason: "CSV revenue-risk export is a Scale feature — take your full at-risk list into a spreadsheet.",
        });
      } else {
        setNotice(e instanceof ApiError ? e.message : "Export failed. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  const plan = data?.plan ?? "free";
  const tier = TIERS[plan];
  const openRisk = data?.risk.filter((r) => r.status === "open") ?? [];
  // [revenue] Brand state: saved value wins, else the server value.
  const accent = brand?.accent ?? data?.company.accent ?? null;
  const whiteLabel = brand?.white_label ?? data?.company.white_label ?? false;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopNav current={`/dashboard/${companyId}`} />
      <main className="mx-auto max-w-5xl px-4 pb-16">
        {loading ? (
          <PageSkeleton lines={3} />
        ) : error || !data ? (
          <div className="py-10">
            <EmptyState
              title={
                error?.status === 401
                  ? "Sign in via Whop"
                  : error?.status === 403
                    ? "Admin access required"
                    : error?.status === 503
                      ? "PulseKeep is not configured yet"
                      : "Something went wrong"
              }
              body={
                error?.status === 403
                  ? "This dashboard is for the hub admin. If you are the seller, sign in with your admin Whop account."
                  : error?.status === 503
                    ? "Contact support at hi@omnilert.tech."
                    : (error?.message ?? "Could not load this dashboard.")
              }
              actionLabel="Try again"
              onAction={() => void load()}
            />
          </div>
        ) : (
          <>
            <section className="pb-6 pt-10">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-3xl font-bold tracking-tight">{data.company.title}</h1>
                <span className="rounded-full bg-surface px-2.5 py-1 text-xs font-medium text-muted">
                  {tier.label} · ${tier.price}/mo
                </span>
              </div>
              <p className="mt-2 leading-relaxed text-muted">
                Activation first, proof second, radar underneath. Recovered revenue below is counted only
                when a member acts after a PulseKeep touch — never estimated.
              </p>
              {data.activation ? (
                <p className="mt-2 text-sm text-muted">
                  {data.activation.list_ok
                    ? data.activation.synced > 0
                      ? `Hubs linked: ${data.activation.synced}`
                      : "No hubs linked yet — Whop returned no experiences for this company."
                    : `Hub linking failed: ${data.activation.reason ?? "Whop could not be reached."}`}
                </p>
              ) : null}
              {notice ? (
                <p className="mt-3 rounded-md border border-hairline bg-surface p-3 text-sm text-muted">{notice}</p>
              ) : null}
            </section>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Active members" value={formatCount(data.stats.active_members)} sub={`${formatCount(data.stats.activated)} activated`} icon={<Users size={13} aria-hidden="true" />} />
              <Stat label="Silent members" value={formatCount(data.stats.silent)} tone="amber" sub="Joined, never activated" icon={<UserX size={13} aria-hidden="true" />} />
              <Stat label="Revenue at risk" value={formatMoney(data.stats.revenue_at_risk_cents)} tone="rose" sub="per month, open risk" icon={<AlertTriangle size={13} aria-hidden="true" />} />
              <Stat label="Recovered" value={formatMoney(data.stats.recovered_cents)} tone="emerald" sub="counted only, never estimated" icon={<BadgeCheck size={13} aria-hidden="true" />} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Wins published" value={formatCount(data.stats.wins_published)} tone="emerald" icon={<Trophy size={13} aria-hidden="true" />} />
              <Stat label="Wins pending" value={formatCount(data.stats.wins_pending)} tone="amber" sub="Awaiting your approval" icon={<Clock size={13} aria-hidden="true" />} />
              <Stat label="Tracks" value={formatCount(data.tracks.length)} sub={plan === "free" ? "Free limit: 1 track" : "Unlimited on your plan"} icon={<Layers size={13} aria-hidden="true" />} />
              <Stat label="Plan" value={tier.label} sub={`$${tier.price}/mo · ${plan === "free" ? "50 members" : plan === "pro" ? "500 members" : "unlimited members"}`} icon={<Sparkles size={13} aria-hidden="true" />} />
            </div>

            <section className="mt-6">
              <RevenueRiskGauge
                atRiskCents={data.stats.revenue_at_risk_cents}
                recoveredCents={data.stats.recovered_cents}
              />
            </section>

            <section className="mt-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Revenue at risk</h2>
                <button
                  type="button"
                  onClick={() => void downloadCsv()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-hairline px-3 py-1.5 text-sm text-muted transition-colors hover:text-ink disabled:opacity-60"
                >
                  <Download size={14} aria-hidden="true" />
                  Export CSV {plan !== "scale" ? "(Scale)" : ""}
                </button>
              </div>
              {openRisk.length === 0 ? (
                <EmptyState
                  title="No open risk"
                  body="No failed payments, bank checks, cancellations, trials ending, or silent members right now. When a payment fails or a member goes silent, it lands here — named, priced, and ready to rescue."
                />
              ) : plan === "free" ? (
                /* [revenue] Free sees its LIVE at-risk count + dollars only — the
                   named radar + 1-click rescue unlock on Pro $29/mo. */
                <RiskGatePreview
                  openCount={openRisk.length}
                  totalCents={data.stats.revenue_at_risk_cents}
                  currency={openRisk[0]?.currency ?? "usd"}
                  onUpgrade={() =>
                    setUpgrade({
                      required: "pro",
                      reason:
                        "Pro unlocks the live Revenue-at-Risk radar — every at-risk member named and priced, with the 1-click rescue link for each one.",
                    })
                  }
                />
              ) : (
                <ul className="space-y-2">
                  {openRisk.map((r) => (
                    <RiskRow
                      key={r.id}
                      risk={r}
                      playbooksEnabled={plan === "scale"}
                      companyTitle={data.company.title}
                      onDismiss={(id) => void dismissRisk(id)}
                      onUpgrade={() =>
                        setUpgrade({
                          required: "scale",
                          reason: "1-click rescue playbooks are a Scale feature — a concrete next step on every risk row.",
                        })
                      }
                    />
                  ))}
                </ul>
              )}
            </section>

            {/* [revenue] Embed Studio — snippets, alert destinations, branding. */}
            <section className="mt-8">
              <h2 className="mb-3 text-lg font-semibold">Embed &amp; alerts</h2>
              <EmbedStudio
                companyId={companyId}
                slug={data.company.slug}
                companyTitle={data.company.title}
                plan={plan}
                accent={accent}
                whiteLabel={whiteLabel}
                onUpgrade={(required, reason) => setUpgrade({ required, reason })}
                onBrandingSaved={(a, w) => setBrand({ accent: a, white_label: w })}
              />
            </section>

            <section className="mt-8">
              <h2 className="mb-3 text-lg font-semibold">Wins awaiting approval</h2>
              {data.wins_pending.length === 0 ? (
                <EmptyState
                  title="Nothing to approve"
                  body="When a member logs a win, it lands here. One click publishes it to your public wall with their verified tenure."
                />
              ) : (
                <ul className="space-y-2">
                  {data.wins_pending.map((w) => (
                    <li key={w.id} className="rounded-lg border border-hairline bg-surface p-4">
                      <WinCard win={w} showBadge={false} />
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => void reviewWin(w.id, true)}
                          className="rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] hover:opacity-90"
                        >
                          Approve &amp; publish
                        </button>
                        <button
                          type="button"
                          onClick={() => void reviewWin(w.id, false)}
                          className="rounded-md border border-hairline px-3 py-1.5 text-sm text-muted hover:text-ink"
                        >
                          Reject
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="mt-8">
              <h2 className="mb-3 text-lg font-semibold">Onboarding tracks</h2>
              <div className="rounded-lg border border-hairline bg-surface p-4">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-48 flex-1">
                    <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted">New track from preset</span>
                    <select
                      value={trackPreset}
                      onChange={(e) => setTrackPreset(e.target.value as PresetKey)}
                      className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:border-emerald focus:outline-none"
                    >
                      {PRESET_KEYS.map((k) => (
                        <option key={k} value={k}>
                          {PRESETS[k].label} — {PRESETS[k].tagline}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => void createTrack()}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald px-3 py-2 text-sm font-semibold text-[#09090B] transition-opacity hover:opacity-90 disabled:opacity-60"
                  >
                    <Plus size={15} aria-hidden="true" />
                    Create track
                  </button>
                </div>
                {plan === "free" ? (
                  <p className="mt-2 text-xs text-muted">Free includes 1 track. Pro ($29/mo) unlocks unlimited tracks.</p>
                ) : null}
              </div>
              <ul className="mt-3 space-y-2">
                {data.tracks.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-4 py-3">
                    <div>
                      <span className="text-sm font-semibold text-ink">{t.title}</span>
                      <span className="tnum ml-2 text-xs text-muted">{t.steps.length} steps</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteTrack(t.id)}
                      className="rounded-md border border-hairline px-3 py-1.5 text-sm text-muted hover:text-rose"
                    >
                      Deactivate
                    </button>
                  </li>
                ))}
                {data.tracks.length === 0 ? (
                  <li className="mt-2">
                    <EmptyState
                      title="No tracks yet"
                      body="Create your first track from a preset above — Trading, E-Commerce, or Coaching. Members get the 7-day checklist the moment they join."
                    />
                  </li>
                ) : null}
              </ul>
            </section>

            <p className="mt-8 text-center text-xs text-muted">
              Questions? <a href="mailto:hi@omnilert.tech" className="text-ink underline underline-offset-2">hi@omnilert.tech</a> ·{" "}
              <a href="https://omnilert.tech" target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">omnilert.tech</a>
            </p>
          </>
        )}
      </main>
      <UpgradeModal
        open={upgrade !== null}
        onClose={() => setUpgrade(null)}
        currentPlan={plan}
        requiredPlan={upgrade?.required ?? "pro"}
        reason={upgrade?.reason ?? ""}
        companyId={companyId}
      />
    </div>
  );
}
