import { useEffect, useState } from "react";
import { AlertTriangle, CreditCard, ShoppingBag, TrendingUp, Users } from "lucide-react";
import TopNav from "../components/TopNav";
import Checklist from "../components/Checklist";
import WinCard from "../components/WinCard";
import EmptyState from "../components/EmptyState";
import UpgradeModal from "../components/UpgradeModal";
// [revenue] Members export approved wins as shareable proof cards.
import ProofCardButton from "../components/ProofCardButton";
import { PageSkeleton } from "../components/Skeleton";
import { ApiError, api, formatMoney, type ExperienceResponse, type TrackStep } from "../lib/api";
import { PRESETS, PRESET_KEYS, type PresetKey } from "../../shared/presets";

const GOALS: Record<PresetKey, string[]> = {
  trading: ["Make my first profitable setup", "Trade with a strict risk rule", "Build a watchlist system"],
  ecommerce: ["Get my first sale from the new page", "Fix the biggest funnel leak", "Collect my first testimonial"],
  coaching: ["Sign my first client", "Deliver a client quick win", "Systemise my first session"],
};

const PRESET_ICONS: Record<PresetKey, typeof TrendingUp> = {
  trading: TrendingUp,
  ecommerce: ShoppingBag,
  coaching: Users,
};

function ApiStateMessage({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  // Day-0 mode (6 Dec 2026) replaced this card for unmapped experiences:
  // the server now serves the full member view Experience-scoped instead
  // of 404ing, so a reviewer never sees a dead end. This branch is only a
  // fallback if the server ever returns experience_not_found for another
  // reason — it still never shows the raw resolver error.
  if (error.status === 404 && error.code === "experience_not_found") {
    return (
      <EmptyState
        title="Hub not linked yet"
        body="PulseKeep is installed, but this hub isn't linked yet. It links automatically when the first member joins — come back here once someone has joined, or check the link status in the PulseKeep Dashboard tab."
        actionLabel="Try again"
        onAction={onRetry}
      />
    );
  }
  const title =
    error.status === 401
      ? "Sign in via Whop"
      : error.status === 403
        ? "No access to this experience"
        : error.status === 503
          ? "PulseKeep is not configured yet"
          : "Something went wrong";
  return (
    <EmptyState
      title={title}
      body={error.status === 503 ? "Contact support at hi@omnilert.tech." : error.message}
      actionLabel={error.status === 401 ? undefined : "Try again"}
      onAction={error.status === 401 ? undefined : onRetry}
    />
  );
}

export default function Experience({ experienceId }: { experienceId: string }) {
  const [data, setData] = useState<ExperienceResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Goal picker state (3 steps: track → goal → confirm).
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerStep, setPickerStep] = useState(1);
  const [pickedPreset, setPickedPreset] = useState<PresetKey>("trading");
  const [pickedGoal, setPickedGoal] = useState<string | null>(null);

  // Win form state.
  const [winTitle, setWinTitle] = useState("");
  const [winDetail, setWinDetail] = useState("");
  const [winAmount, setWinAmount] = useState("");
  const [winNote, setWinNote] = useState<string | null>(null);
  const [winError, setWinError] = useState<string | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      // Backend falls back to ?company_id= when no experiences row exists yet.
      const companyId = new URLSearchParams(window.location.search).get("company_id");
      const res = await api.getExperience(experienceId, companyId);
      setData(res);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, "unknown_error", "Could not load this experience."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [experienceId]);

  // Checklist steps: the company's active track from the API, else the
  // preset the member picked (never a dead empty list).
  const steps: TrackStep[] =
    data?.track && data.track.steps.length > 0
      ? data.track.steps
      : PRESETS[(data?.track?.preset as PresetKey) ?? pickedPreset].steps;
  const trackLabel =
    data?.track?.title ??
    PRESETS[(data?.track?.preset as PresetKey) ?? pickedPreset].label;

  async function toggleStep(stepId: string, done: boolean) {
    if (!data) return;
    const prev = data.checklist;
    setData({ ...data, checklist: done ? { ...prev, [stepId]: new Date().toISOString() } : Object.fromEntries(Object.entries(prev).filter(([k]) => k !== stepId)) });
    try {
      const res = await api.postChecklist(experienceId, stepId, done);
      setData({ ...data, checklist: res.checklist });
    } catch {
      setData({ ...data, checklist: prev });
    }
  }

  async function confirmGoal() {
    if (!pickedGoal || !data) return;
    setSaving(true);
    try {
      // Send the picked track preset too — the server stores it on the member
      // row so the checklist matches the track the member chose.
      const res = await api.postGoal(experienceId, pickedGoal, pickedPreset);
      setData({
        ...data,
        goal: res.goal,
        track: {
          id: `member:${pickedPreset}`,
          preset: pickedPreset,
          title: PRESETS[pickedPreset].label,
          steps: PRESETS[pickedPreset].steps,
        },
      });
      setPickerOpen(false);
      setPickerStep(1);
    } catch (e) {
      setWinError(e instanceof ApiError ? e.message : "Could not save your goal.");
    } finally {
      setSaving(false);
    }
  }

  async function submitWin() {
    if (!winTitle.trim()) return;
    setWinNote(null);
    setWinError(null);
    const amountCents = winAmount.trim() ? Math.round(Number(winAmount) * 100) : undefined;
    try {
      await api.submitWin(experienceId, {
        title: winTitle.trim(),
        detail: winDetail.trim() || undefined,
        amount_cents: Number.isFinite(amountCents) ? amountCents : undefined,
      });
      setWinTitle("");
      setWinDetail("");
      setWinAmount("");
      setWinNote("Win submitted — the seller approves it before it appears on the wall.");
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) {
        setUpgradeOpen(true);
      } else {
        setWinError(e instanceof ApiError ? e.message : "Could not submit your win.");
      }
    }
  }

  const recoveryRisk = data?.risk?.find((r) => r.recovery_url && r.status === "open");
  const doneCount = steps.filter((s) => data?.checklist[s.id]).length;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopNav current={`/experiences/${experienceId}`} />
      <main className="mx-auto max-w-3xl px-4 pb-16">
        {loading ? (
          <PageSkeleton lines={2} />
        ) : error || !data ? (
          <div className="py-10">
            <ApiStateMessage error={error ?? new ApiError(0, "unknown_error", "Could not load this experience.")} onRetry={() => void load()} />
          </div>
        ) : (
          <>
            {recoveryRisk ? (
              <div className="mt-6 rounded-xl border border-rose/40 bg-rose/10 p-4">
                <h2 className="flex items-center gap-2 font-semibold text-rose">
                  <AlertTriangle size={16} aria-hidden="true" />
                  Your payment needs attention
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {recoveryRisk.failure_message ??
                    "Your bank needs you to confirm this payment before your membership renews."}{" "}
                  Fix it in one click — your access stays live while you do.
                </p>
                <a
                  href={recoveryRisk.recovery_url ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-rose px-3 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  <CreditCard size={15} aria-hidden="true" />
                  Fix my payment — {formatMoney(recoveryRisk.amount_cents, recoveryRisk.currency ?? "usd")}
                </a>
              </div>
            ) : null}

            {/* Day-0 note, admins only (6 Dec 2026): the hub is unmapped
                and runs Experience-scoped until the first member joins.
                Small and non-blocking — members never see it. */}
            {data.day0 && data.is_admin ? (
              <div className="mt-6 rounded-md border border-hairline bg-surface p-3 text-sm leading-relaxed text-muted">
                Day-0 mode: this hub isn't linked to a company yet. Seller Radar &amp; Public Wins Wall
                auto-link as soon as the first member joins — nothing members do here is lost.
              </div>
            ) : null}

            <section className="pb-6 pt-10">
              <p className="text-sm text-muted">{data.company_title ?? "PulseKeep"}</p>
              <h1 className="mt-1 text-3xl font-bold tracking-tight">
                {data.goal ? "Your first week" : "Pick your goal — 30 seconds"}
              </h1>
              {data.goal ? (
                <p className="mt-2 leading-relaxed text-muted">
                  Your goal: <span className="font-medium text-ink">{data.goal}</span> · Track: {trackLabel} ·{" "}
                  <span className="tnum">
                    {doneCount} / {steps.length} steps done
                  </span>
                </p>
              ) : (
                <p className="mt-2 leading-relaxed text-muted">
                  Three quick steps, then your 7-day checklist is built for you. Members who finish Day 1
                  have a reason to come back — activation is the cheapest save there is.
                </p>
              )}
              {!data.goal && !pickerOpen ? (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="mt-4 rounded-md bg-emerald px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:opacity-90"
                >
                  Start the goal picker
                </button>
              ) : null}
            </section>

            {!data.goal && pickerOpen ? (
              <section className="mb-8 rounded-xl border border-hairline bg-surface p-5">
                <p className="tnum text-xs font-semibold uppercase tracking-wide text-muted">
                  Step {pickerStep} of 3
                </p>
                {pickerStep === 1 ? (
                  <>
                    <h2 className="mt-2 text-lg font-semibold">Which track fits you?</h2>
                    <div className="mt-3 grid gap-2 sm:grid-cols-3">
                      {PRESET_KEYS.map((key) => {
                        const PresetIcon = PRESET_ICONS[key];
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setPickedPreset(key)}
                            className={`rounded-lg border p-3.5 text-left transition-all duration-200 ${
                              pickedPreset === key ? "border-emerald/50 bg-emerald/10" : "border-hairline bg-canvas hover:border-white/15"
                            }`}
                            aria-pressed={pickedPreset === key}
                          >
                            <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                              <PresetIcon size={15} className="shrink-0 text-emerald" aria-hidden="true" />
                              {PRESETS[key].label}
                            </span>
                            <span className="mt-1 block text-sm leading-relaxed text-muted">{PRESETS[key].tagline}</span>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerStep(2)}
                      className="mt-4 rounded-md bg-emerald px-3 py-2 text-sm font-semibold text-[#09090B] hover:opacity-90"
                    >
                      Continue →
                    </button>
                  </>
                ) : pickerStep === 2 ? (
                  <>
                    <h2 className="mt-2 text-lg font-semibold">What is your first win?</h2>
                    <div className="mt-3 grid gap-2">
                      {GOALS[pickedPreset].map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setPickedGoal(g)}
                          className={`rounded-lg border p-3.5 text-left text-sm font-medium ${
                            pickedGoal === g ? "border-emerald/50 bg-emerald/10 text-ink" : "border-hairline bg-canvas text-muted hover:text-ink"
                          }`}
                          aria-pressed={pickedGoal === g}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button type="button" onClick={() => setPickerStep(1)} className="rounded-md border border-hairline px-3 py-2 text-sm text-muted hover:text-ink">
                        ← Back
                      </button>
                      <button
                        type="button"
                        disabled={!pickedGoal}
                        onClick={() => setPickerStep(3)}
                        className="rounded-md bg-emerald px-3 py-2 text-sm font-semibold text-[#09090B] hover:opacity-90 disabled:opacity-50"
                      >
                        Continue →
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="mt-2 text-lg font-semibold">Ready to start?</h2>
                    <p className="mt-2 text-sm leading-relaxed text-muted">
                      Track: <span className="text-ink">{PRESETS[pickedPreset].label}</span>
                      <br />
                      Goal: <span className="text-ink">{pickedGoal}</span>
                      <br />
                      Your 7-day checklist starts on Day 1. Your first completed step marks you activated.
                    </p>
                    <div className="mt-4 flex gap-2">
                      <button type="button" onClick={() => setPickerStep(2)} className="rounded-md border border-hairline px-3 py-2 text-sm text-muted hover:text-ink">
                        ← Back
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void confirmGoal()}
                        className="rounded-md bg-emerald px-3 py-2 text-sm font-semibold text-[#09090B] hover:opacity-90 disabled:opacity-60"
                      >
                        {saving ? "Saving…" : "Start my 7 days"}
                      </button>
                    </div>
                  </>
                )}
              </section>
            ) : null}

            {data.goal ? (
              <section className="mb-8">
                <Checklist steps={steps} done={data.checklist} onToggle={(id, done) => void toggleStep(id, done)} />
              </section>
            ) : null}

            <section className="rounded-xl border border-hairline bg-surface p-5">
              <h2 className="text-base font-semibold">Log a win</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Wins are verified against your membership tenure and approved by the seller before they appear
                on the public wall.
              </p>
              <div className="mt-3 space-y-2">
                <input
                  value={winTitle}
                  onChange={(e) => setWinTitle(e.target.value)}
                  placeholder="What did you achieve?"
                  className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-emerald focus:outline-none"
                />
                <textarea
                  value={winDetail}
                  onChange={(e) => setWinDetail(e.target.value)}
                  placeholder="A sentence of detail (optional)"
                  rows={2}
                  className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-emerald focus:outline-none"
                />
                <input
                  value={winAmount}
                  onChange={(e) => setWinAmount(e.target.value)}
                  placeholder="Amount in $ (optional)"
                  inputMode="decimal"
                  className="tnum w-full rounded-md border border-hairline bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-emerald focus:outline-none sm:w-48"
                />
                <div>
                  <button
                    type="button"
                    onClick={() => void submitWin()}
                    disabled={!winTitle.trim()}
                    className="rounded-md bg-emerald px-3 py-2 text-sm font-semibold text-[#09090B] hover:opacity-90 disabled:opacity-50"
                  >
                    Submit win for approval
                  </button>
                </div>
                {winNote ? <p className="text-sm text-emerald">{winNote}</p> : null}
                {winError ? <p className="text-sm text-rose">{winError}</p> : null}
              </div>
            </section>

            <section className="mt-8">
              <h2 className="mb-3 text-base font-semibold">Your wins</h2>
              {data.wins_mine.length === 0 ? (
                <EmptyState
                  title="No wins yet"
                  body="Finish a checklist step, then log your first win above. Approved wins show on the seller's public wall with your verified tenure."
                />
              ) : (
                <div className="space-y-2">
                  {data.wins_mine.map((w) => (
                    <div key={w.id}>
                      <WinCard win={w} />
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                        {w.status ? (
                          <p className="text-xs text-muted">
                            Status: {w.status === "approved" ? "Published" : w.status === "pending" ? "Pending approval" : "Not published"}
                          </p>
                        ) : (
                          <span />
                        )}
                        {/* [revenue] Approved wins export as a shareable proof card. */}
                        {w.status === "approved" ? (
                          <ProofCardButton
                            win={w}
                            hubName={data.company_title ?? "PulseKeep"}
                            whiteLabel={data.white_label ?? false}
                            accent={data.accent ?? null}
                          />
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <p className="mt-8 text-center text-xs text-muted">
              Questions? <a href="mailto:hi@omnilert.tech" className="text-ink underline underline-offset-2">hi@omnilert.tech</a>
            </p>
          </>
        )}
      </main>
      <UpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        currentPlan="free"
        requiredPlan="pro"
        reason="This hub has published its 10 free wins. Pro unlocks unlimited verified wins — upgrade to keep the wall growing."
        companyId={data?.company_id ?? undefined}
      />
    </div>
  );
}
