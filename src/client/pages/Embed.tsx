import { useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import EmptyState from "../components/EmptyState";
import { PageSkeleton } from "../components/Skeleton";
import { ShieldMark } from "../components/TopNav";
// [revenue] Embed layouts: grid | marquee | badge (?layout=), plus proof cards.
import { BadgeWall, GridWall, MarqueeWall } from "../components/EmbedLayouts";
import { APP_STORE_URL } from "../../shared/links";
import { embedWallUrl, parseEmbedLayout } from "../../shared/embedSnippets";
import { ApiError, api, type PublicWinsResponse, type Win } from "../lib/api";
import { getDemoPublicWins } from "../lib/demo";

/**
 * Public wins wall. Real slugs fetch GET /api/public/wins/:slug (no auth,
 * cache-backed server-side). Slug "demo" is served from the client-side demo
 * fixtures — the real API is never called for it (CONTRACT.md).
 */
export default function Embed({ slug }: { slug: string }) {
  const [data, setData] = useState<PublicWinsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      if (slug === "demo") {
        const demo = getDemoPublicWins("northside-trading");
        if (!cancelled) {
          setData(
            demo
              ? { company: { slug: "demo", title: `${demo.title} (demo)`, white_label: false }, wins: demo.wins, badge: true }
              : null,
          );
          setLoading(false);
        }
        return;
      }
      try {
        const res = await api.getPublicWins(slug);
        if (!cancelled) setData(res);
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof ApiError && e.status === 404
              ? "No wins wall exists for this link yet."
              : "This wins wall could not be loaded. Try again in a moment.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const wins: Win[] = data?.wins ?? [];
  // [revenue] Layout from ?layout=grid|marquee|badge (default grid).
  const layout = parseEmbedLayout(typeof window !== "undefined" ? window.location.search : null);
  const accent = data?.company.accent ?? null;
  const wallUrl =
    typeof window !== "undefined"
      ? embedWallUrl(window.location.origin, slug, "grid")
      : `/embed/${slug}?layout=grid`;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <main className="mx-auto max-w-3xl px-4 py-10">
        {loading ? (
          <PageSkeleton lines={3} />
        ) : error || !data ? (
          <EmptyState title="Wins wall unavailable" body={error ?? "This wins wall could not be loaded."} />
        ) : (
          <>
            <header className="text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-hairline bg-surface">
                <ShieldMark size={26} />
              </div>
              <h1 className="mt-4 text-3xl font-bold tracking-tight">{data.company.title}</h1>
              <p className="mt-2 text-muted">Verified member wins — every one tied to real membership tenure.</p>
              {data.badge ? (
                <a
                  href={APP_STORE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-xs font-medium text-emerald transition-colors hover:border-emerald/40"
                >
                  <BadgeCheck size={13} aria-hidden="true" />
                  Verified by PulseKeep
                </a>
              ) : null}
            </header>
            {wins.length === 0 ? (
              <div className="mt-8">
                <EmptyState
                  title="No wins published yet"
                  body="Approved member wins appear here, newest first. The seller approves every win before it goes public."
                />
              </div>
            ) : layout === "marquee" ? (
              <div className="mt-8">
                <MarqueeWall wins={wins} wallUrl={wallUrl} accent={accent} />
                <p className="mt-3 text-center text-xs text-muted">
                  {wins.length} verified member {wins.length === 1 ? "win" : "wins"} —{" "}
                  <a href={wallUrl} target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">
                    see the full wall →
                  </a>
                </p>
              </div>
            ) : layout === "badge" ? (
              <div className="mt-8">
                <BadgeWall
                  count={wins.length}
                  hubName={data.company.title}
                  wallUrl={wallUrl}
                  showBadge={data.badge}
                  accent={accent}
                />
              </div>
            ) : (
              <div className="mt-8">
                <GridWall
                  wins={wins}
                  hubName={data.company.title}
                  whiteLabel={data.company.white_label}
                  accent={accent}
                  showShare
                />
              </div>
            )}
            <footer className="mt-10 border-t border-hairline pt-6 text-center text-xs leading-relaxed text-muted">
              {data.badge ? (
                <p>
                  Wins verified by{" "}
                  <a href={APP_STORE_URL} target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">
                    PulseKeep
                  </a>{" "}
                  — Member Activation &amp; Verified Wins for Whop.
                </p>
              ) : (
                <p>Member wins, verified against real membership tenure.</p>
              )}
              <p className="mt-1">
                Support:{" "}
                <a href="mailto:hi@omnilert.tech" className="text-ink underline underline-offset-2">
                  hi@omnilert.tech
                </a>
              </p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
