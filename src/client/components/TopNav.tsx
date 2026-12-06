import { Play, Sparkles } from "lucide-react";
import { navigate } from "../App";

export function ShieldMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5 20 5.5v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6l8-3Z"
        stroke="#FAFAFA"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="11" r="2.4" fill="#10B981" />
      <path d="M12 13.4v3.1" stroke="#10B981" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

const LINKS = [
  { href: "/", label: "Product", icon: Sparkles },
  { href: "/demo", label: "Live demo", icon: Play },
];

export default function TopNav({ current = "/" }: { current?: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/90 backdrop-blur">
      <div className="mx-auto flex h-12 max-w-6xl items-center gap-4 px-4">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="flex shrink-0 items-center gap-2 font-semibold tracking-tight text-ink"
          aria-label="PulseKeep home"
        >
          <ShieldMark />
          <span className="text-[15px]">PulseKeep</span>
        </button>
        <nav className="hidden items-center gap-1 sm:flex" aria-label="Main">
          {LINKS.map((l) => (
            <button
              key={l.href}
              type="button"
              onClick={() => navigate(l.href)}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                current === l.href ? "bg-surface text-ink" : "text-muted hover:text-ink"
              }`}
              aria-current={current === l.href ? "page" : undefined}
            >
              <l.icon size={14} aria-hidden="true" />
              {l.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <a
            href="mailto:hi@omnilert.tech"
            className="hidden rounded-md px-2 py-1.5 text-sm text-muted transition-colors hover:text-ink md:block"
          >
            hi@omnilert.tech
          </a>
          <button
            type="button"
            onClick={() => navigate("/demo")}
            className="rounded-md bg-emerald px-3 py-1.5 text-sm font-semibold text-[#09090B] transition-opacity hover:opacity-90"
          >
            Try the demo
          </button>
        </div>
      </div>
    </header>
  );
}
