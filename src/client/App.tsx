import { useEffect, useState } from "react";
import Landing from "./pages/Landing";
import Demo from "./pages/Demo";
import Experience from "./pages/Experience";
import Dashboard from "./pages/Dashboard";
import Embed from "./pages/Embed";
import TopNav from "./components/TopNav";
import EmptyState from "./components/EmptyState";

/**
 * Hash-free client router. Routes (CONTRACT.md / SPEC.md §7):
 *   /                    → Landing
 *   /demo                → Demo (no-login sandbox, fixture data only)
 *   /experiences/:id     → Experience (member view)
 *   /dashboard/:id       → Dashboard (seller view)
 *   /embed/:slug         → Embed (public wins wall)
 */
export function navigate(path: string) {
  window.history.pushState(null, "", path);
  // SPA navigation must reset scroll — otherwise the sticky header sits
  // over the next page's headline (the old "clipped hero" bug).
  window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function usePathname(): string {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onChange = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onChange);
    return () => window.removeEventListener("popstate", onChange);
  }, []);
  return path;
}

function match(path: string, pattern: string): Record<string, string> | null {
  const pathParts = path.split("/").filter(Boolean);
  const patternParts = pattern.split("/").filter(Boolean);
  if (pathParts.length !== patternParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    const p = patternParts[i];
    if (p.startsWith(":")) params[p.slice(1)] = decodeURIComponent(pathParts[i]);
    else if (p !== pathParts[i]) return null;
  }
  return params;
}

export default function App() {
  const path = usePathname();

  if (path === "/") return <Landing />;
  if (path === "/demo") return <Demo />;

  const exp = match(path, "/experiences/:id");
  if (exp) return <Experience experienceId={exp.id} />;

  const dash = match(path, "/dashboard/:id");
  if (dash) return <Dashboard companyId={dash.id} />;

  const embed = match(path, "/embed/:slug");
  if (embed) return <Embed slug={embed.slug} />;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <TopNav current="" />
      <main className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Page not found"
          body="This PulseKeep page does not exist. The demo is a good place to start."
          actionLabel="Go to the demo"
          onAction={() => navigate("/demo")}
        />
      </main>
    </div>
  );
}
