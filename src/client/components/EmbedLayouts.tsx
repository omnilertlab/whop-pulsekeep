// [revenue] Public Wins Wall embed layouts — /embed/:slug?layout=…
// grid: masonry wall for sales pages. marquee: smooth horizontal ticker
// for checkout strips. badge: compact verified-count pill for headers.
// The badge count is the real approved-wins count from D1 — never invented.
// Accent comes from the Scale seller's brand colour (or emerald default).

import type { Win } from "../lib/api";
import { formatMoney } from "../lib/api";
import WinCard from "./WinCard";
import ProofCardButton from "./ProofCardButton";
import { APP_STORE_URL } from "../../shared/links";
import type { EmbedLayout } from "../../shared/embedSnippets";

const MARQUEE_STYLE = `
@keyframes pulsekeep-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.pulsekeep-marquee-track { animation: pulsekeep-marquee 40s linear infinite; }
.pulsekeep-marquee:hover .pulsekeep-marquee-track { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) { .pulsekeep-marquee-track { animation: none; } }
`;

export function GridWall({
  wins,
  hubName,
  whiteLabel,
  accent,
  showShare,
}: {
  wins: Win[];
  hubName: string;
  whiteLabel: boolean;
  accent?: string | null;
  showShare: boolean;
}) {
  return (
    <div className="columns-1 gap-3 md:columns-2">
      {wins.map((w) => (
        <div key={w.id} className="mb-3 break-inside-avoid">
          <WinCard win={w} showBadge={!whiteLabel} />
          {showShare ? (
            <div className="mt-2 flex justify-end">
              <ProofCardButton win={w} hubName={hubName} whiteLabel={whiteLabel} accent={accent} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function MarqueeWall({
  wins,
  wallUrl,
  accent,
}: {
  wins: Win[];
  wallUrl: string;
  accent?: string | null;
}) {
  if (wins.length === 0) return null;
  // Duplicate the list so the loop is seamless; the track is exactly 2× wide.
  const doubled = [...wins, ...wins];
  return (
    <div className="pulsekeep-marquee overflow-hidden rounded-lg border border-hairline bg-surface py-2">
      <style>{MARQUEE_STYLE}</style>
      <div className="pulsekeep-marquee-track flex w-max items-center gap-3 pr-3">
        {doubled.map((w, i) => (
          <a
            key={`${w.id}-${i}`}
            href={wallUrl}
            target="_blank"
            rel="noreferrer"
            className="flex shrink-0 items-center gap-2 rounded-full border border-hairline bg-canvas px-3 py-1.5 text-sm whitespace-nowrap text-ink"
            aria-hidden={i >= wins.length}
            tabIndex={i >= wins.length ? -1 : 0}
          >
            <span
              className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold"
              style={{ backgroundColor: accent ?? "#10b981", color: "#09090B" }}
              aria-hidden="true"
            >
              ✓
            </span>
            <span className="font-medium">{w.member_display}</span>
            <span className="text-muted">{w.title}</span>
            {w.amount_cents !== null && w.amount_cents !== undefined ? (
              <span className="tnum font-semibold" style={{ color: accent ?? "#10b981" }}>
                {formatMoney(w.amount_cents, w.currency ?? "usd")}
              </span>
            ) : null}
          </a>
        ))}
      </div>
    </div>
  );
}

export function BadgeWall({
  count,
  hubName,
  wallUrl,
  showBadge,
  accent,
}: {
  count: number;
  hubName: string;
  wallUrl: string;
  showBadge: boolean;
  accent?: string | null;
}) {
  return (
    <div className="flex flex-col items-center gap-3">
      <a
        href={wallUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-4 py-2 text-sm font-semibold text-ink hover:border-emerald/50"
      >
        <span
          className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold"
          style={{ backgroundColor: accent ?? "#10b981", color: "#09090B" }}
          aria-hidden="true"
        >
          ✓
        </span>
        {count} Verified Member {count === 1 ? "Win" : "Wins"}
        <span className="font-normal text-muted">· {hubName}</span>
      </a>
      {showBadge ? (
        <a
          href={APP_STORE_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-xs font-medium text-emerald"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald" aria-hidden="true" />
          Verified by PulseKeep
        </a>
      ) : null}
    </div>
  );
}

export type { EmbedLayout };
